import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile, readdir, lstat, rename, chmod } from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const PROJECT = process.cwd();
const SNAPSHOT_ROOT = path.resolve(PROJECT, "..", "backups", "engineering-control-centre", "config-snapshots");
const CONFIG_FILES = [
  "package.json", "next.config.ts", "wrangler.jsonc", "open-next.config.ts",
  "tsconfig.json", "prisma/schema.prisma", "eslint.config.mjs", "postcss.config.mjs",
];
const SNAPSHOT_ID = /^config-\d{8}T\d{6}Z-[a-f0-9]{6}$/;
const hash = (value) => createHash("sha256").update(value).digest("hex");

function safeGitPath(value) {
  return typeof value === "string" && value.length > 0 && value.length < 500 &&
    !/[\r\n\0]/.test(value) && !path.isAbsolute(value) &&
    !value.split(/[\\/]/).includes("..") &&
    !value.split(/[\\/]/).includes(".git") &&
    !/(^|\/)\.env($|\.)|\.pem$|\.key$|credentials|secrets/i.test(value);
}

async function git(...args) {
  const result = await run("git", args, {
    cwd: PROJECT, timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  });
  return result.stdout;
}

async function gitStatus() {
  const [branchRaw, statusRaw, remoteRaw, commitRaw, stagedFilesRaw] = await Promise.all([
    git("branch", "--show-current"),
    git("status", "--porcelain=v1", "--untracked-files=all"),
    git("remote", "get-url", "origin").catch(() => ""),
    git("log", "-1", "--format=%h|%cI|%s").catch(() => ""),
    git("diff", "--cached", "--name-only"),
  ]);
  const branch = branchRaw.trim();
  const raw = statusRaw.replace(/\r?\n$/, "");
  const remote = remoteRaw.trim();
  const commit = commitRaw.trim();
  const stagedRaw = stagedFilesRaw.trim();
  const files = raw.split("\n").filter(Boolean).map((line) => ({
    code: line.slice(0, 2),
    path: line.slice(3).includes(" -> ") ? line.slice(3).split(" -> ").pop() : line.slice(3),
  }));
  const staged = files.filter((f) => f.code[0] !== " " && f.code[0] !== "?").length;
  const unstaged = files.filter((f) => f.code[1] !== " " && f.code[1] !== "?").length;
  const [commitHash = "", date = "", message = ""] = commit.split("|");
  return {
    branch,
    remote: remote.replace(/(https?:\/\/)[^/@]+@/i, "$1"),
    connected: Boolean(remote), files, staged, unstaged,
    untracked: files.filter((f) => f.code === "??").length,
    stagedFiles: stagedRaw.split("\n").filter(Boolean),
    lastCommit: { hash: commitHash, date, message }, checkedAt: new Date().toISOString(),
  };
}

