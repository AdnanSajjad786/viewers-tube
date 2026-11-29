import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile, readdir, lstat, rename, rm, chmod } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROOT = path.resolve("/home/adnan/viewers-tube/backups/engineering-control-centre/config-snapshots");
const PROJECT = process.cwd();
const FILES = [
  "package.json", "next.config.ts", "wrangler.jsonc", "open-next.config.ts",
  "tsconfig.json", "prisma/schema.prisma", "eslint.config.mjs", "postcss.config.mjs",
];
const hash = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const idPattern = /^config-\d{8}T\d{6}Z-[a-f0-9]{6}$/;

async function admin(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return false;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
  return user?.role === "ADMIN";
}

async function prepareRoot() {
  await mkdir(ROOT, { recursive: true, mode: 0o700 });
  await chmod(ROOT, 0o700);
  const info = await lstat(ROOT);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Unsafe snapshot storage directory.");
}

async function readCurrent() {
  const result = [];
  for (const name of FILES) {
    const full = path.join(PROJECT, name);
    const info = await lstat(full);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error(`Unsafe configuration file: ${name}`);
    const data = await readFile(full);
    result.push({ name, data, hash: hash(data), bytes: data.length, mode: info.mode });
  }
  return result;
}

async function verifiedSnapshots() {
  const names = (await readdir(ROOT, { withFileTypes: true }))
    .filter(x => x.isDirectory() && idPattern.test(x.name))
    .map(x => x.name).sort().reverse();
  const found = [];
  for (const name of names) {
    try {
      const folder = path.join(ROOT, name);
      const info = await lstat(folder);
      if (!info.isDirectory() || info.isSymbolicLink()) continue;
      const meta = JSON.parse(await readFile(path.join(folder, "manifest.json"), "utf8"));
      if (meta.id !== name || meta.verified !== true || !Array.isArray(meta.files)) continue;
      if (meta.files.length !== FILES.length || !FILES.every(f => meta.files.some((x: {name:string}) => x.name === f))) continue;
      let valid = true;
      for (const f of meta.files) {
        if (!FILES.includes(f.name)) { valid = false; break; }
        const item = await lstat(path.join(folder, f.name));
        if (!item.isFile() || item.isSymbolicLink() || hash(await readFile(path.join(folder, f.name))) !== f.hash) { valid = false; break; }
      }
      if (valid) found.push({ id: name, createdAt: meta.createdAt, files: meta.files.length, verified: true });
    } catch { /* incomplete or corrupt snapshots are never restore candidates */ }
  }
  return found;
}

