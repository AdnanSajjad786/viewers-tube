import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import process from "node:process";

const API = (process.env.VIEWERS_TUBE_API_URL || "").replace(/\/+$/, "");
const SOURCE_BASE = (process.env.VIEWERS_TUBE_LOCAL_RTMP_URL ||
  "rtmp://127.0.0.1:1935").replace(/\/+$/, "");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const POLL_MS = Math.max(3000, Number(process.env.AGENT_POLL_MS || 5000));
const HEARTBEAT_MS = Math.max(10000, Number(process.env.AGENT_HEARTBEAT_MS || 15000));
const CONFIG_DIR = path.join(os.homedir(), ".viewers-tube");
const CONFIG_FILE = path.join(CONFIG_DIR, "agent.json");
const children = new Map();
let stopping = false;
let token = "";

function say(message) {
  console.log(`[VIEWERS TUBE] ${message}`);
}

function platform() {
  if (process.platform === "win32") return "WINDOWS";
  if (process.platform === "darwin") return "MACOS";
  return "LINUX";
}

function safeEqual(a, b) {
  return typeof a === "string" && typeof b === "string" && a === b;
}

async function api(pathname, options = {}, authenticated = true) {
  const localHttp = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(API);
  if (!API || (!/^https:\/\//i.test(API) && !localHttp)) {
    throw new Error("Use an HTTPS application URL; HTTP is allowed only for localhost testing.");
  }
  const headers = { "content-type": "application/json", ...(options.headers || {}) };
  if (authenticated) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${pathname}`, {
    ...options,
    headers,
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = typeof body.error === "string" ? body.error : `HTTP ${response.status}`;
    throw new Error(error);
  }
  return body;
}

function saveConfig(value) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(value, null, 2), {
    mode: 0o600,
  });
  try { fs.chmodSync(CONFIG_FILE, 0o600); } catch {}
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    throw new Error(`Agent is not paired. Run: node agent/agent.mjs pair YOUR_CODE`);
  }
  const data = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  if (!data.token) throw new Error("Agent token is missing. Pair this device again.");
  return data;
}

async function pair(code) {
  if (!/^[A-Fa-f0-9]{10}$/.test(code || "")) {
    throw new Error("Pairing code must contain exactly 10 hexadecimal characters.");
  }
  const result = await api("/api/streaming-agent/pair", {
    method: "POST",
    body: JSON.stringify({
      code: code.toUpperCase(),
      deviceName: os.hostname().slice(0, 80),
      platform: platform(),
    }),
  }, false);

  const issuedToken = result.token || result.agentToken;
  if (!issuedToken || typeof issuedToken !== "string") {
    throw new Error("Pairing response did not contain an agent token.");
  }
  saveConfig({ token: issuedToken, deviceName: os.hostname(), platform: platform() });
  say("Device paired. The private agent token was saved locally.");
  say("Keep this computer secure; do not share its agent configuration.");
}

function sourceUrl(relay, credentials) {
  const source = credentials.sourcePath || credentials.streamPath ||
    relay.streamPath || relay.stream?.streamPath;
  if (typeof source !== "string" || !source.trim()) {
    throw new Error("The relay did not provide a valid local source path.");
  }
  const clean = source.replace(/^\/+/, "");
  if (clean.includes("..") || /[\r\n]/.test(clean)) {
    throw new Error("Invalid source path.");
  }
  return `${SOURCE_BASE}/${clean}`;
}

function destinationUrl(credentials) {
  const value = credentials.targetUrl || credentials.target ||
    credentials.rtmpUrl || credentials.destinationUrl;
  if (typeof value !== "string") throw new Error("No destination URL was provided.");
  const url = new URL(value);
  if (!["rtmp:", "rtmps:"].includes(url.protocol) ||
      !url.hostname || url.username || url.password) {
    throw new Error("Destination must be a valid RTMP/RTMPS URL without embedded user information.");
  }
  return value;
}

function stopRelay(id) {
  const child = children.get(id);
  if (!child) return;
  children.delete(id);
  try { child.kill("SIGTERM"); } catch {}
  const timer = setTimeout(() => {
    try { if (!child.killed) child.kill("SIGKILL"); } catch {}
  }, 5000);
  timer.unref?.();
}

function startRelay(id, input, output) {
  stopRelay(id);
  const args = [
    "-hide_banner", "-loglevel", "error",
    "-i", input,
    "-map", "0:v?", "-map", "0:a?",
    "-c", "copy",
    "-f", "flv", output,
  ];
  const child = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "ignore"] });
  children.set(id, child);
  child.once("error", () => {
    if (children.get(id) === child) children.delete(id);
    say(`Relay ${id} could not start. Check that FFmpeg is installed.`);
  });
  child.once("exit", (code) => {
    if (children.get(id) === child) children.delete(id);
    if (!stopping) say(`Relay ${id} stopped (exit ${code ?? "unknown"}).`);
  });
  say(`Relay ${id} started independently.`);
}

async function heartbeat() {
  await api("/api/streaming-agent/heartbeat", { method: "POST", body: "{}" });
}

async function claim() {
  const result = await api("/api/streaming-agent/relays", {
    method: "POST",
    body: JSON.stringify({ action: "claim" }),
  });
  return Array.isArray(result.relays) ? result.relays : [];
}

async function credentialsFor(relay) {
  return api("/api/streaming-agent/credentials", {
    method: "POST",
    body: JSON.stringify({ relayId: relay.id }),
  });
}

async function runRelay(relay) {
  if (!relay?.id || typeof relay.id !== "string") return;
  if (children.has(relay.id)) return;

  try {
    const credentials = await credentialsFor(relay);
    const input = sourceUrl(relay, credentials);
    const output = destinationUrl(credentials);
    startRelay(relay.id, input, output);
  } catch (error) {
    // Never print credential responses, URLs, tokens, or FFmpeg arguments.
    say(`Relay ${relay.id} could not start: ${error.message}`);
    try {
      await api("/api/streaming-agent/relays", {
        method: "POST",
        body: JSON.stringify({ action: "status", relayId: relay.id, status: "FAILED" }),
      });
    } catch {}
  }
}

async function loop() {
  let lastHeartbeat = 0;
  while (!stopping) {
    try {
      const now = Date.now();
      if (now - lastHeartbeat >= HEARTBEAT_MS) {
        await heartbeat();
        lastHeartbeat = now;
      }

      const relays = await claim();
      const wanted = new Set(relays.map((r) => r.id).filter(Boolean));

      for (const id of children.keys()) {
        if (!wanted.has(id)) stopRelay(id);
      }

      for (const relay of relays) {
        if (!children.has(relay.id)) await runRelay(relay);
      }
    } catch (error) {
      say(`Temporary connection problem: ${error.message}`);
      // Existing FFmpeg processes are not all killed by a transient API error.
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

async function shutdown() {
  if (stopping) return;
  stopping = true;
  say("Stopping local relay processes...");
  for (const id of [...children.keys()]) stopRelay(id);
  process.exitCode = 0;
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

try {
  if (process.argv[2] === "pair") {
    await pair(process.argv[3]);
  } else if (process.argv[2] === "start") {
    if (!API) throw new Error("Set VIEWERS_TUBE_API_URL first.");
    token = loadConfig().token;
    say(`Agent online on ${platform()} (${os.hostname()}).`);
    say(`Local ingest base: ${SOURCE_BASE}`);
    say("FFmpeg output is suppressed to prevent destination credentials leaking into logs.");
    await loop();
  } else {
    console.log("Usage:");
    console.log("  VIEWERS_TUBE_API_URL=https://your-domain node agent/agent.mjs pair 0123456789");
    console.log("  VIEWERS_TUBE_API_URL=https://your-domain node agent/agent.mjs start");
  }
} catch (error) {
  console.error(`[VIEWERS TUBE] ${error.message}`);
  process.exitCode = 1;
}