export async function handleGit(payload) {
  if (!payload || typeof payload !== "object") throw new Error("Invalid Git request.");
  const action = payload.action;
  if (action === "status") return await gitStatus();
  if (action === "diff") {
    const file = payload.file;
    if (!safeGitPath(file)) throw new Error("Unsafe file path.");
    const current = await gitStatus();
    if (!current.files.some((f) => f.path === file) && !current.stagedFiles.includes(file)) {
      const error = new Error("File is not currently changed."); error.statusCode = 404; throw error;
    }
    let diff = "";
    try { diff = await git("diff", "--no-ext-diff", "--unified=3", "--", file); } catch {}
    try { diff += "\n" + await git("diff", "--cached", "--no-ext-diff", "--unified=3", "--", file); } catch {}
    if (!diff.trim()) {
      const full = path.resolve(PROJECT, file);
      if (!full.startsWith(PROJECT + path.sep)) throw new Error("Unsafe file path.");
      const info = await lstat(full);
      if (!info.isFile() || info.isSymbolicLink()) throw new Error("Not a regular file.");
      diff = (await readFile(full, "utf8")).slice(0, 30000);
    }
    return { path: file, diff: diff.slice(0, 60000) };
  }

  if (payload.confirmed !== true) {
    const error = new Error("Explicit administrator confirmation is required."); error.statusCode = 400; throw error;
  }

  if (action === "stage") {
    if (!Array.isArray(payload.files) || !payload.files.length || payload.files.length > 100) {
      const error = new Error("Select one or more files to stage."); error.statusCode = 400; throw error;
    }
    const current = await gitStatus();
    const allowed = new Set(current.files.map((f) => f.path));
    const selected = [...new Set(payload.files)];
    if (selected.some((file) => !safeGitPath(file) || !allowed.has(file))) {
      const error = new Error("A selected path is unsafe or no longer changed. Refresh and review again."); error.statusCode = 400; throw error;
    }
    for (const file of selected) {
      const full = path.resolve(PROJECT, file);
      if (!full.startsWith(PROJECT + path.sep)) throw new Error("Unsafe selected path.");
      const info = await lstat(full);
      if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw new Error("Only regular files and directories can be staged.");
    }
    await git("add", "--", ...selected);
    return { ok: true, message: `Staged ${selected.length} selected file(s).`, stagedFiles: (await gitStatus()).stagedFiles };
  }

  if (action === "commit") {
    const message = typeof payload.message === "string" ? payload.message.trim() : "";
    if (!message || message.length > 200 || /[\r\n\0]/.test(message)) {
      const error = new Error("Enter a one-line commit message (maximum 200 characters)."); error.statusCode = 400; throw error;
    }
    if (!Array.isArray(payload.files) || !payload.files.length || payload.files.length > 100 || payload.files.some((f) => !safeGitPath(f))) {
      const error = new Error("The exact reviewed file list is required before committing."); error.statusCode = 400; throw error;
    }
    const staged = (await git("diff", "--cached", "--name-only")).trim().split("\n").filter(Boolean).sort();
    const reviewed = [...new Set(payload.files)].sort();
    if (!staged.length || staged.length !== reviewed.length || staged.some((file, i) => file !== reviewed[i])) {
      const error = new Error("Commit blocked: staged files do not exactly match the reviewed file list. Refresh, inspect and stage the intended files again."); error.statusCode = 409; throw error;
    }
    await git("commit", "-m", message);
    return { ok: true, message: "Local commit created from exactly the reviewed staged files.", status: await gitStatus() };
  }

  if (action === "push") {
    const current = await gitStatus();
    if (!current.connected || !current.branch) {
      const error = new Error("Origin remote or current branch is missing."); error.statusCode = 400; throw error;
    }
    if (current.files.length) {
      const error = new Error("Working tree is not clean. Review and commit remaining changes before pushing."); error.statusCode = 409; throw error;
    }
    await git("push", "origin", current.branch);
    return { ok: true, message: `Pushed branch ${current.branch} to origin.` };
  }
  const error = new Error("Unknown Git action."); error.statusCode = 400; throw error;
}

async function prepareSnapshotRoot() {
  await mkdir(SNAPSHOT_ROOT, { recursive: true, mode: 0o700 });
  await chmod(SNAPSHOT_ROOT, 0o700);
  const info = await lstat(SNAPSHOT_ROOT);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Unsafe configuration snapshot directory.");
}

async function readCurrentConfig() {
  const result = [];
  for (const name of CONFIG_FILES) {
    const full = path.join(PROJECT, name);
    const info = await lstat(full);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error(`Unsafe configuration file: ${name}`);
    const data = await readFile(full);
    result.push({ name, data, hash: hash(data), bytes: data.length, mode: info.mode });
  }
  return result;
}

