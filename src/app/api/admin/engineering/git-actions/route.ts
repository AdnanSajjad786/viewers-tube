import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, lstat } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const run = promisify(execFile);
const ROOT = process.cwd();

async function git(...args: string[]) {
  const r = await run("git", args, { cwd: ROOT, timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
  return r.stdout.trim();
}
async function isAdmin(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return false;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
  return user?.role === "ADMIN";
}
async function status() {
  const [branch, raw, remote, commit, stagedRaw] = await Promise.all([
    git("branch", "--show-current"),
    git("status", "--porcelain=v1", "--untracked-files=all"),
    git("remote", "get-url", "origin").catch(() => ""),
    git("log", "-1", "--format=%h|%cI|%s").catch(() => ""),
    git("diff", "--cached", "--name-only"),
  ]);
  const files = raw.split("\n").filter(Boolean).map(line => ({
    code: line.slice(0, 2),
    path: line.slice(3).includes(" -> ") ? line.slice(3).split(" -> ").pop()! : line.slice(3),
  }));
  const staged = files.filter(f => f.code[0] !== " " && f.code[0] !== "?").length;
  const unstaged = files.filter(f => f.code[1] !== " " && f.code[1] !== "?").length;
  const [hash = "", date = "", message = ""] = commit.split("|");
  return {
    branch, remote: remote.replace(/(https?:\/\/)[^/@]+@/i, "$1"),
    connected: Boolean(remote), files, staged, unstaged,
    untracked: files.filter(f => f.code === "??").length,
    stagedFiles: stagedRaw.split("\n").filter(Boolean),
    lastCommit: { hash, date, message }, checkedAt: new Date().toISOString(),
  };
}
function safePath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length < 500 &&
    !path.isAbsolute(value) && !value.split(/[\\/]/).includes("..") &&
    !value.startsWith(".git/") && !/(^|\/)\.env($|\.)|\.pem$|\.key$|credentials|secrets/i.test(value);
}

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const diffPath = request.nextUrl.searchParams.get("diff");
    if (diffPath !== null) {
      if (!safePath(diffPath)) return NextResponse.json({ error: "Unsafe file path." }, { status: 400 });
      const current = await status();
      if (!current.files.some(f => f.path === diffPath) && !current.stagedFiles.includes(diffPath))
        return NextResponse.json({ error: "File is not currently changed." }, { status: 404 });
      let diff = "";
      try { diff = await git("diff", "--no-ext-diff", "--unified=3", "--", diffPath); } catch {}
      try { diff += "\n" + await git("diff", "--cached", "--no-ext-diff", "--unified=3", "--", diffPath); } catch {}
      if (!diff.trim()) {
        const full = path.resolve(ROOT, diffPath);
        if (!full.startsWith(ROOT + path.sep)) return NextResponse.json({ error: "Unsafe path." }, { status: 400 });
        const info = await lstat(full);
        if (!info.isFile() || info.isSymbolicLink()) return NextResponse.json({ error: "Not a regular file." }, { status: 400 });
        diff = (await readFile(full, "utf8")).slice(0, 30000);
      }
      return NextResponse.json({ path: diffPath, diff: diff.slice(0, 60000) }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(await status(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Git manager GET:", error);
    return NextResponse.json({ error: "Unable to inspect Git repository." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdmin(request))) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const body = await request.json() as { action?: string; confirmed?: boolean; files?: string[]; message?: string };
    if (body.confirmed !== true) return NextResponse.json({ error: "Explicit confirmation is required for this Git action." }, { status: 400 });

    if (body.action === "stage") {
      if (!Array.isArray(body.files) || !body.files.length || body.files.length > 100)
        return NextResponse.json({ error: "Select one or more files to stage." }, { status: 400 });
      const current = await status();
      const allowed = new Set(current.files.map(f => f.path));
      const selected = [...new Set(body.files)];
      if (selected.some(f => !safePath(f) || !allowed.has(f)))
        return NextResponse.json({ error: "A selected path is unsafe or no longer changed. Refresh and review again." }, { status: 400 });
      await git("add", "--", ...selected);
      return NextResponse.json({ ok: true, message: `Staged ${selected.length} selected file(s).` });
    }

    if (body.action === "commit") {
      const message = body.message?.trim() ?? "";
      if (!message || message.length > 200 || /[\r\n\0]/.test(message))
        return NextResponse.json({ error: "Enter a commit message (maximum 200 characters, one line)." }, { status: 400 });
      const staged = await git("diff", "--cached", "--name-only");
      if (!staged) return NextResponse.json({ error: "No staged changes. Review and selectively stage files first." }, { status: 400 });
      await git("commit", "-m", message);
      return NextResponse.json({ ok: true, message: "Local commit created." });
    }

    if (body.action === "push") {
      const current = await status();
      if (!current.connected || !current.branch) return NextResponse.json({ error: "Origin remote or current branch is missing." }, { status: 400 });
      if (current.files.length) return NextResponse.json({ error: "Working tree is not clean. Review and commit remaining changes before pushing." }, { status: 400 });
      await git("push", "origin", current.branch);
      return NextResponse.json({ ok: true, message: `Pushed branch ${current.branch} to origin.` });
    }
    return NextResponse.json({ error: "Unknown Git action." }, { status: 400 });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Git operation failed.";
    console.error("Git manager action:", detail);
    return NextResponse.json({ error: detail.slice(0, 1200) }, { status: 500 });
  }
}
