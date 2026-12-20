import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { prisma } from "@/lib/prisma";
import { createB2Client } from "@/lib/b2-client";
import { decryptSocialToken } from "@/lib/social-connection-crypto";
import { isSocialPlatform } from "@/lib/social-platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BATCH = 3;
const PROVIDER_TIMEOUT_MS = 15000;

function authorized(request: Request): boolean {
  const secret = process.env.SOCIAL_PUBLISH_WORKER_SECRET?.trim();
  const supplied = request.headers.get("authorization")
    ?.replace(/^Bearer\s+/i, "").trim();

  if (!secret || secret.length < 32 || !supplied) return false;

  const expected = Buffer.from(secret);
  const actual = Buffer.from(supplied);

  return expected.length === actual.length &&
    timingSafeEqual(expected, actual);
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return message
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/access_token[=:]\S+/gi, "access_token=[REDACTED]")
    .slice(0, 500);
}

async function verifyDestination(
  provider: string,
  destinationId: string,
  destinationType: string,
  token: string,
): Promise<boolean> {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };

  const urlByProvider: Record<string, string> = {
    facebook: `https://graph.facebook.com/v24.0/${encodeURIComponent(destinationId)}?fields=id`,
    instagram: `https://graph.facebook.com/v24.0/${encodeURIComponent(destinationId)}?fields=id`,
    tiktok: "https://open.tiktokapis.com/v2/user/info/?fields=open_id",
    youtube: "https://www.googleapis.com/youtube/v3/channels?part=id&mine=true",
    x: "https://api.x.com/2/users/me",
    pinterest: destinationType === "pinterest_board"
      ? `https://api.pinterest.com/v5/boards/${encodeURIComponent(destinationId)}`
      : "https://api.pinterest.com/v5/user_account",
    linkedin: "https://api.linkedin.com/v2/userinfo",
  };

  const url = urlByProvider[provider];
  if (!url) return false;

  const response = await fetch(url, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });

  if (!response.ok) return false;

  const result = await response.json().catch(() => ({})) as Record<string, unknown>;

  switch (provider) {
    case "facebook":
    case "instagram":
      return result.id === destinationId;
    case "tiktok": {
      const data = result.data as Record<string, unknown> | undefined;
      const user = data?.user as Record<string, unknown> | undefined;
      return user?.open_id === destinationId;
    }
    case "youtube": {
      const items = result.items;
      return Array.isArray(items) &&
        items.some((item) =>
          item && typeof item === "object" &&
          (item as Record<string, unknown>).id === destinationId
        );
    }
    case "x": {
      const data = result.data as Record<string, unknown> | undefined;
      return data?.id === destinationId;
    }
    case "pinterest":
      return destinationType === "pinterest_board"
        ? result.id === destinationId
        : Boolean(result.username);
    case "linkedin": {
      const sub = typeof result.sub === "string" ? result.sub : "";
      return destinationId === `urn:li:person:${sub}`;
    }
    default:
      return false;
  }
}


