import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/api-protection";

export const dynamic = "force-dynamic";

type WorkersAI = {
  run(
    model: string,
    input: {
      audio: string;
      task: "transcribe";
    }
  ): Promise<unknown>;
};

async function readLimitedAudio(request: Request, limit: number): Promise<Uint8Array | null> {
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

export async function POST(request: Request) {
  const rateLimit = checkRateLimit(
    request.headers,
    "assistant-transcribe",
    12
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many transcription requests. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfter) }
      }
    );
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("audio/")) {
    return NextResponse.json(
      { error: "An audio recording is required." },
      { status: 415 }
    );
  }

  const maxAudioBytes = 8 * 1024 * 1024;
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
      return NextResponse.json(
        { error: "Invalid audio request." },
        { status: 400 }
      );
    }
    if (parsedLength > maxAudioBytes) {
      return NextResponse.json(
        { error: "The audio recording is too large." },
        { status: 413 }
      );
    }
  }

  try {
    const audioBytes = await readLimitedAudio(request, maxAudioBytes);
    if (audioBytes === null) {
      return NextResponse.json(
        { error: "The audio recording is too large." },
        { status: 413 }
      );
    }

    if (audioBytes.byteLength < 1000) {
      return NextResponse.json(
        { error: "The audio recording is empty or too short." },
        { status: 400 }
      );
    }

    const { env } = await getCloudflareContext({ async: true });
    const ai = (env as unknown as { AI?: WorkersAI }).AI;

    if (!ai) {
      return NextResponse.json(
        { error: "Cloudflare AI is not configured for transcription." },
        { status: 503 }
      );
    }

    const result = await ai.run(
      "@cf/openai/whisper-large-v3-turbo",
      {
        audio: Buffer.from(audioBytes).toString("base64"),
        task: "transcribe"
      }
    );

    const text =
      result && typeof result === "object" &&
      "text" in result && typeof result.text === "string"
        ? result.text.trim()
        : "";

    if (!text) {
      return NextResponse.json(
        { error: "No speech could be transcribed from that recording." },
        { status: 422 }
      );
    }

    return NextResponse.json(
      { text },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Assistant audio transcription failed:", error);
    return NextResponse.json(
      { error: "Audio transcription is temporarily unavailable." },
      { status: 502 }
    );
  }
}