async function verifiedSnapshots() {
  const entries = await readdir(SNAPSHOT_ROOT, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isDirectory() && SNAPSHOT_ID.test(entry.name)).map((entry) => entry.name).sort().reverse();
  const valid = [];
  for (const id of names) {
    try {
      const folder = path.join(SNAPSHOT_ROOT, id);
      const folderInfo = await lstat(folder);
      if (!folderInfo.isDirectory() || folderInfo.isSymbolicLink()) continue;
      const manifest = JSON.parse(await readFile(path.join(folder, "manifest.json"), "utf8"));
      if (manifest.id !== id || manifest.verified !== true || !Array.isArray(manifest.files)) continue;
      if (manifest.files.length !== CONFIG_FILES.length || !CONFIG_FILES.every((name) => manifest.files.some((item) => item.name === name))) continue;
      let ok = true;
      for (const item of manifest.files) {
        if (!CONFIG_FILES.includes(item.name)) { ok = false; break; }
        const filePath = path.join(folder, item.name);
        const info = await lstat(filePath);
        if (!info.isFile() || info.isSymbolicLink() || hash(await readFile(filePath)) !== item.hash) { ok = false; break; }
      }
      if (ok) valid.push({ id, createdAt: manifest.createdAt, files: manifest.files.length, verified: true });
    } catch { /* Invalid/incomplete snapshots are not restore candidates. */ }
  }
  return valid;
}