async function createSnapshot(removeOld: boolean, onlyIfChanged: boolean) {
  const current = await readCurrent();
  const previous = (await verifiedSnapshots())[0] ?? null;
  if (onlyIfChanged && previous) {
    const meta = JSON.parse(await readFile(path.join(ROOT, previous.id, "manifest.json"), "utf8"));
    if (current.every(x => meta.files.some((f: {name:string;hash:string}) => f.name === x.name && f.hash === x.hash))) {
      return { id: previous.id, created: false, message: "Configuration unchanged; verified restore point retained." };
    }
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const id = `config-${stamp}-${randomBytes(3).toString("hex")}`;
  const stage = path.join(ROOT, `.${id}.tmp`);
  const finalPath = path.join(ROOT, id);
  await mkdir(stage, { mode: 0o700 });
  try {
    const files = [];
    for (const item of current) {
      const content = item.data.toString("utf8");
      if (/(?:API[_-]?KEY|SECRET|PASSWORD|PRIVATE[_-]?KEY|ACCESS[_-]?TOKEN)\s*[:=]\s*["']?[A-Za-z0-9_./+=-]{12,}/i.test(content)) {
        throw new Error(`Potential secret detected in ${item.name}; snapshot cancelled.`);
      }
      const target = path.join(stage, item.name);
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, item.data, { mode: 0o600 });
      files.push({ name: item.name, hash: item.hash, bytes: item.bytes });
    }
    for (const f of files) {
      if (hash(await readFile(path.join(stage, f.name))) !== f.hash) throw new Error(`Snapshot verification failed: ${f.name}`);
    }
    const manifest = { id, createdAt: new Date().toISOString(), verified: true, files };
    await writeFile(path.join(stage, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });
    await rename(stage, finalPath);

    // Replace older automatic restore points only after the new point is fully verified.
    if (removeOld) {
      const old = await readdir(ROOT, { withFileTypes: true });
      for (const entry of old) {
        if (entry.isDirectory() && idPattern.test(entry.name) && entry.name !== id) {
          await rm(path.join(ROOT, entry.name), { recursive: true, force: true });
        }
      }
    }
    return { id, created: true, message: "New configuration restore point saved and checksum-verified." };
  } catch (error) {
    await rm(stage, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!(await admin(request))) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    await prepareRoot();
    const snapshots = await verifiedSnapshots();
    const latest = snapshots[0] ?? null;
    const now = await readCurrent();
    let differences: { name: string; changed: boolean }[] = [];
    if (latest) {
      const meta = JSON.parse(await readFile(path.join(ROOT, latest.id, "manifest.json"), "utf8"));
      differences = meta.files.map((f: {name:string;hash:string}) => ({
        name: f.name, changed: !now.some(x => x.name === f.name && x.hash === f.hash),
      }));
    } else {
      differences = FILES.map(name => ({ name, changed: true }));
    }
    return NextResponse.json({ snapshots, latest, differences, files: FILES },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Configuration recovery GET failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to inspect configuration snapshots." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let safety = "";
  try {
    if (!(await admin(request))) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const body = await request.json() as { action?: string; confirmed?: boolean };
    await prepareRoot();

    if (body.action === "save" || body.action === "auto-sync") {
      const result = await createSnapshot(true, body.action === "auto-sync");
      return NextResponse.json({ ok: true, ...result });
    }

    if (body.action === "restore") {
      if (body.confirmed !== true) return NextResponse.json({ error: "Explicit restore confirmation is required." }, { status: 400 });
      const latest = (await verifiedSnapshots())[0];
      if (!latest) return NextResponse.json({ error: "No verified restore point exists." }, { status: 404 });
      const folder = path.join(ROOT, latest.id);
      const manifest = JSON.parse(await readFile(path.join(folder, "manifest.json"), "utf8"));
      if (manifest.files.length !== FILES.length || !FILES.every((name: string) => manifest.files.some((f: {name:string}) => f.name === name))) {
        throw new Error("Snapshot manifest does not match the approved configuration file list.");
      }
      const saved = [];
      for (const f of manifest.files) {
        if (!FILES.includes(f.name)) throw new Error(`Unexpected snapshot file: ${f.name}`);
        const data = await readFile(path.join(folder, f.name));
        if (hash(data) !== f.hash) throw new Error(`Snapshot checksum mismatch: ${f.name}`);
        const target = path.join(PROJECT, f.name);
        const info = await lstat(target);
        if (!info.isFile() || info.isSymbolicLink()) throw new Error(`Unsafe restore target: ${f.name}`);
        saved.push({ name: f.name, data, mode: info.mode });
      }

      // Preserve the live configuration before touching any target.
      const before = await readCurrent();
      safety = path.join(ROOT, `.pre-restore-${Date.now()}-${randomBytes(3).toString("hex")}`);
      await mkdir(safety, { mode: 0o700 });
      for (const item of before) {
        const target = path.join(safety, item.name);
        await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
        await writeFile(target, item.data, { mode: 0o600 });
      }
      await writeFile(path.join(safety, "safety-manifest.json"), JSON.stringify({
        createdAt: new Date().toISOString(),
        files: before.map(x => ({ name: x.name, hash: x.hash, bytes: x.bytes })),
      }, null, 2), { mode: 0o600 });

      try {
        for (const item of saved) {
          const target = path.join(PROJECT, item.name);
          const temp = `${target}.restore-${process.pid}.tmp`;
          await writeFile(temp, item.data, { mode: item.mode });
          await rename(temp, target);
        }
        const after = await readCurrent();
        for (const item of saved) {
          const check = after.find(x => x.name === item.name);
          if (!check || check.hash !== hash(item.data)) throw new Error(`Post-restore verification failed: ${item.name}`);
        }
      } catch (restoreError) {
        // Roll back every file from the temporary pre-restore safety point.
        for (const item of before) {
          const target = path.join(PROJECT, item.name);
          const temp = `${target}.rollback-${process.pid}.tmp`;
          await writeFile(temp, item.data, { mode: item.mode });
          await rename(temp, target);
        }
        const rolledBack = await readCurrent();
        if (!before.every(x => rolledBack.some(y => y.name === x.name && y.hash === x.hash))) {
          throw new Error("Restore failed and automatic rollback verification also failed. The pre-restore safety copy has been preserved at " + safety);
        }
        await rm(safety, { recursive: true, force: true });
        safety = "";
        throw restoreError;
      }

      await rm(safety, { recursive: true, force: true });
      safety = "";
      await writeFile(path.join(ROOT, "last-restore-result.json"), JSON.stringify({
        restoredAt: new Date().toISOString(), snapshotId: latest.id, verified: true,
        files: saved.map(x => x.name),
      }, null, 2), { mode: 0o600 });
      return NextResponse.json({ ok: true, id: latest.id, message: `Restored and verified ${saved.length} configuration files. Pre-restore safety copy was removed after successful verification.` });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    console.error("Configuration recovery action failed:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Configuration operation failed.",
      safetyCopyPreserved: Boolean(safety),
      safetyPath: safety || undefined,
    }, { status: 500 });
  }
}