function optionString(options: unknown, key: string, fallback: string): string {
  if (!options || typeof options !== "object") return fallback;
  const value = (options as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}


async function publishFacebookReel(args: {
  token: string;
  pageId: string;
  title: string;
  description: string;
  contentType: string;
  sizeBytes: bigint;
  body: { transformToWebStream(): ReadableStream };
}): Promise<{ id: string; url: string }> {
  if (args.sizeBytes <= BigInt(0)) {
    throw new Error("Facebook Reel requires a valid video size.");
  }

  const base = `https://graph.facebook.com/v24.0/${encodeURIComponent(args.pageId)}`;
  const auth = { Authorization: `Bearer ${args.token}` };

  const start = await fetch(`${base}/video_reels?upload_phase=start`, {
    method: "POST",
    headers: auth,
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });

  const startText = await start.text();
  let startData: Record<string, unknown> = {};
  try { startData = JSON.parse(startText); } catch {}
  if (!start.ok || typeof startData.video_id !== "string" ||
      typeof startData.upload_url !== "string") {
    throw new Error(`Facebook Reel initialization failed (${start.status}): ${startText.slice(0, 500)}`);
  }

  const uploadUrl = startData.upload_url;
  if (!uploadUrl.startsWith("https://")) {
    throw new Error("Facebook returned an invalid Reel upload URL.");
  }

  const transfer = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${args.token}`,
      "file_size": args.sizeBytes.toString(),
      "Content-Type": args.contentType || "video/mp4",
    },
    body: args.body.transformToWebStream() as BodyInit,
    cache: "no-store",
    signal: AbortSignal.timeout(30 * 60 * 1000),
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  const transferText = await transfer.text();
  let transferData: Record<string, unknown> = {};
  try { transferData = JSON.parse(transferText); } catch {}
  if (!transfer.ok || transferData.success !== true) {
    throw new Error(`Facebook Reel media transfer failed (${transfer.status}): ${transferText.slice(0, 500)}`);
  }

  const finishUrl = new URL(`${base}/video_reels`);
  finishUrl.searchParams.set("upload_phase", "finish");
  finishUrl.searchParams.set("video_id", startData.video_id);
  finishUrl.searchParams.set("video_state", "PUBLISHED");
  finishUrl.searchParams.set("description", args.description.slice(0, 5000));

  const finish = await fetch(finishUrl, {
    method: "POST",
    headers: auth,
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
  });

  const finishText = await finish.text();
  let finishData: Record<string, unknown> = {};
  try { finishData = JSON.parse(finishText); } catch {}
  if (!finish.ok || finishData.success !== true) {
    throw new Error(`Facebook Reel publication failed (${finish.status}): ${finishText.slice(0, 500)}`);
  }

  return {
    id: startData.video_id,
    url: `https://www.facebook.com/reel/${encodeURIComponent(startData.video_id)}`,
  };
}


