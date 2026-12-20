import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { execFile as execFileCallback } from "node:child_process";
import { mkdir, readdir, stat, readFile } from "node:fs/promises";

const execFile = promisify(execFileCallback);
const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = path.resolve(WEB, "..");
const REPORTS = path.join(ROOT, "audit-reports", "website-audits");
const SITEONE = path.join(os.homedir(), ".local/bin/siteone-crawler");
const LIGHTHOUSE = path.join(WEB, "node_modules/.bin/lighthouse");

const TARGETS = [
  "http://localhost:3001",
  "http://192.168.100.72:3001",
  "http://localhost:8787",
  "https://web.adnansajjadnew786.workers.dev"
];

async function run(command, args, timeout = 600000) {
  try {
    const result = await execFile(command, args, {
      cwd: WEB,
      timeout,
      maxBuffer: 30 * 1024 * 1024,
      env: { ...process.env, CI: "1" }
    });
    return { stdout: result.stdout || "", stderr: result.stderr || "" };
  } catch (error) {
    const exitCode = Number(error.code);
    if (command === "docker" && [1, 2, 3].includes(exitCode)) {
      return { stdout: error.stdout || "", stderr: error.stderr || "", exitCode };
    }
    throw new Error(
      `${command} failed: ${String(error.message).slice(0, 1000)}\n` +
      String(error.stderr || "").slice(-4000)
    );
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function safeTarget(value) {
  const url = new URL(value);
  if (!TARGETS.includes(url.origin) || url.username || url.password) {
    throw new Error("Target is not one of the four approved Viewers Tube environments.");
  }
  return url.origin;
}

async function save(type, report) {
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });
  const name = `${type}-${timestamp()}.json`;
  await import("node:fs/promises").then(fs =>
    fs.writeFile(path.join(REPORTS, name), JSON.stringify(report, null, 2), { mode: 0o600 })
  );
  return { name };
}

async function listReports() {
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });
  const names = await readdir(REPORTS);
  const results = [];
  for (const name of names.filter(n => /\.(json|html|csv|xml)$/i.test(n)).slice(-50).reverse()) {
    const info = await stat(path.join(REPORTS, name));
    results.push({ name, bytes: info.size, modified: info.mtime.toISOString() });
  }
  return results;
}

async function status() {
  return {
    service: "Viewers Tube On-Demand Website Audit Runner",
    status: "ready",
    execution: "local-only; on-demand; no listening port",
    tools: {
      siteone: SITEONE,
      playwright: "Playwright Chromium, Firefox and WebKit",
      lighthouse: LIGHTHOUSE,
      zap: "Docker OWASP ZAP passive baseline"
    },
    targets: TARGETS,
    reports: await listReports()
  };
}

async function siteoneAudit(target) {
  const stamp = timestamp();
  const jsonPath = path.join(REPORTS, `siteone-${stamp}.json`);
  const htmlPath = path.join(REPORTS, `siteone-${stamp}.html`);
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });

  const result = await run(SITEONE, [
    `--url=${target}`,
    "--max-depth=3",
    "--timeout=10",
    "--output=json",
    `--output-json-file=${jsonPath}`,
    `--output-html-report=${htmlPath}`,
    "--hide-progress-bar"
  ], 900000);

  let details = null;
  try { details = JSON.parse(await readFile(jsonPath, "utf8")); } catch {}

  const report = {
    scanner: "SiteOne Crawler",
    createdAt: new Date().toISOString(),
    target,
    jsonReport: path.basename(jsonPath),
    htmlReport: path.basename(htmlPath),
    details,
    output: result.stdout.slice(-8000),
    warnings: result.stderr.slice(-4000)
  };
  return { ...report, saved: await save("siteone-summary", report) };
}

