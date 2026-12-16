import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAllowedAdminOrigin } from "@/lib/admin-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function administrator(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });
  return user?.role === "ADMIN" ? user : null;
}

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  try {
    const admin = await administrator(request);
    if (!admin) return NextResponse.json({ error: "Administrator access required." }, { status: 403, headers });

    const entries = await prisma.$queryRawUnsafe(
      `SELECT e.*,
        (SELECT COUNT(*)::int FROM "AssistantKnowledgeVersion" v WHERE v."entryId"=e.id) AS "versionCount"
       FROM "AssistantKnowledgeEntry" e ORDER BY e."updatedAt" DESC LIMIT 200`
    );
    const versions = await prisma.$queryRawUnsafe(
      `SELECT v.* FROM "AssistantKnowledgeVersion" v
       ORDER BY v."createdAt" DESC LIMIT 300`
    );
    return NextResponse.json({ entries, versions }, { headers });
  } catch (error) {
    console.error("AI knowledge GET failed:", error);
    return NextResponse.json({ error: "Knowledge storage is not ready. Apply the supplied database migration first." }, { status: 503, headers });
  }
}

async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function POST(request: NextRequest) {
  try {
    if (!isAllowedAdminOrigin(request)) {
      return NextResponse.json({ error: "Same-origin request required." }, { status: 403, headers });
    }
    const admin = await administrator(request);
    if (!admin) return NextResponse.json({ error: "Administrator access required." }, { status: 403, headers });

    const declaredLength = request.headers.get("content-length");
    if (declaredLength !== null) {
      const parsedLength = Number(declaredLength);
      if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
        return NextResponse.json({ error: "Invalid request." }, { status: 400, headers });
      }
      if (parsedLength > 100_000) {
        return NextResponse.json({ error: "Request too large." }, { status: 413, headers });
      }
    }

    const rawBody = await readLimitedBody(request, 100_000);
    if (rawBody === null) {
      return NextResponse.json({ error: "Request too large." }, { status: 413, headers });
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(new TextDecoder().decode(rawBody));
    } catch {
      return NextResponse.json({ error: "Invalid JSON request." }, { status: 400, headers });
    }

    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400, headers });
    }

    const body = parsedBody as {
      action?: string; id?: string; title?: string; content?: string;
      visibility?: string; versionId?: string;
    };

    if (
      (body.action !== undefined && typeof body.action !== "string") ||
      (body.id !== undefined && typeof body.id !== "string") ||
      (body.title !== undefined && typeof body.title !== "string") ||
      (body.content !== undefined && typeof body.content !== "string") ||
      (body.visibility !== undefined && typeof body.visibility !== "string") ||
      (body.versionId !== undefined && typeof body.versionId !== "string")
    ) {
      return NextResponse.json({ error: "Invalid request fields." }, { status: 400, headers });
    }

    const action = body.action;
    const id = body.id?.trim();

    if (action === "create" || action === "save") {
      const title = body.title?.trim();
      const content = body.content?.trim();
      const visibility = body.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC";
      if (!title || title.length > 160 || !content || content.length > 20_000) {
        return NextResponse.json({ error: "Provide a title (max 160 characters) and content (max 20,000 characters)." }, { status: 400, headers });
      }

      if (action === "create") {
        const newId = crypto.randomUUID();
        await prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(
            `INSERT INTO "AssistantKnowledgeEntry"
             ("id","title","content","visibility","status","version","createdBy","updatedBy")
             VALUES ($1,$2,$3,$4,'DRAFT',1,$5,$5)`,
            newId, title, content, visibility, admin.id
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO "AssistantKnowledgeVersion"
             ("id","entryId","title","content","visibility","status","version","createdBy")
             VALUES ($1,$2,$3,$4,$5,'DRAFT',1,$6)`,
            crypto.randomUUID(), newId, title, content, visibility, admin.id
          );
        });
        return NextResponse.json({ success: true, id: newId }, { headers });
      }

      if (!id) return NextResponse.json({ error: "Entry ID required." }, { status: 400, headers });
      const nextVersion = await prisma.$transaction(async (tx) => {
        const current = await tx.$queryRawUnsafe(
          `SELECT "version" FROM "AssistantKnowledgeEntry" WHERE "id"=$1 FOR UPDATE`, id
        ) as Array<{ version: number }>;
        if (!current.length) return null;

        const version = Number(current[0].version) + 1;
        const updated = await tx.$executeRawUnsafe(
          `UPDATE "AssistantKnowledgeEntry"
           SET "title"=$2,"content"=$3,"visibility"=$4,"status"='DRAFT',
               "approvedAt"=NULL,"version"=$5,"updatedBy"=$6,"updatedAt"=CURRENT_TIMESTAMP
           WHERE "id"=$1`,
          id, title, content, visibility, version, admin.id
        );
        if (!updated) throw new Error("Knowledge entry update failed.");

        await tx.$executeRawUnsafe(
          `INSERT INTO "AssistantKnowledgeVersion"
           ("id","entryId","title","content","visibility","status","version","createdBy")
           VALUES ($1,$2,$3,$4,$5,'DRAFT',$6,$7)`,
          crypto.randomUUID(), id, title, content, visibility, version, admin.id
        );
        return version;
      });
      if (nextVersion === null) {
        return NextResponse.json({ error: "Entry not found." }, { status: 404, headers });
      }
      return NextResponse.json({ success: true, version: nextVersion, status: "DRAFT" }, { headers });
    }

    if (action === "approve" || action === "archive") {
      if (!id) return NextResponse.json({ error: "Entry ID required." }, { status: 400, headers });
      const status = action === "approve" ? "APPROVED" : "ARCHIVED";
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.$executeRawUnsafe(
          `UPDATE "AssistantKnowledgeEntry"
           SET "status"=$2,"approvedAt"=CASE WHEN $2='APPROVED' THEN CURRENT_TIMESTAMP ELSE NULL END,
               "updatedBy"=$3,"updatedAt"=CURRENT_TIMESTAMP
           WHERE "id"=$1`,
          id, status, admin.id
        );
        if (!result) return false;

        const versionResult = await tx.$executeRawUnsafe(
          `UPDATE "AssistantKnowledgeVersion"
           SET "status"=$2
           WHERE "entryId"=$1
             AND "version"=(SELECT "version" FROM "AssistantKnowledgeEntry" WHERE "id"=$1)`,
          id, status
        );
        if (!versionResult) throw new Error("Current knowledge version not found.");
        return true;
      });
      if (!updated) return NextResponse.json({ error: "Entry not found." }, { status: 404, headers });
      return NextResponse.json({ success: true, status }, { headers });
    }

    if (action === "rollback") {
      if (!id || !body.versionId) return NextResponse.json({ error: "Entry and version IDs are required." }, { status: 400, headers });
      const rollback = await prisma.$transaction(async (tx) => {
        const current = await tx.$queryRawUnsafe(
          `SELECT "version" FROM "AssistantKnowledgeEntry" WHERE "id"=$1 FOR UPDATE`, id
        ) as Array<{ version: number }>;
        if (!current.length) return { kind: "entry-missing" as const };

        const rows = await tx.$queryRawUnsafe(
          `SELECT "title","content","visibility" FROM "AssistantKnowledgeVersion"
           WHERE "id"=$1 AND "entryId"=$2`,
          body.versionId, id
        ) as Array<{ title: string; content: string; visibility: string }>;
        if (!rows.length) return { kind: "version-missing" as const };

        const version = Number(current[0].version) + 1;
        const old = rows[0];
        const updated = await tx.$executeRawUnsafe(
          `UPDATE "AssistantKnowledgeEntry" SET "title"=$2,"content"=$3,"visibility"=$4,
           "status"='DRAFT',"approvedAt"=NULL,"version"=$5,"updatedBy"=$6,
           "updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$1`,
          id, old.title, old.content, old.visibility, version, admin.id
        );
        if (!updated) throw new Error("Knowledge entry update failed.");

        await tx.$executeRawUnsafe(
          `INSERT INTO "AssistantKnowledgeVersion"
           ("id","entryId","title","content","visibility","status","version","createdBy")
           VALUES ($1,$2,$3,$4,$5,'DRAFT',$6,$7)`,
          crypto.randomUUID(), id, old.title, old.content, old.visibility, version, admin.id
        );
        return { kind: "success" as const, version };
      });

      if (rollback.kind === "entry-missing") {
        return NextResponse.json({ error: "Entry not found." }, { status: 404, headers });
      }
      if (rollback.kind === "version-missing") {
        return NextResponse.json({ error: "Version not found." }, { status: 404, headers });
      }
      return NextResponse.json({
        success: true, status: "DRAFT", version: rollback.version, approvalRequired: true
      }, { headers });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400, headers });
  } catch (error) {
    console.error("AI knowledge action failed:", error);
    return NextResponse.json({ error: "Knowledge operation failed. Check migration status and server logs." }, { status: 500, headers });
  }
}