async function publishInstagramReel(args: {
  token: string;
  instagramUserId: string;
  title: string;
  description: string;
  contentType: string;
  sizeBytes: bigint;
  body: { transformToWebStream(): ReadableStream };
}): Promise<{ id: string; url: string | null }> {
  if (args.sizeBytes <= BigInt(0)) {
    throw new Error("Instagram Reel requires a valid video size.");
  }
  if (args.sizeBytes > BigInt(300 * 1024 * 1024)) {
    throw new Error("Instagram Reel exceeds the 300 MB publishing limit.");
  }

  const base = "https://graph.facebook.com/v24.0";
  const form = new URLSearchParams({
    media_type: "REELS",
    upload_type: "resumable",
    caption: (args.description || args.title).slice(0, 2200),
    access_token: args.token,
  });

  const create = await fetch(
    `${base}/${encodeURIComponent(args.instagramUserId)}/media`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    },
  );

  const createText = await create.text();
  let container: Record<string, unknown> = {};
  try { container = JSON.parse(createText); } catch {}
  if (!create.ok || typeof container.id !== "string" ||
      typeof container.uri !== "string") {
    throw new Error(`Instagram Reel container creation failed (${create.status}): ${createText.slice(0, 500)}`);
  }

  const uploadUri = container.uri;
  let parsedUpload: URL;
  try { parsedUpload = new URL(uploadUri); }
  catch { throw new Error("Instagram returned an invalid upload URI."); }

  if (parsedUpload.protocol !== "https:" ||
      parsedUpload.hostname !== "rupload.facebook.com" ||
      !parsedUpload.pathname.startsWith("/ig-api-upload/")) {
    throw new Error("Instagram returned an untrusted upload endpoint.");
  }

  const transfer = await fetch(uploadUri, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${args.token}`,
      offset: "0",
      file_size: args.sizeBytes.toString(),
      "Content-Type": "application/octet-stream",
    },
    body: args.body.transformToWebStream() as BodyInit,
    cache: "no-store",
    signal: AbortSignal.timeout(30 * 60 * 1000),
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  const transferText = await transfer.text();
  let transferData: Record<string, unknown> = {};
  try { transferData = JSON.parse(transferText); } catch {}
  if (!transfer.ok || transferData.success !== true) {
    throw new Error(`Instagram Reel transfer failed (${transfer.status}): ${transferText.slice(0, 500)}`);
  }

  let finished = false;
  for (let attempt = 0; attempt < 20; attempt++) {
    const statusUrl = new URL(`${base}/${encodeURIComponent(container.id)}`);
    statusUrl.searchParams.set("fields", "status_code,status");
    statusUrl.searchParams.set("access_token", args.token);

    const statusResponse = await fetch(statusUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const statusText = await statusResponse.text();
    let statusData: Record<string, unknown> = {};
    try { statusData = JSON.parse(statusText); } catch {}

    if (!statusResponse.ok) {
      throw new Error(`Instagram processing check failed (${statusResponse.status}): ${statusText.slice(0, 400)}`);
    }

    if (statusData.status_code === "FINISHED") {
      finished = true;
      break;
    }
    if (statusData.status_code === "ERROR" ||
        statusData.status_code === "EXPIRED") {
      throw new Error(`Instagram Reel processing ended with ${String(statusData.status_code)}: ${String(statusData.status || "").slice(0, 300)}`);
    }

    await new Promise(resolve => setTimeout(resolve, 3000));
  }

  if (!finished) {
    throw new Error("Instagram Reel processing did not finish before the polling limit.");
  }

  const publishForm = new URLSearchParams({
    creation_id: container.id,
    access_token: args.token,
  });

  const publish = await fetch(
    `${base}/${encodeURIComponent(args.instagramUserId)}/media_publish`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: publishForm,
      cache: "no-store",
      signal: AbortSignal.timeout(60000),
    },
  );

  const publishText = await publish.text();
  let publishData: Record<string, unknown> = {};
  try { publishData = JSON.parse(publishText); } catch {}
  if (!publish.ok || typeof publishData.id !== "string") {
    throw new Error(`Instagram Reel publication failed (${publish.status}): ${publishText.slice(0, 500)}`);
  }

  return { id: publishData.id, url: null };
}


// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
async function readSocialVideo(stream: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
  for await (const chunk of stream as any) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) throw new Error("Video file is empty.");
  return buffer;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
async function socialJson(response: Response, provider: string): Promise<any> {
  const raw = await response.text();
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
  let data: any = {};
  try { data = raw ? JSON.parse(raw) : {}; }
  catch { data = { message: raw.slice(0, 400) }; }
  if (!response.ok) {
    throw new Error(`${provider} API HTTP ${response.status}: ${JSON.stringify(data).slice(0, 600)}`);
  }
  return data;
}

async function publishTikTokVideo(args: {
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
  token: string; stream: any; title: string; description: string; contentType: string;
}) {
  const buffer = await readSocialVideo(args.stream);
  const headers = {
    Authorization: `Bearer ${args.token}`,
    "Content-Type": "application/json; charset=UTF-8"
  };

  const creator = await socialJson(await fetch(
    "https://open.tiktokapis.com/v2/post/publish/creator_info/query/",
    { method: "POST", headers, body: "{}" }
  ), "TikTok");

  const privacyOptions: string[] = creator.data?.privacy_level_options || [];
  if (!privacyOptions.length) throw new Error("TikTok returned no available privacy levels.");

  const chunkSize = 10 * 1024 * 1024;
  const totalChunks = Math.ceil(buffer.length / chunkSize);
  const initialized = await socialJson(await fetch(
    "https://open.tiktokapis.com/v2/post/publish/video/init/",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        post_info: {
          title: (args.title || args.description || "Video").slice(0, 2200),
          privacy_level: privacyOptions.includes("SELF_ONLY") ? "SELF_ONLY" : privacyOptions[0],
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false
        },
        source_info: {
          source: "FILE_UPLOAD",
          video_size: buffer.length,
          chunk_size: chunkSize,
          total_chunk_count: totalChunks
        }
      })
    }
  ), "TikTok");

  const publishId = initialized.data?.publish_id;
  const uploadUrl = initialized.data?.upload_url;
  if (!publishId || !uploadUrl) throw new Error("TikTok did not return upload details.");

  const uploadHost = new URL(uploadUrl);
  if (uploadHost.protocol !== "https:" ||
      !["open-upload.tiktokapis.com", "open.tiktokapis.com"].includes(uploadHost.hostname)) {
    throw new Error("TikTok returned an unexpected upload host.");
  }

  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, buffer.length);
    const part = buffer.subarray(start, end);
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": args.contentType || "video/mp4",
        "Content-Length": String(part.length),
        "Content-Range": `bytes ${start}-${end - 1}/${buffer.length}`
      },
      body: Uint8Array.from(part)
    });
    if (!response.ok) throw new Error(`TikTok upload chunk ${i + 1} failed: HTTP ${response.status}`);
  }

  for (let i = 0; i < 20; i++) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const status = await socialJson(await fetch(
      "https://open.tiktokapis.com/v2/post/publish/status/fetch/",
      { method: "POST", headers, body: JSON.stringify({ publish_id: publishId }) }
    ), "TikTok");
    const state = status.data?.status;
    if (state === "PUBLISH_COMPLETE") {
      return { mediaId: publishId, postId: publishId, url: null };
    }
    if (state === "FAILED") throw new Error(`TikTok publishing failed: ${status.data?.fail_reason || "unknown error"}`);
  }
  throw new Error(`TikTok processing is pending. Publish ID: ${publishId}`);
}

async function publishXVideo(args: {
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
  token: string; stream: any; title: string; description: string; contentType: string;
}) {
  const buffer = await readSocialVideo(args.stream);
  const base = "https://api.x.com/2";
  const auth = { Authorization: `Bearer ${args.token}` };

  const initialized = await socialJson(await fetch(`${base}/media/upload/initialize`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      media_type: args.contentType || "video/mp4",
      media_category: "tweet_video",
      total_bytes: buffer.length
    })
  }), "X");

  const mediaId = initialized.data?.id || initialized.id;
  if (!mediaId) throw new Error("X did not return a media ID.");

  const segmentSize = 4 * 1024 * 1024;
  let segment = 0;
  for (let start = 0; start < buffer.length; start += segmentSize) {
    const part = buffer.subarray(start, Math.min(start + segmentSize, buffer.length));
    const form = new FormData();
    form.append("media", new Blob([Uint8Array.from(part)]));
    const result = await fetch(
      `${base}/media/upload/${encodeURIComponent(mediaId)}/append?segment_index=${segment}`,
      { method: "POST", headers: auth, body: form }
    );
    if (!result.ok) throw new Error(`X upload segment ${segment} failed: HTTP ${result.status}`);
    segment++;
  }

  const finalized = await socialJson(await fetch(
    `${base}/media/upload/${encodeURIComponent(mediaId)}/finalize`,
    { method: "POST", headers: auth }
  ), "X");

  let processing = finalized.data?.processing_info;
  for (let i = 0; processing && processing.state !== "succeeded"; i++) {
    if (processing.state === "failed") throw new Error("X video processing failed.");
    if (i >= 20) throw new Error("X video processing timed out.");
    await new Promise(resolve => setTimeout(resolve, Math.max(3, processing.check_after_secs || 3) * 1000));
    const status = await socialJson(await fetch(
      `${base}/media/upload?media_id=${encodeURIComponent(mediaId)}&command=STATUS`,
      { headers: auth }
    ), "X");
    processing = status.data?.processing_info;
  }

  const posted = await socialJson(await fetch(`${base}/tweets`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: (args.description || args.title || "Video").slice(0, 280),
      media: { media_ids: [String(mediaId)] }
    })
  }), "X");

  const postId = posted.data?.id;
  if (!postId) throw new Error("X did not return a post ID.");
  return { mediaId: String(mediaId), postId, url: `https://x.com/i/web/status/${postId}` };
}