async function playwrightAudit(target) {
  const { chromium, firefox, webkit } = await import("playwright");
  const browsers = [["Chromium", chromium], ["Firefox", firefox], ["WebKit", webkit]];
  const routes = ["/", "/login", "/watch", "/studio", "/admin/engineering"];
  const results = [];

  for (const [browserName, browserType] of browsers) {
    let browser;
    try {
      browser = await browserType.launch({ headless: true });
      const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
      const page = await context.newPage();
      const consoleErrors = [];
      const failedRequests = [];
      page.on("pageerror", e => consoleErrors.push(String(e.message).slice(0, 500)));
      page.on("console", m => {
        if (m.type() === "error") consoleErrors.push(m.text().slice(0, 500));
      });
      page.on("requestfailed", r => failedRequests.push({
        url: r.url().slice(0, 300),
        error: r.failure()?.errorText || "Request failed"
      }));

      for (const route of routes) {
        try {
          const response = await page.goto(target + route, {
            waitUntil: "domcontentloaded",
            timeout: 30000
          });
          results.push({
            browser: browserName,
            route,
            status: response?.status() ?? null,
            result: response && response.status() < 500 ? "passed" : "warning",
            note: route === "/admin/engineering"
              ? "Unauthenticated route smoke test; does not verify administrator access."
              : undefined
          });
        } catch (e) {
          results.push({
            browser: browserName,
            route,
            result: "failed",
            error: String(e.message).slice(0, 500)
          });
        }
      }
      results.push({
        browser: browserName,
        diagnostics: {
          consoleErrors: consoleErrors.slice(0, 40),
          failedRequests: failedRequests.slice(0, 40)
        }
      });
      await context.close();
    } catch (e) {
      results.push({
        browser: browserName,
        result: "unavailable",
        error: String(e.message).slice(0, 500)
      });
    } finally {
      await browser?.close().catch(() => {});
    }
  }

  const report = {
    scanner: "Playwright",
    type: "Browser and route smoke test",
    createdAt: new Date().toISOString(),
    target,
    results
  };
  return { ...report, saved: await save("playwright", report) };
}

async function lighthouseAudit(target) {
  const { chromium } = await import("playwright");
  const stamp = timestamp();
  const outputPath = path.join(REPORTS, `lighthouse-${stamp}.json`);
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });

  const browserPath = chromium.executablePath();
  await run(LIGHTHOUSE, [
    target,
    "--output=json",
    `--output-path=${outputPath}`,
    "--only-categories=performance,accessibility,best-practices,seo",
    `--chrome-path=${browserPath}`,
    "--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage"
  ], 600000);

  const raw = await readFile(outputPath, "utf8");
  const lighthouse = JSON.parse(raw);
  const categories = {};
  for (const [key, value] of Object.entries(lighthouse.categories || {})) {
    categories[key] = value.score == null ? null : Math.round(value.score * 100);
  }

  const report = {
    scanner: "Google Lighthouse",
    createdAt: new Date().toISOString(),
    target,
    categories,
    jsonReport: path.basename(outputPath)
  };
  return { ...report, saved: await save("lighthouse-summary", report) };
}

async function zapAudit(target) {
  const stamp = timestamp();
  const filename = `zap-${stamp}.json`;
  await mkdir(REPORTS, { recursive: true, mode: 0o700 });

  const result = await run("docker", [
    "run", "--rm", "--network", "host",
    "-v", `${REPORTS}:/zap/wrk:rw`,
    "ghcr.io/zaproxy/zaproxy:stable",
    "zap-baseline.py", "-t", target, "-J", filename
  ], 900000);

  let findings = null;
  try { findings = JSON.parse(await readFile(path.join(REPORTS, filename), "utf8")); } catch {}

  const report = {
    scanner: "OWASP ZAP",
    type: "Passive baseline security scan only",
    activeAttackScan: false,
    createdAt: new Date().toISOString(),
    target,
    findings,
    exitCode: result.exitCode ?? 0,
    scanStatus: result.exitCode === 2 ? "completed-with-warnings" :
      [1, 3].includes(result.exitCode) ? "completed-with-failures" : "completed",
    output: result.stdout.slice(-8000),
    warnings: result.stderr.slice(-4000)
  };
  return { ...report, saved: await save("zap-summary", report) };
}

const action = process.argv[2];
if (action === "status") {
  console.log(JSON.stringify(await status()));
} else {
  const target = safeTarget(process.argv[3] || "");
  let result;
  if (action === "siteone") result = await siteoneAudit(target);
  else if (action === "playwright") result = await playwrightAudit(target);
  else if (action === "lighthouse") result = await lighthouseAudit(target);
  else if (action === "zap") result = await zapAudit(target);
  else throw new Error("Unknown audit action.");
  console.log(JSON.stringify({ success: true, result }));
}
