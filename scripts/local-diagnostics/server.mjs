import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const token = process.env.LOCAL_DIAGNOSTICS_TOKEN;
const port = 8091;

if (!token || token.length < 32) {
  console.error("LOCAL_DIAGNOSTICS_TOKEN must contain at least 32 characters.");
  process.exit(1);
}

async function service(name) {
  const { stdout } = await run("systemctl", [
    "show", name, "--property=ActiveState",
    "--property=SubState", "--no-pager"
  ], { timeout: 5000 });
  const values = Object.fromEntries(
    stdout.trim().split("\n").map(line => line.split("="))
  );
  const active = values.ActiveState === "active";
  return {
    status: active ? "healthy" :
      values.ActiveState === "inactive" ? "error" : "warning",
    detail: `${name}: ${values.ActiveState} (${values.SubState})`,
    observable: true
  };
}

async function container(name) {
  const { stdout } = await run("docker", [
    "inspect", name, "--format",
    "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}"
  ], { timeout: 5000 });
  const value = stdout.trim();
  const running = value.startsWith("running");
  const healthy = value.includes(" healthy");
  return {
    status: !running ? "error" : healthy ? "healthy" : "warning",
    detail: `${name}: ${value}`,
    observable: true
  };
}

async function inspect(component) {
  if (component === "workerHeartbeat")
    return service("viewers-tube-worker.service");

  if (component === "nextFramework" || component === "apiRuntime")
    return service("viewers-tube-web.service");

  if (component === "website")
    return service("viewers-tube-web.service");

  if (component === "worker")
    return service("viewers-tube-worker.service");

  if (component === "revive") {
    const state = await service("revive-adserver.service");
    const response = await fetch("http://127.0.0.1:8090/", {
      signal: AbortSignal.timeout(4000),
      redirect: "follow"
    });
    return {
      status: state.status === "healthy" && response.ok ? "healthy" : "error",
      detail: `Revive HTTP ${response.status}. ${state.detail}`,
      issues: response.ok ? [] : ["Revive HTTP check failed."]
    };
  }

  if (component === "reviveDatabase")
    return container("revive-local-db");

  if (component === "mediamtx") {
    const state = await container("viewers-tube-mediamtx");
    const response = await fetch("http://127.0.0.1:9997/v3/paths/list", {
      signal: AbortSignal.timeout(4000)
    });
    const data = await response.json();
    const valid = Array.isArray(data.items);
    const healthy = state.status === "healthy" && response.ok && valid;
    return {
      status: healthy ? "healthy" : "error",
      detail: `MediaMTX: ${state.detail}; API HTTP ${response.status}; ${valid ? data.items.length : 0} paths.`,
      issues: healthy ? [] : ["Check MediaMTX container and API."]
    };
  }

  throw new Error("Diagnostic component not allowed.");
}



// Dedicated Cloudflare Preview controls.
// This is intentionally separate from generic component repair.
// Only the exact preview service can be started or stopped.
async function previewStatus() {
  const { stdout } = await run("systemctl", [
    "show", "viewers-tube-preview.service",
    "--property=ActiveState",
    "--property=SubState",
    "--no-pager"
  ], { timeout: 5000 });

  const values = Object.fromEntries(
    stdout.trim().split("\n").map(line => line.split("="))
  );

  const active = values.ActiveState === "active";

  const ports = await run("ss", ["-ltnH"], { timeout: 5000 });
  const listening = ports.stdout.split("\n").some(line =>
    /:8787(?:\s|$)/.test(line)
  );

  let httpStatus = null;
  let httpReady = false;

  if (listening) {
    try {
      const response = await fetch("http://127.0.0.1:8787/", {
        signal: AbortSignal.timeout(2500),
        redirect: "follow"
      });
      httpStatus = response.status;
      httpReady = response.ok;
    } catch {
      httpReady = false;
    }
  }

  const healthy = active && listening && httpReady;
  const inactive = !active && !listening;

  return {
    status: healthy ? "healthy" : inactive ? "inactive" : "warning",
    active,
    listening,
    httpReady,
    httpStatus,
    serviceState: values.ActiveState || "unknown",
    serviceSubState: values.SubState || "unknown",
    detail: `Preview service: ${values.ActiveState || "unknown"} (${values.SubState || "unknown"}); port 8787: ${listening ? "listening" : "closed"}; HTTP: ${httpStatus ?? "not available"}.`,
    observable: true
  };
}