async function publishPinterestVideo(args: {
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
  token: string; stream: any; title: string; description: string;
  contentType: string; boardId: string; coverImageUrl: string;
}) {
  if (!args.boardId) throw new Error("Pinterest board ID is missing.");
  if (!/^https:\/\//i.test(args.coverImageUrl || "")) {
    throw new Error("Pinterest requires an HTTPS video cover image URL.");
  }

  const buffer = await readSocialVideo(args.stream);
  const auth = { Authorization: `Bearer ${args.token}` };
  const registered = await socialJson(await fetch("https://api.pinterest.com/v5/media", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ media_type: "video" })
  }), "Pinterest");

  const mediaId = registered.media_id;
  if (!mediaId || !registered.upload_url || !registered.upload_parameters) {
    throw new Error("Pinterest did not return upload instructions.");
  }

  const form = new FormData();
  for (const [key, value] of Object.entries(registered.upload_parameters)) {
    if (value !== undefined && value !== null) form.append(key, String(value));
  }
  form.append("file", new Blob([Uint8Array.from(buffer)], { type: args.contentType || "video/mp4" }), "video.mp4");

  const uploaded = await fetch(registered.upload_url, { method: "POST", body: form });
  if (!uploaded.ok) throw new Error(`Pinterest upload failed: HTTP ${uploaded.status}`);

  let ready = false;
  for (let i = 0; i < 20; i++) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const state = await socialJson(await fetch(
      `https://api.pinterest.com/v5/media/${encodeURIComponent(mediaId)}`,
      { headers: auth }
    ), "Pinterest");
    const status = String(state.status || state.media_status || "").toLowerCase();
    if (["succeeded", "completed"].includes(status)) { ready = true; break; }
    if (status === "failed") throw new Error("Pinterest video processing failed.");
  }
  if (!ready) throw new Error("Pinterest video processing timed out.");

  const pin = await socialJson(await fetch("https://api.pinterest.com/v5/pins", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      board_id: args.boardId,
      title: (args.title || "Video").slice(0, 100),
      description: (args.description || "").slice(0, 800),
      media_source: {
        source_type: "video_id",
        cover_image_url: args.coverImageUrl,
        media_id: mediaId
      }
    })
  }), "Pinterest");

  if (!pin.id) throw new Error("Pinterest did not return a Pin ID.");
  return { mediaId, postId: pin.id, url: pin.link || `https://www.pinterest.com/pin/${pin.id}/` };
}

