// OpenNext generates this handler during the Cloudflare build.
import { DurableObject } from "cloudflare:workers";
import handler from "./.open-next/worker.js";

type WorkerEnv = {
  API_RATE_LIMITER: DurableObjectNamespace;
  ASSETS: Fetcher;
  AI: Ai;
  UPLOAD_CLEANUP_SECRET?: string;
  SCHEDULED_PUBLISH_SECRET?: string;
  SOCIAL_PUBLISH_WORKER_SECRET?: string;
};

const openNext = handler as unknown as {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response>;
};

async function runInternalTask(
  path: string,
  secret: string,
  env: WorkerEnv,
  ctx: ExecutionContext,
  label: string,
  cron: string,
) {
  const request = new Request(`https://viewers-tube-internal${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });

  const response = await openNext.fetch(request, env, ctx);
  const result = await response.text();

  if (!response.ok) {
    throw new Error(`${label} failed (${response.status}): ${result}`);
  }

  console.log(`${label} completed:`, cron, result);
}


/**
 * Persistent, globally coordinated API rate limiter.
 * Each bucket/client pair is assigned its own Durable Object instance.
 */
export class ApiRateLimiter extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    let input: { limit?: number; windowMs?: number };
    try {
      input = await request.json() as { limit?: number; windowMs?: number };
    } catch {
      return new Response("Invalid request", { status: 400 });
    }

    const limit = input.limit;
    const windowMs = input.windowMs;

    if (
      !Number.isInteger(limit) || !limit || limit < 1 || limit > 1000 ||
      !Number.isInteger(windowMs) || !windowMs ||
      windowMs < 1000 || windowMs > 3600000
    ) {
      return new Response("Invalid rate-limit policy", { status: 400 });
    }

    const now = Date.now();
    let state = await this.ctx.storage.get<{ count: number; resetAt: number }>("window");

    if (!state || now >= state.resetAt) {
      state = { count: 1, resetAt: now + windowMs };
      await this.ctx.storage.put("window", state);
      return Response.json({
        allowed: true,
        remaining: Math.max(0, limit - 1),
        resetAt: state.resetAt
      });
    }

    if (state.count >= limit) {
      const retryAfter = Math.max(1, Math.ceil((state.resetAt - now) / 1000));
      return Response.json(
        { allowed: false, retryAfter },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfter),
            "Cache-Control": "no-store"
          }
        }
      );
    }

    state.count += 1;
    await this.ctx.storage.put("window", state);

    return Response.json({
      allowed: true,
      remaining: Math.max(0, limit - state.count),
      resetAt: state.resetAt
    });
  }
}

function getRateLimitPolicy(path: string, method: string) {
  if (path === "/api/search" && method === "GET")
    return { bucket: "video-search", limit: 30, windowMs: 60000 };

  if (/^\/api\/live\/[^/]+\/livekit-token$/.test(path))
    return { bucket: "livekit-viewer-token", limit: 30, windowMs: 60000 };

  if (path === "/api/my-channel" && method === "GET")
    return { bucket: "my-channel", limit: 20, windowMs: 60000 };

  if (path === "/api/my-channel" && method === "PATCH")
    return { bucket: "my-channel-update", limit: 10, windowMs: 60000 };

  if (path === "/api/founder-channel")
    return { bucket: "founder-channel", limit: 30, windowMs: 60000 };

  if (path === "/api/translate")
    return { bucket: "translation", limit: 10, windowMs: 60000 };

  if (path === "/api/streaming-agent/pair")
    return { bucket: "streaming-agent-pair", limit: 5, windowMs: 60000 };

  if (/^\/api\/studio\/live\/[^/]+\/browser-credentials$/.test(path))
    return { bucket: "studio-live-browser-credentials", limit: 10, windowMs: 60000 };

  if (path === "/api/studio/live" && method === "POST")
    return { bucket: "studio-live-create", limit: 5, windowMs: 60000 };

  if (path === "/api/assistant/chat" && method === "POST")
    return { bucket: "assistant-chat", limit: 20, windowMs: 60000 };

  return null;
}

function applyEdgeSecurityHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  const url = new URL(request.url);
  const contentType = headers.get("content-type")?.toLowerCase() || "";
  const isHtml = contentType.includes("text/html");
  const isPublicAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/assistant/");

  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "geolocation=(), browsing-topics=()");
  headers.set("Cross-Origin-Resource-Policy", isPublicAsset ? "cross-origin" : "same-origin");

  if (url.protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }

  if (isHtml) {
    headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    headers.set("Cross-Origin-Embedder-Policy", "credentialless");

    // Nonce-bearing HTML must never enter a shared cache: a cached document
    // could reuse a CSP nonce across visitors or outlive its security policy.
    headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  }

  if (url.pathname === "/robots.txt") {
    headers.set("Cache-Control", "public, max-age=3600");
  }

  // Redirects retain their status and Location, but never carry a large body.
  const body = response.status >= 300 && response.status < 400
    ? null
    : response.body;

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleWorkerFetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    const url = new URL(request.url);

    // Serve Google's verification token directly to avoid Cloudflare HTML URL normalization.
    if (
      url.pathname === "/googleaa6befa634d91621.html" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(
        request.method === "HEAD"
          ? null
          : "google-site-verification: googleaa6befa634d91621.html",
        {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Length": "54",
            "Cache-Control": "public, max-age=3600",
          },
        }
      );
    }

    // Serve Bing's verification file from Cloudflare assets.
    if (
      url.pathname === "/BingSiteAuth.xml" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return env.ASSETS.fetch(request);
    }

    const headers = new Headers(request.headers);

    // Never trust a client-supplied internal bypass header.
    headers.delete("x-viewers-tube-edge-rate-limited");

    const cleanRequest = new Request(request, { headers });
    const policy = getRateLimitPolicy(url.pathname, request.method);

    if (!policy) {
      return openNext.fetch(cleanRequest, env, ctx);
    }

    // Cloudflare supplies this header on proxied production requests.
    // Local development without it continues to use the existing app limiter.
    const ip = request.headers.get("cf-connecting-ip")?.trim();
    if (!ip || ip.length > 64 || /[\\s,]/.test(ip)) {
      return openNext.fetch(cleanRequest, env, ctx);
    }

    try {
      const id = env.API_RATE_LIMITER.idFromName(`${policy.bucket}:${ip}`);
      const stub = env.API_RATE_LIMITER.get(id);
      const result = await stub.fetch("https://rate-limit.internal/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          limit: policy.limit,
          windowMs: policy.windowMs
        })
      });

      if (result.status === 429) {
        return new Response("Too many requests. Please try again later.", {
          status: 429,
          headers: {
            "Retry-After": result.headers.get("Retry-After") || "60",
            "Cache-Control": "no-store",
            "Content-Type": "text/plain; charset=utf-8"
          }
        });
      }

      if (!result.ok) {
        console.error("Distributed rate limiter returned:", result.status, "; using application limiter fallback.");
        return openNext.fetch(cleanRequest, env, ctx);
      }

      headers.set("x-viewers-tube-edge-rate-limited", "1");
      return openNext.fetch(new Request(request, { headers }), env, ctx);
    } catch (error) {
      console.error("Distributed rate limiter unavailable; using application limiter fallback:", error);
      return openNext.fetch(cleanRequest, env, ctx);
    }
}

const worker = {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    const response = await handleWorkerFetch(request, env, ctx);
    return applyEdgeSecurityHeaders(response, request);
  },

  async scheduled(
    controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ) {
    const cleanupSecret = env.UPLOAD_CLEANUP_SECRET;
    if (!cleanupSecret) {
      throw new Error("UPLOAD_CLEANUP_SECRET is not configured.");
    }

    // Preserve the existing hourly multipart-upload cleanup task.
    await runInternalTask(
      "/api/videos/upload/cleanup",
      cleanupSecret,
      env,
      ctx,
      "Multipart cleanup",
      controller.cron,
    );

    // Social publishing has its own secret and processor.
    // It is independent of Viewers Tube's scheduled visibility task.
    const socialPublishSecret = env.SOCIAL_PUBLISH_WORKER_SECRET?.trim();
    if (socialPublishSecret && socialPublishSecret.length >= 32) {
      try {
        await runInternalTask(
          "/api/cron/process-social-publish-jobs",
          socialPublishSecret,
          env,
          ctx,
          "Social publishing queue",
          controller.cron,
        );
      } catch (error) {
        // A social queue failure must never block scheduled video publishing.
        console.error("Social publishing queue failed; continuing scheduled video publishing:", error);
      }
    } else {
      console.warn(
        "Social publishing queue skipped: SOCIAL_PUBLISH_WORKER_SECRET is not configured.",
      );
    }

    // Scheduled publishing is independently authenticated. Until its
    // Cloudflare secret is configured, skip it without blocking cleanup.
    const publishSecret = env.SCHEDULED_PUBLISH_SECRET?.trim();
    if (!publishSecret || publishSecret.length < 32) {
      console.warn(
        "Scheduled publishing skipped: SCHEDULED_PUBLISH_SECRET is not configured or is too short.",
      );
      return;
    }

    await runInternalTask(
      "/api/cron/publish-scheduled",
      publishSecret,
      env,
      ctx,
      "Scheduled video publishing",
      controller.cron,
    );
  },
};

export default worker;
