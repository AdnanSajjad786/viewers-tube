import http from "node:http";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";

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
let sessionId = null;
let nextId = 1;
let stdoutBuffer = "";
let stderrTail = "";
let pending = new Map();
let events = [];
let promptBusy = false;

function emit(event) {
  events.push({ at: new Date().toISOString(), ...event });
  if (events.length > 250) events = events.slice(-250);
}

function rpc(method, params = {}, timeoutMs = 60000) {
  if (!child || !child.stdin.writable) {
    return Promise.reject(new Error("ACP process is not running"));
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`ACP request timed out: ${method}`));
    }, timeoutMs);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); }
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
      error => {
        if (error) {
          clearTimeout(timer);
          pending.delete(id);
          reject(error);
        }
      });
  });
}

function handleAgentMessage(message) {
  if (message.id !== undefined && message.method) {
    // Fail closed: never grant filesystem, terminal, or other agent permissions.
    if (message.method === "session/request_permission") {
      child.stdin.write(`${JSON.stringify({
        jsonrpc: "2.0", id: message.id, result: { outcome: "cancelled" }
      })}\n`);
      emit({ type: "permission-denied", method: message.method });
    } else {
      child.stdin.write(`${JSON.stringify({
        jsonrpc: "2.0", id: message.id,
        error: { code: -32601, message: "Client operation is not enabled by this bridge." }
      })}\n`);
      emit({ type: "client-request-rejected", method: message.method });
    }
    return;
  }

  if (message.id !== undefined) {
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message || "ACP error"));
    else waiter.resolve(message.result);
    return;
  }

  emit({ type: "notification", method: message.method, params: message.params });
}

function startProcess() {
  if (child) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const proc = spawn(AGY, [
      "acp", "--sandbox",
      "--add-dir", WEB,
      "--add-dir", AI
    ], { cwd: WEB, env: { ...process.env }, stdio: ["pipe", "pipe", "pipe"] });

    child = proc;
    stdoutBuffer = "";
    stderrTail = "";

    proc.once("error", error => {
      child = null;
      reject(error);
    });

    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", chunk => {
      stdoutBuffer += chunk;
      if (stdoutBuffer.length > 1024 * 1024) {
        proc.kill("SIGTERM");
        emit({ type: "error", message: "ACP output buffer limit exceeded." });
        return;
      }
      let newline;
      while ((newline = stdoutBuffer.indexOf("\n")) !== -1) {
        const line = stdoutBuffer.slice(0, newline).trim();
        stdoutBuffer = stdoutBuffer.slice(newline + 1);
        if (!line) continue;
        try { handleAgentMessage(JSON.parse(line)); }
        catch { emit({ type: "protocol-error", message: "Invalid ACP message received." }); }
      }
    });

    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", chunk => {
      stderrTail = (stderrTail + chunk).slice(-4000);
    });

    proc.once("spawn", () => resolve());
    proc.once("exit", (code, signal) => {
      child = null;
      sessionId = null;
      promptBusy = false;
      for (const waiter of pending.values()) waiter.reject(new Error("ACP process stopped"));
      pending.clear();
      emit({ type: "process-exit", code, signal });
    });
  });
}

async function createSession() {
  if (sessionId) return sessionId;
  await startProcess();

  await rpc("initialize", {
    protocolVersion: 1,
    clientCapabilities: {},
    clientInfo: { name: "viewers-tube-local-bridge", version: "0.1.0" }
  });

  const result = await rpc("session/new", {
    cwd: WEB,
    mcpServers: [],
    _meta: { "viewers-tube": { additionalDirectories: [AI] } }
  });
  if (!result?.sessionId) throw new Error("ACP did not return a session ID.");
  sessionId = result.sessionId;
  emit({ type: "session-created" });
  return sessionId;
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error("Request body too large.");
  }
  return body ? JSON.parse(body) : {};
}

async function main() {
  const expected = (await readFile(TOKEN_FILE, "utf8")).trim();
  if (expected.length < 32) throw new Error("Bridge token is missing or invalid.");

  const server = http.createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const send = (status, data) => {
      res.writeHead(status);
      res.end(JSON.stringify(data));
    };

    try {
      const host = req.headers.host || "";
      if (!["127.0.0.1:8092", "localhost:8092"].includes(host)) {
        return send(403, { error: "Invalid host." });
      }
      const origin = req.headers.origin;
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return send(403, { error: "Origin not allowed." });
      }

      const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const a = Buffer.from(expected);
      const b = Buffer.from(supplied);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return send(401, { error: "Unauthorized." });
      }

      const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);

      if (req.method === "GET" && url.pathname === "/health") {
        return send(200, {
          bridge: "ready",
          process: child ? "running" : "stopped",
          session: sessionId ? "created" : "not-created",
          sandboxRequested: true,
          permissionPolicy: "deny-by-default"
        });
      }

      if (req.method === "POST" && url.pathname === "/v1/session") {
        const result = await createSession();
        return send(200, { session: "created", sessionId: result });
      }

      if (req.method === "POST" && url.pathname === "/v1/prompt") {
        const body = await readBody(req);
        if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 12000) {
          return send(400, { error: "Provide prompt text (1–12000 characters)." });
        }
        if (promptBusy) return send(409, { error: "A prompt is already running." });
        await createSession();
        promptBusy = true;
        try {
          const result = await rpc("session/prompt", {
            sessionId,
            prompt: [{ type: "text", text: body.text }]
          }, 300000);
          return send(200, { accepted: true, result });
        } finally {
          promptBusy = false;
        }
      }

      if (req.method === "GET" && url.pathname === "/v1/events") {
        const batch = events;
        events = [];
        return send(200, { events: batch });
      }

      if (req.method === "POST" && url.pathname === "/v1/cancel") {
        if (!sessionId) return send(409, { error: "No active session." });
        await rpc("session/cancel", { sessionId });
        return send(200, { cancelled: true });
      }

      if (req.method === "POST" && url.pathname === "/v1/stop") {
        if (child) child.kill("SIGTERM");
        return send(200, { stopping: true });
      }

      return send(404, { error: "Not found." });
    } catch (error) {
      emit({ type: "bridge-error", message: String(error?.message || "Request failed") });
      return send(500, { error: String(error?.message || "Bridge request failed") });
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(`Viewers Tube ACP bridge listening on ${HOST}:${PORT}`);
  });

  const shutdown = () => {
    if (child) child.kill("SIGTERM");
    server.close(() => process.exitCode = 0);
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch(error => {
  console.error(`ACP bridge startup failed: ${error.message}`);
  process.exitCode = 1;
});
