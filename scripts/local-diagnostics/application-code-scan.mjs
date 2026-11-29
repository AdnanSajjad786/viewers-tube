import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const exec = promisify(execFile);
const root = process.cwd();

const targets = [
  "src/app/api",
  "src/app/repair-centre",
  "src/lib",
  "scripts",
];

const excluded = new Set([
  "node_modules",
  ".next",
  ".open-next",
  "backups",
  "dist",
  "build",
]);

async function collect(dir, results = []) {
  let entries;

  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (excluded.has(entry.name) ||
        entry.name.includes(".bak-") ||
        entry.name.includes(".before-")) continue;

    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      await collect(full, results);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      results.push(path.relative(root, full));
    }
  }

  return results;
}

async function runCheck(name, command, args) {
  try {
    const result = await exec(command, args, {
      cwd: root,
      timeout: 180000,
      maxBuffer: 8 * 1024 * 1024,
    });

    return {
      name,
      passed: true,
      output: (result.stdout || "").slice(-20000),
    };
  } catch (error) {
    return {
      name,
      passed: false,
      code: error.code ?? null,
      output: [
        error.stdout || "",
        error.stderr || "",
        error.message || "",
      ].join("\n").slice(-20000),
    };
  }
}

const files = [];

for (const target of targets) {
  await collect(path.join(root, target), files);
}

const uniqueFiles = [...new Set(files)].sort();

const checks = [];

checks.push(await runCheck(
  "eslint-api",
  "./node_modules/.bin/eslint",
  ["src/app/api"]
));

checks.push(await runCheck(
  "eslint-repair-centre",
  "./node_modules/.bin/eslint",
  ["src/app/repair-centre"]
));

const report = {
  scanner: "AS Sentinel Application Code Scanner",
  version: "0.2.0",
  timestamp: new Date().toISOString(),
  project: path.basename(root),
  filesInspected: uniqueFiles.length,
  sourceFiles: uniqueFiles,
  checks,
  skippedChecks: [{
    name: "typescript",
    reason: "Full-project TypeScript check deferred because it exceeded the available Node.js heap on this 8 GB RAM machine.",
  }],
  summary: {
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
  },
  safety: {
    sourceFilesModified: false,
    environmentFilesRead: false,
    shellCommandsAllowed: false,
    automaticRepairsEnabled: false,
  },
};

console.log(JSON.stringify(report, null, 2));

if (report.summary.failed > 0) {
  process.exitCode = 1;
}