async function createSnapshot(onlyIfChanged) {
  const current = await readCurrentConfig();
  const previous = (await verifiedSnapshots())[0] || null;
  if (onlyIfChanged && previous) {
    const manifest = JSON.parse(await readFile(path.join(SNAPSHOT_ROOT, previous.id, "manifest.json"), "utf8"));
    if (current.every((item) => manifest.files.some((entry) => entry.name === item.name && entry.hash === item.hash))) {
      return { id: previous.id, created: false, message: "Configuration unchanged; existing verified restore points retained." };
    }
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const id = `config-${stamp}-${randomBytes(3).toString("hex")}`;
  const stage = path.join(SNAPSHOT_ROOT, `.${id}.tmp`);
  const destination = path.join(SNAPSHOT_ROOT, id);
  await mkdir(stage, { mode: 0o700 });
  try {
    const manifestFiles = [];
    for (const item of current) {
      const content = item.data.toString("utf8");
      if (/(?:API[_-]?KEY|SECRET|PASSWORD|PRIVATE[_-]?KEY|ACCESS[_-]?TOKEN)\s*[:=]\s*["']?[A-Za-z0-9_./+=-]{12,}/i.test(content)) {
        throw new Error(`Potential secret detected in ${item.name}; snapshot cancelled.`);
      }
      const target = path.join(stage, item.name);
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, item.data, { mode: 0o600 });
      manifestFiles.push({ name: item.name, hash: item.hash, bytes: item.bytes });
    }
    for (const item of manifestFiles) if (hash(await readFile(path.join(stage, item.name))) !== item.hash) throw new Error(`Snapshot verification failed: ${item.name}`);
    await writeFile(path.join(stage, "manifest.json"), JSON.stringify({ id, createdAt: new Date().toISOString(), verified: true, files: manifestFiles }, null, 2), { mode: 0o600 });
    await rename(stage, destination);
    return { id, created: true, message: "New configuration restore point saved and checksum-verified. Previous restore points were retained." };
  } catch (error) {
    const { rm } = await import("node:fs/promises");
    await rm(stage, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

export async function handleConfiguration(method, payload = {}) {
  await prepareSnapshotRoot();
  if (method === "GET") {
    const snapshots = await verifiedSnapshots();
    const latest = snapshots[0] || null;
    const current = await readCurrentConfig();
    let differences;
    if (latest) {
      const manifest = JSON.parse(await readFile(path.join(SNAPSHOT_ROOT, latest.id, "manifest.json"), "utf8"));
      differences = manifest.files.map((item) => ({ name: item.name, changed: !current.some((now) => now.name === item.name && now.hash === item.hash) }));
    } else differences = CONFIG_FILES.map((name) => ({ name, changed: true }));
    return { snapshots, latest, differences, files: CONFIG_FILES };
  }
  if (method !== "POST") { const error = new Error("Method not allowed."); error.statusCode = 405; throw error; }
  if (payload.action === "save" || payload.action === "auto-sync") return { ok: true, ...(await createSnapshot(payload.action === "auto-sync")) };
  if (payload.action !== "restore") { const error = new Error("Unknown configuration action."); error.statusCode = 400; throw error; }
  if (payload.confirmed !== true) { const error = new Error("Explicit restore confirmation is required."); error.statusCode = 400; throw error; }
  const latest = (await verifiedSnapshots())[0];
  if (!latest) { const error = new Error("No verified restore point exists."); error.statusCode = 404; throw error; }
  const folder = path.join(SNAPSHOT_ROOT, latest.id);
  const manifest = JSON.parse(await readFile(path.join(folder, "manifest.json"), "utf8"));
  if (!Array.isArray(manifest.files) || manifest.files.length !== CONFIG_FILES.length || !CONFIG_FILES.every((name) => manifest.files.some((item) => item.name === name))) throw new Error("Snapshot manifest does not match the approved configuration file list.");
  const restoreItems = [];
  for (const item of manifest.files) {
    if (!CONFIG_FILES.includes(item.name)) throw new Error(`Unexpected snapshot file: ${item.name}`);
    const data = await readFile(path.join(folder, item.name));
    if (hash(data) !== item.hash) throw new Error(`Snapshot checksum mismatch: ${item.name}`);
    const target = path.join(PROJECT, item.name);
    const info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error(`Unsafe restore target: ${item.name}`);
    restoreItems.push({ name: item.name, data, mode: info.mode });
  }
  const before = await readCurrentConfig();
  const safetyId = `.pre-restore-${Date.now()}-${randomBytes(3).toString("hex")}`;
  const safetyPath = path.join(SNAPSHOT_ROOT, safetyId);
  await mkdir(safetyPath, { mode: 0o700 });
  for (const item of before) {
    const target = path.join(safetyPath, item.name);
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, item.data, { mode: 0o600 });
  }
  const safetyManifest = { createdAt: new Date().toISOString(), snapshotId: latest.id, files: before.map((item) => ({ name: item.name, hash: item.hash, bytes: item.bytes })) };
  await writeFile(path.join(safetyPath, "safety-manifest.json"), JSON.stringify(safetyManifest, null, 2), { mode: 0o600 });
  for (const item of safetyManifest.files) {
    if (hash(await readFile(path.join(safetyPath, item.name))) !== item.hash) {
      throw new Error(`Pre-restore safety copy verification failed: ${item.name}. Safety directory retained: ${safetyId}`);
    }
  }
  try {
    for (const item of restoreItems) {
      const target = path.join(PROJECT, item.name);
      const temporary = `${target}.restore-${process.pid}.tmp`;
      await writeFile(temporary, item.data, { mode: item.mode });
      await rename(temporary, target);
    }
    const after = await readCurrentConfig();
    if (!restoreItems.every((item) => after.some((now) => now.name === item.name && now.hash === hash(item.data)))) throw new Error("Post-restore checksum verification failed.");
  } catch (restoreError) {
    for (const item of before) {
      const target = path.join(PROJECT, item.name);
      const temporary = `${target}.rollback-${process.pid}.tmp`;
      await writeFile(temporary, item.data, { mode: item.mode });
      await rename(temporary, target);
    }
    const rolledBack = await readCurrentConfig();
    if (!before.every((item) => rolledBack.some((now) => now.name === item.name && now.hash === item.hash))) {
      const error = new Error(`Restore and rollback verification failed. Safety copy retained: ${safetyId}`); error.statusCode = 500; throw error;
    }
    const error = new Error(`Restore failed; original configuration was restored. Safety copy retained: ${safetyId}. ${restoreError instanceof Error ? restoreError.message : "Unknown error"}`); error.statusCode = 500; throw error;
  }
  await writeFile(path.join(SNAPSHOT_ROOT, "last-restore-result.json"), JSON.stringify({ restoredAt: new Date().toISOString(), snapshotId: latest.id, safetyCopyId: safetyId, verified: true, files: restoreItems.map((item) => item.name) }, null, 2), { mode: 0o600 });
  return { ok: true, id: latest.id, safetyCopyId: safetyId, message: `Restored and verified ${restoreItems.length} configuration files. Pre-restore safety copy retained as ${safetyId}.` };
}