async function publishLinkedInVideo(args: {
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider SDK stream/JSON boundary.
  token: string; stream: any; title: string; description: string;
  contentType: string; destinationId: string; destinationType: string;
}) {
  const buffer = await readSocialVideo(args.stream);
  const owner = args.destinationId.startsWith("urn:li:")
    ? args.destinationId
    : `${args.destinationType === "organization" ? "urn:li:organization:" : "urn:li:person:"}${args.destinationId}`;

  const headers = {
    Authorization: `Bearer ${args.token}`,
    "Content-Type": "application/json",
    "LinkedIn-Version": "202612",
    "X-Restli-Protocol-Version": "2.0.0"
  };

  const initialized = await socialJson(await fetch(
    "https://api.linkedin.com/rest/videos?action=initializeUpload",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        initializeUploadRequest: {
          owner,
          fileSizeBytes: buffer.length,
          uploadCaptions: false,
          uploadThumbnail: false
        }
      })
    }
  ), "LinkedIn");

  const value = initialized.value || initialized;
  const videoUrn = value.video;
  const instructions = value.uploadInstructions || [];
  if (!videoUrn || !instructions.length) throw new Error("LinkedIn returned no video upload instructions.");

  const uploadedPartIds: string[] = [];
  for (const instruction of instructions) {
    const start = Number(instruction.firstByte);
    const end = Number(instruction.lastByte) + 1;
    const response = await fetch(instruction.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": args.contentType || "application/octet-stream" },
      body: Uint8Array.from(buffer.subarray(start, end))
    });
    if (!response.ok) throw new Error(`LinkedIn video part failed: HTTP ${response.status}`);
    const etag = response.headers.get("etag")?.replace(/^"|"$/g, "");
    if (!etag) throw new Error("LinkedIn upload did not return an ETag.");
    uploadedPartIds.push(etag);
  }

  await socialJson(await fetch(
    "https://api.linkedin.com/rest/videos?action=finalizeUpload",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        finalizeUploadRequest: {
          video: videoUrn,
          uploadToken: value.uploadToken || "",
          uploadedPartIds
        }
      })
    }
  ), "LinkedIn");

  const post = await socialJson(await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers,
    body: JSON.stringify({
      author: owner,
      commentary: { text: (args.description || args.title || "Video").slice(0, 3000) },
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: []
      },
      content: {
        media: {
          title: { text: (args.title || "Video").slice(0, 200) },
          id: videoUrn
        }
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false
    })
  }), "LinkedIn");

  const postId = post.id || post.activity;
  if (!postId) throw new Error("LinkedIn did not return a post ID.");
  return { mediaId: videoUrn, postId, url: null };
}


