import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

async function authorizedVideo(id: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return { response: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  }

  if (!(await isEligibleStudioUserById(session.user.id))) {
    return { response: NextResponse.json({ error: "Creator account is not eligible." }, { status: 403 }) };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });

  if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
    return { response: NextResponse.json({ error: "Admin or Creator access required." }, { status: 403 }) };
  }

  const video = await prisma.video.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      channel: { select: { owner: { select: { id: true } } } },
    },
  });

  if (!video) {
    return { response: NextResponse.json({ error: "Video not found." }, { status: 404 }) };
  }

  if (user.role !== "ADMIN" && video.channel.owner.id !== user.id) {
    return { response: NextResponse.json({ error: "You can manage only your own videos." }, { status: 403 }) };
  }

  return { video };
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorizedVideo(id);
    if ("response" in access) return access.response;

    const [subtitles, chapters] = await Promise.all([
      prisma.videoSubtitle.findMany({
        where: { videoId: id },
        orderBy: [{ isDefault: "desc" }, { languageName: "asc" }],
        select: {
          languageCode: true,
          languageName: true,
          label: true,
          format: true,
          content: true,
          isDefault: true,
        },
      }),
      prisma.videoChapter.findMany({
        where: { videoId: id },
        orderBy: [{ position: "asc" }],
        select: { title: true, startMs: true, position: true },
      }),
    ]);

    return NextResponse.json({ subtitles, chapters }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Studio captions lookup failed:", error);
    return NextResponse.json({ error: "Could not load captions and chapters." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorizedVideo(id);
    if ("response" in access) return access.response;

    const body = await request.json();
    if (!body || !Array.isArray(body.subtitles) || !Array.isArray(body.chapters)) {
      return NextResponse.json({ error: "Subtitle and chapter lists are required." }, { status: 400 });
    }

    if (body.subtitles.length > 10 || body.chapters.length > 100) {
      return NextResponse.json({ error: "Maximum 10 subtitle tracks and 100 chapters are allowed." }, { status: 400 });
    }

    const subtitles: {
      videoId: string;
      languageCode: string;
      languageName: string;
      label: string;
      format: string;
      content: string;
      isDefault: boolean;
    }[] = [];

    for (const raw of body.subtitles) {
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: "Invalid subtitle track." }, { status: 400 });
      }

      const item = raw as Record<string, unknown>;
      const languageCode = typeof item.languageCode === "string" ? item.languageCode.trim() : "";
      const languageName = typeof item.languageName === "string" ? item.languageName.trim() : "";
      const label = typeof item.label === "string" ? item.label.trim() : "";
      const format = typeof item.format === "string" ? item.format.toUpperCase() : "";
      const content = typeof item.content === "string" ? item.content : "";

      if (
        !/^[a-zA-Z0-9-]{2,20}$/.test(languageCode) ||
        !languageName || languageName.length > 60 ||
        !label || label.length > 80 ||
        !["SRT", "VTT"].includes(format) ||
        !content.trim() || content.length > 1024 * 1024 ||
        !/(-->|WEBVTT)/i.test(content)
      ) {
        return NextResponse.json({ error: "A subtitle track has invalid details or content." }, { status: 400 });
      }

      subtitles.push({
        videoId: id,
        languageCode,
        languageName,
        label,
        format,
        content,
        isDefault: item.isDefault === true,
      });
    }

    if (subtitles.filter(item => item.isDefault).length > 1) {
      return NextResponse.json({ error: "Only one subtitle track can be the default." }, { status: 400 });
    }

    const chapters: {
      videoId: string;
      title: string;
      startMs: number;
      position: number;
    }[] = [];

    for (let index = 0; index < body.chapters.length; index++) {
      const raw = body.chapters[index];
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: "Invalid chapter." }, { status: 400 });
      }

      const item = raw as Record<string, unknown>;
      const title = typeof item.title === "string" ? item.title.trim() : "";
      const startMs = item.startMs;

      if (
        !title || title.length > 120 ||
        typeof startMs !== "number" ||
        !Number.isSafeInteger(startMs) ||
        startMs < 0 || startMs > 86400000
      ) {
        return NextResponse.json({ error: "A chapter has an invalid title or timestamp." }, { status: 400 });
      }

      chapters.push({ videoId: id, title, startMs, position: index });
    }

    for (let index = 1; index < chapters.length; index++) {
      if (chapters[index].startMs <= chapters[index - 1].startMs) {
        return NextResponse.json({ error: "Chapter timestamps must be in increasing order." }, { status: 400 });
      }
    }

    await prisma.$transaction(async tx => {
      await tx.videoSubtitle.deleteMany({ where: { videoId: id } });
      await tx.videoChapter.deleteMany({ where: { videoId: id } });

      if (subtitles.length) {
        await tx.videoSubtitle.createMany({ data: subtitles });
      }
      if (chapters.length) {
        await tx.videoChapter.createMany({ data: chapters });
      }
    });

    return NextResponse.json({
      success: true,
      subtitleCount: subtitles.length,
      chapterCount: chapters.length,
    });
  } catch (error) {
    console.error("Studio captions update failed:", error);
    return NextResponse.json({ error: "Could not save captions and chapters." }, { status: 500 });
  }
}
