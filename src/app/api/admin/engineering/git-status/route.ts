import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const execFileAsync = promisify(execFile);

async function git(...args: string[]) {
  const result = await execFileAsync("git", args, {
    cwd: process.cwd(),
    timeout: 10000,
    maxBuffer: 1024 * 1024,
  });
  return result.stdout.trim();
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const administrator = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true },
    });

    if (administrator?.role !== "ADMIN") {
      return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    }

    const [branch, statusOutput, remoteOutput, commitOutput] = await Promise.all([
      git("branch", "--show-current"),
      git("status", "--porcelain=v1"),
      git("remote", "get-url", "origin").catch(() => ""),
      git("log", "-1", "--format=%h|%cI|%s").catch(() => ""),
    ]);

    const files = statusOutput
      ? statusOutput.split("\n").filter(Boolean)
      : [];

    const staged = files.filter(line => line[0] !== " " && line[0] !== "?").length;
    const unstaged = files.filter(line => line[1] !== " " && line[1] !== "?").length;
    const untracked = files.filter(line => line.startsWith("??")).length;

    const [hash = "", date = "", message = ""] = commitOutput.split("|");

    let remote = remoteOutput;
    remote = remote.replace(/(https?:\/\/)[^/@]+@/i, "$1");

    return NextResponse.json({
      branch,
      remote,
      connected: Boolean(remote),
      totalChanges: files.length,
      staged,
      unstaged,
      untracked,
      changedFiles: files.slice(0, 8),
      lastCommit: { hash, date, message },
      checkedAt: new Date().toISOString(),
    }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Engineering Git status failed:", error);
    return NextResponse.json(
      { error: "Unable to read local Git status. Check the server logs." },
      { status: 500 }
    );
  }
}