async function previewAction(action) {
  if (action === "status") {
    return previewStatus();
  }

  if (action === "start") {
    await run("sudo", [
      "-n", "/usr/bin/systemctl",
      "start", "viewers-tube-preview.service"
    ], { timeout: 20000 });

    // Wait up to 45 seconds for systemd, port and HTTP readiness.
    for (let attempt = 0; attempt < 30; attempt++) {
      const state = await previewStatus();
      if (state.status === "healthy") {
        return {
          ...state,
          action: "start",
          detail: "Cloudflare Preview started and HTTP readiness verified."
        };
      }
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    const state = await previewStatus();
    return {
      ...state,
      action: "start",
      detail: `Start was requested, but full readiness was not verified. ${state.detail} Preview has not been automatically stopped.`
    };
  }

  if (action === "stop") {
    await run("sudo", [
      "-n", "/usr/bin/systemctl",
      "stop", "viewers-tube-preview.service"
    ], { timeout: 20000 });

    // Verify that systemd is inactive and port 8787 is closed.
    for (let attempt = 0; attempt < 20; attempt++) {
      const state = await previewStatus();
      if (state.status === "inactive") {
        return {
          ...state,
          action: "stop",
          detail: "Cloudflare Preview stopped. Service inactive and port 8787 closed."
        };
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    const state = await previewStatus();
    return {
      ...state,
      action: "stop",
      detail: `Stop was requested, but shutdown verification is incomplete. ${state.detail}`
    };
  }

  throw new Error("Preview action not allowed.");
}


const repairTargets = {
  workerHeartbeat: { type: "service", name: "viewers-tube-worker.service" },
  nextFramework: { type: "service", name: "viewers-tube-web.service" },
  apiRuntime: { type: "service", name: "viewers-tube-web.service" },
  website: { type: "service", name: "viewers-tube-web.service" },
  worker: { type: "service", name: "viewers-tube-worker.service" },
  revive: { type: "service", name: "revive-adserver.service" },
  reviveDatabase: { type: "container", name: "revive-local-db" },
  mediamtx: { type: "container", name: "viewers-tube-mediamtx" }
};

async function repair(component) {
  const target = repairTargets[component];
  if (!target) throw new Error("Repair target is not allowlisted.");

  if (target.type === "service") {
    await run("systemctl", ["restart", target.name], { timeout: 20000 });
  } else {
    await run("docker", ["restart", "--time", "10", target.name], {
      timeout: 25000
    });
  }

  await new Promise(resolve => setTimeout(resolve, 2500));
  const verification = await inspect(component);

  return {
    ...verification,
    repaired: verification.status === "healthy",
    detail: `Restart requested for ${target.name}. ${verification.detail}`
  };
}


// Passive local health monitor only. It never restarts services automatically.
// All repairs must be initiated by an authenticated administrator through /repair
// after an explicit confirmation in the Admin UI.
let lastDatabaseNotice = 0;
let monitoring = false;

async function monitorLocalPlatform() {
  if (monitoring) return;
  monitoring = true;

  try {
    try {
      const response = await fetch("http://127.0.0.1:3001/login", {
        signal: AbortSignal.timeout(8000),
        redirect: "follow"
      });
      if (!response.ok) {
        console.error(`[health-monitor] Website health alert: HTTP ${response.status}. No automatic restart performed.`);
      }
    } catch (error) {
      console.error("[health-monitor] Website unreachable. No automatic restart performed:", error instanceof Error ? error.message : "unknown error");
    }

    try {
      const response = await fetch("http://127.0.0.1:3001/api/health", {
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok && Date.now() - lastDatabaseNotice >= 300000) {
        lastDatabaseNotice = Date.now();
        console.error(`[health-monitor] API/database health alert: HTTP ${response.status}. No automatic restart performed.`);
      }
    } catch (error) {
      if (Date.now() - lastDatabaseNotice >= 300000) {
        lastDatabaseNotice = Date.now();
        console.error("[health-monitor] API/database health check unreachable. No automatic restart performed:", error instanceof Error ? error.message : "unknown error");
      }
    }
  } finally {
    monitoring = false;
  }
}

setTimeout(() => {
  monitorLocalPlatform().catch(error =>
    console.error("[health-monitor] Watchdog error:", error)
  );
  setInterval(() => {
    monitorLocalPlatform().catch(error =>
      console.error("[health-monitor] Watchdog error:", error)
    );
  }, 30000);
}, 15000);

const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");

  const origin = req.headers.origin;
  const allowedOrigins = new Set([
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "http://localhost:8787",
    "http://127.0.0.1:8787"
  ]);

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Vary", "Origin");
  }

  if (req.method === "OPTIONS") {
    if (!origin || !allowedOrigins.has(origin)) {
      res.writeHead(403).end(JSON.stringify({ error: "Local origin required." }));
      return;
    }
    res.writeHead(204).end();
    return;
  }

  if (req.method !== "POST" || !["/diagnose", "/repair", "/preview"].includes(req.url)) {
    res.writeHead(404).end(JSON.stringify({ error: "Not found" }));
    return;
  }


  // Preview control is deliberately restricted to the local port-3001
  // administrator dashboard, never the preview site or remote origins.
  if (
    req.url === "/preview" &&
    !["http://localhost:3001", "http://127.0.0.1:3001"].includes(origin)
  ) {
    res.writeHead(403).end(JSON.stringify({
      error: "Preview controls require the local Engineering Control Centre."
    }));
    return;
  }

  const match = /^Bearer (\d{13})\.([a-f0-9]{64})$/.exec(
    req.headers.authorization || ""
  );
  if (!origin || !allowedOrigins.has(origin) || !match) {
    res.writeHead(401).end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }

  const expires = Number(match[1]);
  const supplied = Buffer.from(match[2], "hex");
  const expected = createHmac("sha256", token)
    .update(`${match[1]}.${origin}`)
    .digest();

  if (
    expires <= Date.now() ||
    expires > Date.now() + 65_000 ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    res.writeHead(401).end(JSON.stringify({ error: "Invalid or expired token." }));
    return;
  }

  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 16384) {
      res.writeHead(413).end(JSON.stringify({ error: "Request too large" }));
      return;
    }
  }

  try {
    const payload = JSON.parse(body);

    if (req.url === "/preview") {
      const action = payload.action;

      if (!["status", "start", "stop"].includes(action)) {
        res.writeHead(400).end(JSON.stringify({
          error: "Invalid Preview action."
        }));
        return;
      }

      if (action === "start" && payload.confirm !== "START_VIEWERS_TUBE_PREVIEW") {
        res.writeHead(400).end(JSON.stringify({
          error: "Explicit Preview start confirmation required."
        }));
        return;
      }

      if (action === "stop" && payload.confirm !== "STOP_VIEWERS_TUBE_PREVIEW") {
        res.writeHead(400).end(JSON.stringify({
          error: "Explicit Preview stop confirmation required."
        }));
        return;
      }

      const result = await previewAction(action);
      res.writeHead(200).end(JSON.stringify(result));
      return;
    }

    if (req.url === "/repair") {
      if (payload.confirm !== "RESTART_LOCAL_COMPONENT") {
        res.writeHead(400).end(JSON.stringify({ error: "Explicit repair confirmation required." }));
        return;
      }
      const result = await repair(payload.component);
      res.writeHead(200).end(JSON.stringify(result));
      return;
    }
    const result = await inspect(payload.component);
    res.writeHead(200).end(JSON.stringify(result));
  } catch (error) {
    res.writeHead(200).end(JSON.stringify({
      status: "error",
      detail: error instanceof Error ? error.message : "Host diagnostic failed.",
      issues: ["Review host service and container logs."]
    }));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Local diagnostics listening on 127.0.0.1:${port}`);
});
