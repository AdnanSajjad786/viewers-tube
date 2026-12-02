import { getCloudflareContext } from "@opennextjs/cloudflare";

type AgentPath = "/diagnose" | "/repair" | "/preview" | "/code-scan" | "/audit" | "/git" | "/configuration";
type DiagnosticsBinding = { fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> };

const AGENT_ORIGIN = "http://localhost:3001";
const ALLOWED_PATHS = new Set<AgentPath>([
  "/diagnose", "/repair", "/preview", "/code-scan", "/audit", "/git", "/configuration",
]);

async function sign(secret: string, expires: string) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const bytes = await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(`${expires}.${AGENT_ORIGIN}`),
  );
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function resolveTransport(): Promise<{ fetcher: DiagnosticsBinding; secret: string; remote: boolean }> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const runtimeEnv = env as CloudflareEnv & {
      VIEWERS_TUBE_DIAGNOSTICS?: DiagnosticsBinding;
      LOCAL_DIAGNOSTICS_TOKEN?: string;
    };
    if (!runtimeEnv.VIEWERS_TUBE_DIAGNOSTICS || !runtimeEnv.LOCAL_DIAGNOSTICS_TOKEN || runtimeEnv.LOCAL_DIAGNOSTICS_TOKEN.length < 32) {
      throw new Error("Cloudflare VPC diagnostics binding or LOCAL_DIAGNOSTICS_TOKEN is missing.");
    }
    return { fetcher: runtimeEnv.VIEWERS_TUBE_DIAGNOSTICS, secret: runtimeEnv.LOCAL_DIAGNOSTICS_TOKEN, remote: true };
  } catch (error) {
    // Local Next.js development has no Cloudflare request context; use loopback only there.
    if (process.env.NODE_ENV !== "development") throw error;
    const secret = process.env.LOCAL_DIAGNOSTICS_TOKEN;
    if (!secret || secret.length < 32) throw new Error("Local diagnostics transport is unavailable. Configure the VPC binding and matching LOCAL_DIAGNOSTICS_TOKEN.");
    return {
      fetcher: { fetch: (input, init) => fetch(input, init) },
      secret,
      remote: false,
    };
  }
}

export async function diagnosticsConfigured() {
  try {
    await resolveTransport();
    return true;
  } catch {
    return false;
  }
}

export async function callLocalDiagnostics<T = Record<string, unknown>>(
  endpoint: AgentPath,
  payload: Record<string, unknown>,
  timeoutMs = 30000,
): Promise<T> {
  if (!ALLOWED_PATHS.has(endpoint)) throw new Error("Diagnostics endpoint is not allowlisted.");
  const transport = await resolveTransport();
  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const expires = String(Date.now() + 60000);
    const signature = await sign(transport.secret, expires);
    const url = `http://127.0.0.1:8091${endpoint}`;
    response = await transport.fetcher.fetch(url, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Origin: AGENT_ORIGIN,
        Authorization: `Bearer ${expires}.${signature}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (response.status !== 401 || attempt === 1) break;
  }
  if (!response) throw new Error("Linux diagnostics agent returned no response.");
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const detail = typeof data.error === "string" ? data.error : `Linux diagnostics agent HTTP ${response.status}.`;
    const error = new Error(detail) as Error & { statusCode?: number };
    error.statusCode = response.status;
    throw error;
  }
  return data as T;
}
