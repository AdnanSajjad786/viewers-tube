import { GetObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createB2Client } from "@/lib/b2-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true } });
  if (user?.role !== "ADMIN") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  const { id } = await context.params;
  const attachment = await prisma.aIChatAttachment.findFirst({
    where: { id, userId: user.id },
    include: { storageConnection: true },
  });
  if (!attachment) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });

  const client = createB2Client(attachment.storageConnection);
  try {
    const result = await client.send(new GetObjectCommand({
      Bucket: attachment.storageConnection.bucketName,
      Key: attachment.objectKey,
    }));
    if (!result.Body) return NextResponse.json({ error: "Stored attachment is empty." }, { status: 404 });
    const filename = encodeURIComponent(attachment.fileName);
    const bytes = await result.Body.transformToByteArray();
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": attachment.mimeType,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="attachment"; filename*=UTF-8''${filename}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Unable to retrieve the stored attachment." }, { status: 502 });
  } finally {
    client.destroy();
  }
}
