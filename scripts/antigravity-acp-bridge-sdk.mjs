import http from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { Readable, Writable } from "node:stream";
import { ClientApp, ndJsonStream, PROTOCOL_VERSION } from "@agentclientprotocol/sdk";

const HOST = "127.0.0.1";
const PORT = 8092;
const WEB = "/home/adnan/viewers-tube/web";
const AI = "/home/adnan/viewers-tube/ai";
const AGY = "/home/adnan/.local/bin/agy";
const TOKEN_FILE = `${process.env.HOME}/.config/viewers-tube/acp-bridge.token`;
const ALLOWED_ORIGINS = new Set([
  "http://localhost:3001", "http://127.0.0.1:3001",
  "http://localhost:8787", "http://127.0.0.1:8787"
]);
const MAX_BODY = 32 * 1024;

let child = null;
let connection = null;
let activeSession = null;
let starting = null;
let stopping = false;
let events = [];
let stderrTail = "";

function emit(event) {
  events.push({ time: new Date().toISOString(), ...event });
  if (events.length > 200) events = events.slice(-200);
}

function safeError(error) {
  return error instanceof Error ? error.message.slice(0, 300) : "ACP operation failed";
}

async function readToken() {
  const token = (await readFile(TOKEN_FILE, "utf8")).trim();
  if (!token || token.length < 32) throw new Error("Bridge token is missing or invalid");
  return token;
}

async function stopAgent(preserveStarting = false) {
  stopping = true;
  const oldSession = activeSession;
  const oldConnection = connection;
  const oldChild = child;
  activeSession = null;
  connection = null;
  child = null;
  if (!preserveStarting) starting = null;

  try { await oldSession?.dispose(); } catch {}
  try { oldConnection?.close(); } catch {}
  if (oldChild && oldChild.exitCode === null) {
    oldChild.kill("SIGTERM");
    await Promise.race([
      new Promise(resolve => oldChild.once("exit", resolve)),
      new Promise(resolve => setTimeout(resolve, 2500))
    ]);
    if (oldChild.exitCode === null) oldChild.kill("SIGKILL");
  }
  stopping = false;
}

async function startAgent() {
  if (activeSession && child?.exitCode === null) return activeSession;
  if (starting) return starting;

  starting = (async () => {
    await stopAgent(true);
    stderrTail = "";
    events = [];

    const proc = spawn(AGY, [
      "acp", "--sandbox",
      "--add-dir", WEB,
      "--add-dir", AI
    ], {
      cwd: WEB,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["pipe", "pipe", "pipe"]
    });

    child = proc;
    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", chunk => {
      stderrTail = (stderrTail + chunk).slice(-4000);
    });
    proc.on("exit", (code, signal) => {
      emit({ type: "process_exit", code, signal });
      if (child === proc) {
        child = null;
        activeSession = null;
        connection = null;
      }
    });

    const stream = ndJsonStream(
      Writable.toWeb(proc.stdin),
      Readable.toWeb(proc.stdout)
    );
    const app = new ClientApp();

    app.onNotification("session/update", context => {
      emit({ type: "session_update", params: context.params });
    });

    app.onRequest("session/request_permission", async context => {
      emit({ type: "permission_request", params: context.params });
      return { outcome: "cancelled" };
    });

    const conn = app.connect(stream);
    connection = conn;

    const init = await conn.agent.request("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
      clientInfo: {
        name: "viewers-tube-local-bridge",
        version: "0.1.0"
      }
    });

    emit({
      type: "initialized",
      protocolVersion: init.protocolVersion
    });

    const session = await conn.agent
      .buildSession(WEB)
      .withAdditionalDirectories([AI])
      .start();

    activeSession = session;
    emit({ type: "session_created", sessionId: session.sessionId });

    return session;
  })();

  try {
    return await starting;
  } catch (error) {
    emit({ type: "startup_error", message: safeError(error) });
    await stopAgent(true);
    throw error;
  } finally {
    starting = null;
  }
}

function send(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_BODY) throw new Error("Request body too large");
  }
  return raw ? JSON.parse(raw) : {};
}

async function authorize(req) {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) return false;
  const host = req.headers.host;
  if (host !== `${HOST}:${PORT}` && host !== `localhost:${PORT}`) return false;

  const expected = await readToken();
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

const server = http.createServer(async (req, res) => {
  try {
    if (!(await authorize(req))) return send(res, 401, { error: "Unauthorized" });

    const url = new URL(req.url, `http://${HOST}:${PORT}`);

    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, {
        ready: true,
        transport: "official-acp-sdk",
        listening: HOST,
        processRunning: Boolean(child && child.exitCode === null),
        sessionCreated: Boolean(activeSession),
        sandboxRequested: true,
        permissionPolicy: "deny-by-default"
      });
    }

    if (req.method === "POST" && url.pathname === "/v1/session") {
      const session = await startAgent();
      return send(res, 200, { sessionId: session.sessionId, created: true });
    }

    if (req.method === "POST" && url.pathname === "/v1/prompt") {
      const body = await readBody(req);
      if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 12000) {
        return send(res, 400, { error: "A prompt of 1–12000 characters is required" });
      }
      const session = activeSession || await startAgent();
      const result = await session.prompt(body.text.trim());
      emit({ type: "prompt_completed", sessionId: session.sessionId });
      return send(res, 200, { sessionId: session.sessionId, result });
    }

    if (req.method === "GET" && url.pathname === "/v1/events") {
      return send(res, 200, { events });
    }

    if (req.method === "POST" && url.pathname === "/v1/stop") {
      await stopAgent();
      return send(res, 200, { stopped: true });
    }

    return send(res, 404, { error: "Not found" });
  } catch (error) {
    const message = safeError(error);
    emit({ type: "request_error", message });
    return send(res, 500, { error: message });
  }
});

server.on("clientError", (_error, socket) => socket.destroy());

server.listen(PORT, HOST, () => {
  console.log(`ACP SDK bridge listening on ${HOST}:${PORT}`);
});

async function shutdown() {
  server.close();
  await stopAgent();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