async function publishToYouTube(args: {
  token: string;
  title: string;
  description: string;
  contentType: string;
  sizeBytes: bigint;
  body: { transformToWebStream(): ReadableStream };
  options: unknown;
}): Promise<{ id: string; url: string }> {
  const title = args.title.trim().slice(0, 100);
  if (!title) throw new Error("YouTube requires a non-empty video title.");

  const privacy = optionString(args.options, "privacyStatus", "private");
  if (!["public", "unlisted", "private"].includes(privacy)) {
    throw new Error("Invalid YouTube privacyStatus.");
  }

  const categoryId = optionString(args.options, "categoryId", "22");
  const description = args.description.slice(0, 5000);

  const metadata = {
    snippet: {
      title,
      description,
      categoryId,
    },
    status: {
      privacyStatus: privacy,
      selfDeclaredMadeForKids: false,
    },
  };

  const init = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${args.token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": args.sizeBytes.toString(),
        "X-Upload-Content-Type": args.contentType || "video/mp4",
      },
      body: JSON.stringify(metadata),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    },
  );

  if (!init.ok) {
    const detail = (await init.text()).slice(0, 800);
    throw new Error(`YouTube upload initialization failed (${init.status}): ${detail}`);
  }

  const sessionUrl = init.headers.get("location");
  if (!sessionUrl || !sessionUrl.startsWith("https://")) {
    throw new Error("YouTube did not return a valid resumable upload URL.");
  }

  const stream = args.body.transformToWebStream();

  const upload = await fetch(sessionUrl, {
    method: "PUT",
    headers: {
      "Content-Type": args.contentType || "video/mp4",
      "Content-Length": args.sizeBytes.toString(),
    },
    body: stream as BodyInit,
    cache: "no-store",
    signal: AbortSignal.timeout(30 * 60 * 1000),
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  if (!upload.ok) {
    const detail = (await upload.text()).slice(0, 800);
    throw new Error(`YouTube media upload failed (${upload.status}): ${detail}`);
  }

  const result = await upload.json().catch(() => ({})) as {
    id?: string;
    status?: { uploadStatus?: string };
  };

  if (!result.id) {
    throw new Error("YouTube upload response did not contain a video ID.");
  }

  return {
    id: result.id,
    url: `https://www.youtube.com/watch?v=${encodeURIComponent(result.id)}`,
  };
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const summary = {
    examined: 0,
    claimed: 0,
    rejected: 0,
    awaitingProviderAdapter: 0,
    published: 0,
    destinationVerified: 0,
    mediaReady: 0,
  };

  try {
    for (let index = 0; index < MAX_BATCH; index++) {
      const candidate = await prisma.socialPublishJob.findFirst({
        where: {
          status: "queued",
          OR: [
            { scheduledAt: null },
            { scheduledAt: { lte: new Date() } },
          ],
        },
        orderBy: [
          { scheduledAt: "asc" },
          { createdAt: "asc" },
        ],
        select: { id: true },
      });

      if (!candidate) break;
      summary.examined++;

      const claim = await prisma.socialPublishJob.updateMany({
        where: { id: candidate.id, status: "queued" },
        data: {
          status: "processing",
          attempts: { increment: 1 },
          lastError: null,
        },
      });

      if (claim.count !== 1) continue;
      summary.claimed++;

      const job = await prisma.socialPublishJob.findUnique({
        where: { id: candidate.id },
      });

      if (!job || job.status !== "processing") continue;

      const reject = async (reason: string) => {
        await prisma.socialPublishJob.updateMany({
          where: { id: job.id, status: "processing" },
          data: { status: "rejected", lastError: reason },
        });
        summary.rejected++;
      };

      if (
        !job.videoId ||
        !job.connectionId ||
        !job.destinationId ||
        !job.destinationType ||
        !isSocialPlatform(job.provider)
      ) {
        await reject("Required video, connection, destination or supported provider is missing.");
        continue;
      }

      const [video, connection] = await Promise.all([
        prisma.video.findFirst({
          where: {
            id: job.videoId,
            channel: { userId: job.userId },
            removedAt: null,
            status: "READY",
            visibility: "PUBLIC",
          },
          include: {
            storageConnection: true,
          },
        }),
        prisma.creatorSocialConnection.findFirst({
          where: {
            id: job.connectionId,
            userId: job.userId,
            provider: job.provider,
            status: "connected",
          },
        }),
      ]);

      if (
        !video ||
        !video.storageConnection ||
        !video.storageKey ||
        !video.storageConnectionId ||
        !connection?.accessTokenEncrypted
      ) {
        await reject("Video ownership, private storage, connected account or encrypted token validation failed.");
        continue;
      }

      if (
        job.provider === "tiktok" &&
        !job.consentedAt
      ) {
        await reject("TikTok publishing requires recorded explicit user consent.");
        continue;
      }

      let token: string;
      try {
        token = decryptSocialToken(connection.accessTokenEncrypted);

        if (job.provider === "facebook" || job.provider === "instagram") {
          if (!connection.destinationMetadataEncrypted) {
            await reject("Meta destination credentials are missing. Refresh destination discovery.");
            continue;
          }

          const metadata = JSON.parse(
            decryptSocialToken(connection.destinationMetadataEncrypted)
          ) as Record<string, unknown>;

          const destination = metadata[job.destinationId] as
            { accessToken?: unknown } | undefined;

          if (
            !destination ||
            typeof destination.accessToken !== "string" ||
            !destination.accessToken
          ) {
            await reject("The selected Meta destination has no stored Page access token. Refresh destination discovery.");
            continue;
          }

          token = destination.accessToken;
        }
      } catch {
        await reject("Social account or destination credentials could not be decrypted. Reconnect or refresh the destination.");
        continue;
      }

      let destinationValid = false;
      try {
        destinationValid = await verifyDestination(
          job.provider,
          job.destinationId,
          job.destinationType,
          token,
        );
      } catch {
        destinationValid = false;
      }

      if (!destinationValid) {
        await reject("Provider could not verify that the selected destination belongs to this connected account.");
        continue;
      }
      summary.destinationVerified++;

      // Verify the private B2 object exists and can be read without
      // making the bucket public or exposing a signed URL.
      const storage = video.storageConnection;
      if (
        storage.userId !== job.userId ||
        storage.status !== "VERIFIED"
      ) {
        await reject("Private storage connection is not active or is not owned by this user.");
        continue;
      }

      const b2 = createB2Client(storage);
      let media;
      try {
        media = await b2.send(new GetObjectCommand({
          Bucket: storage.bucketName,
          Key: video.storageKey,
        }));

        if (!media.Body) {
          await reject("Private video object returned an empty media stream.");
          continue;
        }

        summary.mediaReady++;

        if (job.provider === "instagram") {
          if (!video.sizeBytes || video.sizeBytes <= BigInt(0)) {
            await reject("Instagram Reel upload requires a valid stored video size.");
            continue;
          }

          const published = await publishInstagramReel({
            token,
            instagramUserId: job.destinationId,
            title: video.title,
            description: video.description || video.title,
            contentType: video.contentType || "video/mp4",
            sizeBytes: video.sizeBytes,
            body: media.Body,
          });

          const saved = await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "published",
              providerMediaId: published.id,
              providerPostId: published.id,
              publishedUrl: published.url,
              externalStatus: "published",
              completedAt: new Date(),
              lastError: null,
            },
          });

          if (saved.count === 1) summary.published++;
          continue;
        }

        if (job.provider === "facebook") {
          if (!video.sizeBytes || video.sizeBytes <= BigInt(0)) {
            await reject("Facebook Reel upload requires a valid stored video size.");
            continue;
          }

          const published = await publishFacebookReel({
            token,
            pageId: job.destinationId,
            title: video.title,
            description: video.description || video.title,
            contentType: video.contentType || "video/mp4",
            sizeBytes: video.sizeBytes,
            body: media.Body,
          });

          const saved = await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "published",
              providerMediaId: published.id,
              providerPostId: published.id,
              publishedUrl: published.url,
              externalStatus: "published",
              completedAt: new Date(),
              lastError: null,
            },
          });

          if (saved.count === 1) summary.published++;
          continue;
        }


        if (job.provider === "tiktok") {
          const result = await publishTikTokVideo({
            token, stream: media.Body, title: video.title, description: video.description || "",
            contentType: video.contentType || "video/mp4"
          });
          const saved = await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "published", providerMediaId: result.mediaId,
              providerPostId: result.postId, publishedUrl: result.url,
              externalStatus: "published", completedAt: new Date(), lastError: null
            }
          });
          if (saved.count === 1) summary.published++;
          continue;
        }

        if (job.provider === "x") {
          const result = await publishXVideo({
            token, stream: media.Body, title: video.title, description: video.description || "",
            contentType: video.contentType || "video/mp4"
          });
          const saved = await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "published", providerMediaId: result.mediaId,
              providerPostId: result.postId, publishedUrl: result.url,
              externalStatus: "published", completedAt: new Date(), lastError: null
            }
          });
          if (saved.count === 1) summary.published++;
          continue;
        }

        if (job.provider === "pinterest") {
          const result = await publishPinterestVideo({
            token, stream: media.Body, title: video.title, description: video.description || "",
            contentType: video.contentType || "video/mp4",
            boardId: job.destinationId, coverImageUrl: video.thumbnailUrl || ""
          });
          const saved = await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "published", providerMediaId: result.mediaId,
              providerPostId: result.postId, publishedUrl: result.url,
              externalStatus: "published", completedAt: new Date(), lastError: null
            }
          });
          if (saved.count === 1) summary.published++;
          continue;
        }

        if (job.provider === "linkedin") {
          const result = await publishLinkedInVideo({
            token, stream: media.Body, title: video.title, description: video.description || "",
            contentType: video.contentType || "video/mp4",
            destinationId: job.destinationId, destinationType: job.destinationType
          });
          const saved = await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "published", providerMediaId: result.mediaId,
              providerPostId: result.postId, publishedUrl: result.url,
              externalStatus: "published", completedAt: new Date(), lastError: null
            }
          });
          if (saved.count === 1) summary.published++;
          continue;
        }

        if (job.provider !== "youtube" && job.provider !== "tiktok" && job.provider !== "x" && job.provider !== "pinterest" && job.provider !== "linkedin") {
          await media.Body.transformToWebStream().cancel().catch(() => {});
          await prisma.socialPublishJob.updateMany({
            where: { id: job.id, status: "processing" },
            data: {
              status: "awaiting_provider_publish_api",
              externalStatus: "destination_verified_media_access_verified",
              lastError: "This provider's upload adapter is not enabled yet. No post was published.",
            },
          });
          summary.awaitingProviderAdapter++;
          continue;
        }

        if (!video.sizeBytes || video.sizeBytes <= BigInt(0)) {
          await reject("YouTube upload requires a valid stored video size.");
          continue;
        }

        const published = await publishToYouTube({
          token,
          title: video.title,
          description: video.description || "",
          contentType: video.contentType || "video/mp4",
          sizeBytes: video.sizeBytes,
          body: media.Body,
          options: job.publishOptions,
        });

        const saved = await prisma.socialPublishJob.updateMany({
          where: { id: job.id, status: "processing" },
          data: {
            status: "published",
            providerMediaId: published.id,
            providerPostId: published.id,
            publishedUrl: published.url,
            externalStatus: "published",
            completedAt: new Date(),
            lastError: null,
          },
        });

        if (saved.count === 1) {
          summary.awaitingProviderAdapter--;
        }
      } catch (error) {
        const message = safeError(error);
        await prisma.socialPublishJob.updateMany({
          where: { id: job.id, status: "processing" },
          data: {
            status: "failed",
            externalStatus: "provider_upload_failed",
            lastError: message,
          },
        });
        summary.rejected++;
      } finally {
        b2.destroy();
      }
    }

    return NextResponse.json({
      success: true,
      message: "Queue security checks completed. No provider publication is claimed without a confirmed upload and post ID.",
      ...summary,
    });
  } catch (error) {
    console.error("[social-publish-worker]", safeError(error));
    return NextResponse.json({
      error: "Social publishing worker encountered an internal error.",
      ...summary,
    }, { status: 503 });
  }
}
