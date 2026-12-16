import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/api-protection";

export const dynamic = "force-dynamic";

const MODEL = "@cf/google/gemma-4-26b-a4b-it";

import { ASSISTANT_ROLE, PLATFORM_KNOWLEDGE } from "../../../../lib/adnan-ai/platform-knowledge";
import { FOUNDER_KNOWLEDGE } from "../../../../lib/adnan-ai/founder-knowledge";
import { PRIVACY_POLICY } from "../../../../lib/adnan-ai/privacy-policy";
import { prisma } from "@/lib/prisma";

const VIEWERS_TUBE_CONTEXT = [
  ASSISTANT_ROLE,
  FOUNDER_KNOWLEDGE,
  PLATFORM_KNOWLEDGE,
  PRIVACY_POLICY,
].join("\n\n");


type ChatMessage = {
  role: "user" | "assistant";
  text: string;
};

type WorkersAI = {
  run(
    model: string,
    input: {
      messages: Array<{
        role: "system" | "user" | "assistant";
        content: string;
      }>;
      max_tokens: number;
    }
  ): Promise<{ response?: string }>;
};


// Public-assistant privacy boundary. Private owner data is never loaded here.
const PRIVATE_INFORMATION_REQUEST =
  /\b(home address|residential address|street address|exact address|coordinates|gps coordinates|private email|personal email address|private phone|personal phone number|password|api key|secret key|access token|private ip address|private network address|private dashboard|where does adnan live|where is adnan's home|(?:family members?|relatives?|children|child|sons?|daughters?|parents?|siblings?)['’]?\s*(?:members?\s*)?(?:names?|ages?|dates? of birth|birthdates?|schools?|workplaces?|addresses?|locations?|phone numbers?|email addresses?|identifying details?|personal information|identity|photos?)|(?:who are|names? of|identify|identity of|personal details about)\s+(?:adnan's\s+)?(?:family members?|relatives?|children|child|sons?|daughters?|parents?|siblings?)|relationship status|dating preferences|partner preferences|romantic relationships|marital status|is adnan married|is adnan divorced)\b/i;

const PRIVATE_INFORMATION_RESPONSE =
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b[-+]?(?:[0-8]?\d|90)(?:\.\d{3,})\s*[,;]\s*[-+]?(?:1[0-7]\d|[0-9]?\d|180)(?:\.\d{3,})\b|\b\d{1,6}\s+[A-Za-z0-9.'-]+\s+(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd)\b|(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-])\d{3,4}[\s.-]?\d{3,4}|\b(divorced|marital status|relationship status|dating preferences|partner preferences|romantic relationship)\b/i;

const PRIVATE_INFORMATION_REFUSAL =
  "I can share Adnan Sajjad's approved public professional information and public contact links. I cannot disclose residential addresses or precise coordinates, private email addresses or phone numbers, identifying or personal information about family members and children, personal relationship details, or security credentials.";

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

export async function POST(request: Request) {
  const rate = checkRateLimit(request.headers, "assistant-chat", 20);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many assistant requests. Please try again shortly." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfter),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  try {
    const declaredLength = request.headers.get("content-length");
    if (declaredLength !== null) {
      const parsedLength = Number(declaredLength);
      if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
        return NextResponse.json({ error: "Invalid chat request." }, { status: 400 });
      }
      if (parsedLength > 64_000) {
        return NextResponse.json(
          { error: "Your message is too large. Please shorten it." },
          { status: 413 }
        );
      }
    }

    const rawBody = await readLimitedBody(request, 64_000);
    if (rawBody === null) {
      return NextResponse.json(
        { error: "Your message is too large. Please shorten it." },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder().decode(rawBody));
    } catch {
      return NextResponse.json(
        { error: "Invalid chat request." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid chat request." },
        { status: 400 }
      );
    }

    const rawMessages = (body as { messages?: unknown }).messages;
    const messages = Array.isArray(rawMessages) ? rawMessages : [];

    const safeMessages = messages
      .filter(
        (item): item is ChatMessage =>
          !!item &&
          (item.role === "user" || item.role === "assistant") &&
          typeof item.text === "string" &&
          item.text.trim().length > 0
      )
      .slice(-16)
      .map((item) => ({
        role: item.role,
        content: item.text.slice(0, 3000),
      }));

    if (!safeMessages.some((item) => item.role === "user")) {
      return NextResponse.json(
        { error: "Please enter a message." },
        { status: 400 }
      );
    }

    // Refuse direct requests for private owner information before invoking AI.
    const latestRawUserMessage = [...safeMessages]
      .reverse()
      .find((item) => item.role === "user")?.content || "";

    if (PRIVATE_INFORMATION_REQUEST.test(latestRawUserMessage)) {
      return NextResponse.json(
        { answer: PRIVATE_INFORMATION_REFUSAL },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Deterministic, server-allowlisted navigation. Follow-up phrases such
    // Navigation is evaluated against the latest user request only.
    // Navigation must be based only on the latest user message.
    // Earlier requests must never hijack a new question or destination.
    const latestUserMessage = [...safeMessages]
      .reverse()
      .find((item) => item.role === "user")?.content.toLowerCase() || "";


    if (/\b(live status|stream status|is (the )?stream live|is (viewers tube )?live)\b/.test(latestUserMessage)) {
      return NextResponse.json({
        answer: "I can take you to Live Studio, but the current broadcast-status feed is not connected to this assistant. I won't guess whether a stream is live. Ask me to open the Live page to visit the verified Live Studio destination."
      }, { headers: { "Cache-Control": "no-store" } });
    }

    // Deterministic public founder answers prevent empty/model-dependent replies.
    if (/\b(who is|tell me about|introduce)\b.*\badnan sajjad\b|\bwho founded\s+(viewers tube|viewers-tube)\b/.test(latestUserMessage)) {
      return NextResponse.json({
        answer: "Adnan Sajjad is the founder of Viewers Tube. His approved public profile covers his professional background, education, work experience, company information and services.\n\nOfficial profile: https://sites.google.com/view/adnan-sajjad\nPortfolio: https://adnansajjad786.github.io/portfolio-website/\nLinkedIn: https://www.linkedin.com/in/adnan-sajjad-b48567262\nContact: https://sites.google.com/view/adnan-sajjad/contact-adnan-sajjad"
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const routeIntents: Array<{ path: string; pattern: RegExp; label: string }> = [
      // Specific Studio destinations must precede the general Studio route.
      { path: "/studio/live/agents", pattern: /\b(live agents|streaming agents)\b/, label: "Live Agents" },
      { path: "/studio/analytics", pattern: /\b(studio analytics|creator analytics|analytics)\b/, label: "Studio Analytics" },
      { path: "/studio/comments", pattern: /\b(studio comments|creator comments|comments in studio)\b/, label: "Studio Comments" },
      { path: "/studio/collaborations", pattern: /\b(collaborations|creator collaborations)\b/, label: "Collaborations" },
      { path: "/studio/promotions", pattern: /\b(promotions|creator promotions)\b/, label: "Promotions" },
      { path: "/studio/playlists", pattern: /\b(studio playlists|creator playlists)\b/, label: "Studio Playlists" },
      { path: "/studio/podcasts", pattern: /\b(podcasts|studio podcasts)\b/, label: "Podcasts" },
      { path: "/studio/settings", pattern: /\b(studio settings|creator studio settings)\b/, label: "Studio Settings" },
      { path: "/studio/shorts", pattern: /\b(studio shorts|creator shorts|shorts)\b/, label: "Shorts" },
      { path: "/studio/live", pattern: /\b(studio live|live streaming|go live|live studio|live page|open live)\b/, label: "Live Studio" },
      { path: "/studio/posts", pattern: /\b(studio posts|creator posts)\b/, label: "Studio Posts" },
      { path: "/studio/ideas", pattern: /\b(studio ideas|creator ideas)\b/, label: "Studio Ideas" },
      { path: "/studio/videos", pattern: /\b(studio videos|my videos|my content|uploaded videos|manage videos)\b/, label: "Studio Videos" },
      { path: "/studio#studio-upload", pattern: /\b(upload videos|upload a video|video upload|upload page)\b/, label: "Video Upload" },

      // Account recovery and other specific pages precede generic account routes.
      { path: "/account/termination-appeal", pattern: /\b(termination appeal|account termination appeal|appeal termination)\b/, label: "Account Termination Appeal" },
      { path: "/creator/creator-identity-recovery", pattern: /\b(creator identity recovery|recover creator identity)\b/, label: "Creator Identity Recovery" },
      { path: "/admin/admin-identity-recovery", pattern: /\b(admin identity recovery|administrator identity recovery)\b/, label: "Admin Identity Recovery" },
      { path: "/admin/ai-knowledge", pattern: /\b(ai knowledge manager|knowledge manager|manage assistant knowledge)\b/, label: "AI Knowledge Manager" },
      { path: "/admin/creators/terminations", pattern: /\b(creator terminations|terminated creators|creator termination management)\b/, label: "Creator Terminations" },
      { path: "/admin/creators", pattern: /\b(creator management|manage creators|admin creators)\b/, label: "Creator Management" },
      { path: "/admin/engineering", pattern: /\b(admin engineering|engineering dashboard|engineering centre)\b/, label: "Engineering" },
      { path: "/ai-command-centre", pattern: /\b(ai command centre|ai command center|command centre|command center)\b/, label: "AI Command Centre" },
      { path: "/admin", pattern: /\b(admin dashboard|administrator dashboard)\b/, label: "Admin Dashboard" },
      { path: "/repair-centre", pattern: /\b(repair centre|repair center|repair page)\b/, label: "Repair Centre" },

      // Viewer library and account pages.
      { path: "/bookmarks?collection=Watch%20later", pattern: /\b(watch later)\b/, label: "Watch Later" },
      { path: "/bookmarks?collection=Favorites", pattern: /\b(liked videos|favorites|favourites)\b/, label: "Liked Videos" },
      { path: "/bookmarks", pattern: /\b(bookmarks|saved videos|collections)\b/, label: "Bookmarks" },
      { path: "/notifications", pattern: /\b(notifications|alerts)\b/, label: "Notifications" },
      { path: "/history", pattern: /\b(watch history|viewing history|history)\b/, label: "Watch History" },
      { path: "/account", pattern: /\b(my profile|profile settings|my account|account settings|account page|account)\b/, label: "Account" },

      // Viewers Tube's native Original Library is a homepage section.
      { path: "/#native-library", pattern: /\b(original library|native library|viewers tube original library|youtube original library)\b/, label: "Viewers Tube Original Library" },

      // Public pages and discovery sections.
      { path: "/creator-guidelines", pattern: /\b(creator guidelines|creator rules|guidelines)\b/, label: "Creator Guidelines" },
      { path: "/#discover", pattern: /\b(explore|discover|categories|video categories)\b/, label: "Explore" },
      { path: "/#trending", pattern: /\b(trending|trending videos)\b/, label: "Trending" },
      { path: "/watch", pattern: /\b(watch page|video player|viewers tube player|watch player)\b/, label: "Watch Player" },
      { path: "/about", pattern: /\b(about page|about viewers tube)\b/, label: "About" },
      { path: "/contact", pattern: /\b(contact page|contact us|help and support|support page)\b/, label: "Contact and Support" },
      { path: "/privacy", pattern: /\b(privacy policy|privacy page)\b/, label: "Privacy Policy" },
      { path: "/terms", pattern: /\b(terms of service|terms and conditions|terms page)\b/, label: "Terms of Service" },
      { path: "/login", pattern: /\b(login page|log in|login|sign in)\b/, label: "Login" },
      { path: "/signup", pattern: /\b(signup page|sign up|signup|register)\b/, label: "Signup" },
      { path: "/studio", pattern: /\b(creator studio|studio dashboard|studio page|studio)\b/, label: "Studio Dashboard" },
      { path: "/", pattern: /\b(home page|homepage|home)\b/, label: "Home" }
    ];

    const standaloneNavigation =
      /^(?:home(?: page)?|homepage|studio(?: page)?|creator studio)$/i.test(latestUserMessage.trim());

    const navigationRequested =
      /\b(open|go to|take me|connect me|navigate|show me|bring me)\b/.test(latestUserMessage) ||
      /\b(please connect|connect|do it|take me there)\b/.test(latestUserMessage) ||
      standaloneNavigation;

    if (navigationRequested) {
      const destination = routeIntents.find((item) => item.pattern.test(latestUserMessage));
      if (destination) {
        return NextResponse.json(
          {
            answer: `Opening ${destination.label} for you now.`,
            actions: [{ type: "navigate", path: destination.path }]
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    }


    const nativeMessage = latestUserMessage.trim();
    let nativeAction: { command: string; query?: string } | null = null;

    // Preserve both actions and their spoken order in combined instructions.
    if (
      /\b(?:stop|pause)\b/i.test(nativeMessage) &&
      /\b(?:next|play next)\s+(?:native\s+)?video\b|\bnext video\b/i.test(nativeMessage)
    ) {
      return NextResponse.json({
        answer: "Stopping current playback and selecting the next native video.",
        actions: [
          { type: "player-control", command: "pause" },
          { type: "native-library-control", command: "next" }
        ]
      }, { headers: { "Cache-Control": "no-store" } });
    }


    if (/\b(?:play|watch|open|select|find)?\s*(?:the\s+)?(?:native|natic|original)\s+(?:music|songs?|audio)\b/i.test(nativeMessage) || /\b(?:play|watch|open|select|find)\s+(?:the\s+)?(?:music|songs?)\s+(?:from|in)\s+(?:the\s+)?(?:native|original)\b/i.test(nativeMessage)) {
      nativeAction = { command: "list", query: "music" };
    } else if (/\b(list|show|display|what are)\b.*\b(native videos|original library videos|videos in (the )?(viewers tube )?(original|native) library)\b/.test(nativeMessage)) {
      nativeAction = { command: "list" };
    } else if (/\b(play|open|select)\s+(any|a|the)?\s*(native|original) video\b/.test(nativeMessage)) {
      nativeAction = { command: "first" };
    } else if (/\b(next|play next)\s+(native\s+)?video\b|\bnext video\b/.test(nativeMessage)) {
      nativeAction = { command: "next" };
    } else if (/\b(previous|prev|last)\s+(native\s+)?video\b|\b(previous|prev) video\b/.test(nativeMessage)) {
      nativeAction = { command: "previous" };
    } else {
      const patterns = [
        /\b(?:play|select|open)\s+(?:the\s+)?native\s+video\s+(.+)$/i,
        /\b(?:play|select)\s+(.+?)\s+(?:native|original)\s+video\b/i,
        /\b(?:play|select)\s+(.+?)\s+from\s+(?:the\s+)?(?:viewers tube )?(?:original|native) library\b/i
      ];
      for (const pattern of patterns) {
        const match = nativeMessage.match(pattern);
        if (match?.[1]?.trim()) {
          nativeAction = { command: "select", query: match[1].trim() };
          break;
        }
      }
    }

    if (nativeAction) {
      return NextResponse.json({
        answer: nativeAction.command === "list"
          ? (nativeAction.query === "music"
              ? "Finding available music in the Viewers Tube Original Library."
              : "Checking the current Viewers Tube Original Library.")
          : nativeAction.command === "next"
            ? "Selecting the next native video."
            : nativeAction.command === "previous"
              ? "Selecting the previous native video."
              : nativeAction.command === "first"
                ? "Finding a video in the current native library."
                : "Searching the current native library for that title.",
        actions: [{
          type: "native-library-control",
          command: nativeAction.command,
          ...(nativeAction.query ? { query: nativeAction.query } : {})
        }]
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const resultSelection = nativeMessage.match(/\b(?:play|open|select|watch)\s+(?:search\s+)?result\s+(\d+)\b/);
    if (resultSelection) {
      return NextResponse.json({
        answer: `Opening search result ${resultSelection[1]}.`,
        actions: [{ type: "external-video-select", index: Number(resultSelection[1]) }]
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const requestedProvider = /\b(youtube|vimeo|dailymotion)\b/.exec(nativeMessage)?.[1];
    const looksLikeVideoSearch =
      /\b(search|find|look up|search for)\b/.test(nativeMessage) ||
      /\bvideos?\s*$/.test(nativeMessage) ||
      /\b(play|watch)\b.*\b(music|song|songs|video|videos)\b/.test(nativeMessage);
    if (looksLikeVideoSearch && !/\b(native|original library)\b/.test(nativeMessage)) {
      const searchQuery = nativeMessage
        .replace(/\b(search|find|look up|search for|show me|play|watch|any|some)\b/g, " ")
        .replace(/\bsongs?\b/g, " ")
        .replace(/\b(on|for|from)\s+(youtube|vimeo|dailymotion)\b/g, " ")
        .replace(/\b(youtube|vimeo|dailymotion)\b/g, " ")
        .replace(/\bvideos?\b/g, " ")
        .replace(/\bplease\b/g, " ")
        .replace(/[“”"']/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^(?:for|about)\s+/, "")
        .trim();
      const resolvedSearchQuery = searchQuery || (nativeMessage.includes("music") ? "music videos" : "latest videos");
      if (resolvedSearchQuery.length >= 2) {
        const provider = requestedProvider
          ? requestedProvider === "youtube" ? "YouTube"
            : requestedProvider === "vimeo" ? "Vimeo" : "Dailymotion"
          : "All platforms";
        return NextResponse.json({
          answer: `Searching ${provider === "All platforms" ? "YouTube, Vimeo and Dailymotion" : provider} for "${resolvedSearchQuery}".`,
          actions: [{ type: "external-video-search", query: resolvedSearchQuery, provider }]
        }, { headers: { "Cache-Control": "no-store" } });
      }
    }

    const assistantPlayerCommands: Array<{ command: string; pattern: RegExp }> = [
      { command: "pause", pattern: /\b(pause|stop the video|stop playback)\b/i },
      { command: "play", pattern: /\b(play|resume|continue playback)\b/i },
      { command: "seek-forward", pattern: /\b(seek forward|skip forward|forward 10 seconds)\b/i },
      { command: "seek-back", pattern: /\b(seek back|rewind|skip back|back 10 seconds)\b/i },
      { command: "volume-up", pattern: /\b(volume up|increase volume|louder)\b/i },
      { command: "volume-down", pattern: /\b(volume down|decrease volume|quieter)\b/i },
      { command: "mute", pattern: /\b(mute|silence the video)\b/i },
      { command: "unmute", pattern: /\b(unmute|turn sound on)\b/i },
      { command: "fullscreen", pattern: /\b(fullscreen|full screen)\b/i },
      { command: "speed-up", pattern: /\b(speed up|faster playback)\b/i },
      { command: "speed-down", pattern: /\b(slow down|slower playback)\b/i },
    ];
    const assistantPlayerCommand = assistantPlayerCommands.find(item =>
      item.pattern.test(latestUserMessage)
    );
    if (assistantPlayerCommand) {
      return NextResponse.json({
        answer: "Sending that command to the Viewers Tube player, if a native video is open.",
        actions: [{ type: "player-control", command: assistantPlayerCommand.command }]
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const { env } = await getCloudflareContext({ async: true });

    const ai = (env as unknown as { AI?: WorkersAI }).AI;
    if (!ai) {
      console.error("Workers AI binding is missing.");
      return NextResponse.json(
        { error: "Cloudflare AI is not configured for this environment." },
        { status: 503 }
      );
    }

    // Database-backed additions are public only after explicit administrator approval.
    // PRIVATE and DRAFT entries are never included in the public assistant prompt.
    let approvedKnowledge = "";
    try {
      const rows = await prisma.$queryRawUnsafe(
        `SELECT "title","content" FROM "AssistantKnowledgeEntry"
         WHERE "status"='APPROVED' AND "visibility"='PUBLIC'
         ORDER BY "updatedAt" DESC LIMIT 30`
      ) as Array<{ title: string; content: string }>;
      approvedKnowledge = rows
        .filter(row => typeof row.title === "string" && typeof row.content === "string")
        .map(row => `## ${row.title.slice(0, 160)}\n${row.content.slice(0, 4000)}`)
        .join("\n\n")
        .slice(0, 24000);
    } catch (error) {
      // Keep the established static knowledge available while migration is pending.
      console.warn("Approved dynamic knowledge is unavailable; using permanent static knowledge.", error);
    }

    let result: unknown;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        result = await ai.run(MODEL, {
          messages: [
            { role: "system", content: approvedKnowledge
              ? `${VIEWERS_TUBE_CONTEXT}\n\nAPPROVED PUBLIC KNOWLEDGE UPDATES:\n${approvedKnowledge}`
              : VIEWERS_TUBE_CONTEXT },
            ...safeMessages,
          ],
          max_tokens: 500,
        });
        break;
      } catch (error) {
        const details = error as { status?: number; statusCode?: number; message?: string };
        const status = details?.status ?? details?.statusCode;
        const message = String(details?.message ?? error).toLowerCase();
        const retryable =
          status === 408 || status === 429 ||
          (typeof status === "number" && status >= 500 && status <= 599) ||
          /timeout|temporar|overload|rate.?limit|fetch failed|network|connection reset|econn|service unavailable|internal server/.test(message);

        if (!retryable || attempt === maxAttempts) {
          throw error;
        }

        const delayMs = 750 * attempt;
        console.warn(`Workers AI temporary failure; retry ${attempt + 1}/${maxAttempts} in ${delayMs}ms.`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }

    const extractText = (value: unknown, depth = 0): string => {
      if (depth > 5 || value == null) return "";
      if (typeof value === "string") return value.trim();
      if (Array.isArray(value)) {
        for (const item of value) {
          const text = extractText(item, depth + 1);
          if (text) return text;
        }
        return "";
      }
      if (typeof value !== "object") return "";

      const record = value as Record<string, unknown>;
      for (const key of [
        "response",
        "output_text",
        "generated_text",
        "text",
        "content",
      ]) {
        const text = extractText(record[key], depth + 1);
        if (text) return text;
      }

      const choices = extractText(record.choices, depth + 1);
      if (choices) return choices;

      const message = extractText(record.message, depth + 1);
      if (message) return message;

      return extractText(record.result, depth + 1);
    };

    const answer = extractText(result);

    // Fail closed if generated text contains likely private contact,
    // residential-address, or precise-coordinate data.
    if (PRIVATE_INFORMATION_RESPONSE.test(answer)) {
      console.warn("Assistant response blocked by private-information safeguard.");
      return NextResponse.json(
        { answer: PRIVATE_INFORMATION_REFUSAL },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!answer) {
      const shape =
        result && typeof result === "object"
          ? Object.keys(result as Record<string, unknown>)
          : [typeof result];
      console.error("Workers AI returned no text. Result fields:", shape);
    }

    if (!answer) {
      return NextResponse.json(
        { error: "The AI returned an empty response. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { answer },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Cloudflare Workers AI assistant error:", error);
    return NextResponse.json(
      {
        error:
          "Cloudflare AI is temporarily unavailable. Please try again shortly.",
      },
      { status: 503 }
    );
  }
}
