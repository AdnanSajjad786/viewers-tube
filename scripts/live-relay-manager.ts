import { spawn, type ChildProcess } from "node:child_process";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { prisma } from "./worker-prisma";
import { decryptLiveSecret } from "../src/lib/live-integration-crypto";

type RelayRecord = {
  id: string;
  destination: "TWITCH" | "ONESTREAM";
  attempts: number;
  liveStream: {
    id: string;
    streamPath: string;
    enabled: boolean;
    visibility: string;
    channel: { owner: { id: string } };
  };
};

const children = new Map<string, ChildProcess>();
const retryAfter = new Map<string, number>();
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 120000;

function isPrivateAddress(address: string): boolean {
  if (address.startsWith("::ffff:")) {
    return isPrivateAddress(address.slice(7));
  }
  if (address === "::1" || address.startsWith("fc") ||
      address.startsWith("fd") || address.startsWith("fe80:")) return true;

  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }

  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224;
}

async function validateDestination(value: string): Promise<string> {
  const url = new URL(value);

  if (!["rtmp:", "rtmps:"].includes(url.protocol) ||
      !url.hostname || url.username || url.password) {
    throw new Error("DESTINATION_URL_INVALID");
  }

  const hostname = url.hostname.toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".local")) {
    throw new Error("DESTINATION_HOST_BLOCKED");
  }

  const literalType = isIP(hostname);
  const addresses = literalType
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true });

  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error("DESTINATION_HOST_BLOCKED");
  }

  return url.toString();
}

async function getTwitchTarget(userId: string): Promise<string> {
  const manualKey = await prisma.twitchManualStreamKey.findUnique({
    where: { userId },
    select: { encryptedStreamKey: true },
  });
  if (manualKey) {
    const streamKey = await decryptLiveSecret(manualKey.encryptedStreamKey);
    if (!/^[A-Za-z0-9:_-]{8,256}$/.test(streamKey)) {
      throw new Error("TWITCH_MANUAL_STREAM_KEY_INVALID");
    }
    return `rtmp://live.twitch.tv/app/${streamKey}`;
  }

  const connection = await prisma.twitchConnection.findUnique({
    where: { userId },
  });

  if (!connection) throw new Error("TWITCH_NOT_CONNECTED");

  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("TWITCH_OAUTH_NOT_CONFIGURED");

  let accessToken = await decryptLiveSecret(connection.encryptedAccessToken);
  let refreshToken = await decryptLiveSecret(connection.encryptedRefreshToken);

  if (connection.accessTokenExpiresAt.getTime() < Date.now() + 60000) {
    const response = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (!response.ok) throw new Error("TWITCH_TOKEN_REFRESH_FAILED");

    const refreshed = await response.json() as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
      scope?: string[];
    };

    accessToken = refreshed.access_token;
    refreshToken = refreshed.refresh_token;

    await prisma.twitchConnection.update({
      where: { userId },
      data: {
        encryptedAccessToken: await encryptToken(accessToken),
        encryptedRefreshToken: await encryptToken(refreshToken),
        accessTokenExpiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
        ...(refreshed.scope ? { scopes: refreshed.scope } : {}),
      },
    });
  }

  const keyResponse = await fetch(
    "https://api.twitch.tv/helix/streams/key?broadcaster_id=" +
      encodeURIComponent(connection.twitchUserId),
    { headers: { "Client-Id": clientId, Authorization: `Bearer ${accessToken}` } },
  );

  if (!keyResponse.ok) throw new Error("TWITCH_STREAM_KEY_UNAVAILABLE");

  const keyData = await keyResponse.json() as {
    data?: Array<{ stream_key?: string }>;
  };
  const streamKey = keyData.data?.[0]?.stream_key;
  if (!streamKey) throw new Error("TWITCH_STREAM_KEY_UNAVAILABLE");

  return `rtmp://live.twitch.tv/app/${streamKey}`;
}

async function encryptToken(value: string): Promise<string> {
  const { encryptLiveSecret } = await import("../src/lib/live-integration-crypto");
  return encryptLiveSecret(value);
}

async function getDestination(relay: RelayRecord): Promise<string> {
  const userId = relay.liveStream.channel.owner.id;

  if (relay.destination === "TWITCH") {
    return getTwitchTarget(userId);
  }

  const connection = await prisma.oneStreamConnection.findUnique({
    where: { userId },
  });

  if (!connection?.enabled) throw new Error("ONESTREAM_NOT_CONNECTED");

  return validateDestination(
    await decryptLiveSecret(connection.encryptedTargetUrl),
  );
}

async function setRelayFailure(id: string, message: string) {
  await prisma.liveRelay.updateMany({
    where: { id },
    data: {
      status: "FAILED",
      lastError: message,
      stoppedAt: new Date(),
    },
  }).catch(() => undefined);
}

function startRelay(relay: RelayRecord, target: string) {
  const source = `rtmp://127.0.0.1:1935/${encodeURIComponent(relay.liveStream.streamPath)}`;

  const args = [
    "-hide_banner", "-nostdin", "-loglevel", "error",
    "-i", source,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-c:v", "libx264", "-preset", "veryfast",
    "-tune", "zerolatency", "-pix_fmt", "yuv420p",
    "-g", "60", "-keyint_min", "60",
    "-b:v", "4500k", "-maxrate", "4500k", "-bufsize", "9000k",
    "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
    "-f", "flv", target,
  ];

  const child = spawn("ffmpeg", args, {
    stdio: ["ignore", "ignore", "ignore"],
    windowsHide: true,
  });

  children.set(relay.id, child);

  child.once("spawn", () => {
    void prisma.liveRelay.updateMany({
      where: { id: relay.id, enabled: true },
      data: {
        status: "RUNNING",
        startedAt: new Date(),
        lastStartedAt: new Date(),
        lastError: null,
      },
    });
  });

  child.once("error", () => {
    children.delete(relay.id);
    retryAfter.set(
      relay.id,
      Date.now() + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(relay.attempts, 5)),
    );
    void setRelayFailure(relay.id, "FFmpeg could not start.");
  });

  child.once("close", (code) => {
    // An intentional stop removes the child from the map before SIGTERM.
    if (children.get(relay.id) !== child) return;

    children.delete(relay.id);
    retryAfter.set(
      relay.id,
      Date.now() + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(relay.attempts, 5)),
    );
    void setRelayFailure(
      relay.id,
      code === 0
        ? "External relay stopped unexpectedly."
        : "External relay exited unexpectedly.",
    );
  });
}

async function stopRelay(id: string) {
  const child = children.get(id);
  if (!child) return;

  children.delete(id);
  retryAfter.delete(id);

  if (child.exitCode !== null || child.killed) return;

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    }, 5000);

    child.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });

    child.kill("SIGTERM");
  });
}

async function getReadyMediaMtxPaths(): Promise<Set<string>> {
  const configuredBase = process.env.MEDIAMTX_API_URL?.trim();
  const base = (configuredBase || (
    process.env.NODE_ENV === "development"
      ? "http://127.0.0.1:9997"
      : ""
  )).replace(/\/$/, "");

  if (!base) return new Set();

  try {
    const response = await fetch(`${base}/v3/paths/list`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });

    if (!response.ok) return new Set();

    const data = await response.json() as {
      items?: Array<{ name?: string; ready?: boolean }>;
    };

    return new Set(
      (data.items || [])
        .filter((item) => item.ready === true && item.name)
        .map((item) => item.name as string),
    );
  } catch {
    return new Set();
  }
}

export async function reconcileLiveRelays() {
  // Only relay when MediaMTX confirms that the creator's source is publishing.
  const readyPaths = await getReadyMediaMtxPaths();

  const relays = await prisma.liveRelay.findMany({
    where: {
      enabled: true,
      // Creator-device agents exclusively own relays with an agent assignment.
      agentId: null,
      liveStream: { is: { enabled: true } },
    },
    include: {
      liveStream: {
        select: {
          id: true,
          streamPath: true,
          enabled: true,
          visibility: true,
          channel: { select: { owner: { select: { id: true } } } },
        },
      },
    },
  });

  const wanted = new Set<string>();

  for (const relay of relays) {
    if (!readyPaths.has(relay.liveStream.streamPath)) {
      // Keep the relay enabled. It can restart when the source becomes ready.
      if (!children.has(relay.id)) {
        await prisma.liveRelay.updateMany({
          where: { id: relay.id, enabled: true },
          data: { status: "IDLE", stoppedAt: null },
        });
      }
      continue;
    }

    wanted.add(relay.id);

    if (children.has(relay.id)) continue;

    if (relay.liveStream.visibility !== "PUBLIC") {
      await setRelayFailure(relay.id, "Private stream relaying is not enabled yet.");
      retryAfter.set(relay.id, Date.now() + RETRY_MAX_MS);
      continue;
    }

    if ((retryAfter.get(relay.id) || 0) > Date.now()) continue;

    try {
      const target = await getDestination(relay);
      await prisma.liveRelay.update({
        where: { id: relay.id },
        data: {
          status: "STARTING",
          attempts: { increment: 1 },
          lastError: null,
        },
      });
      startRelay(relay, target);
    } catch (error) {
      const safeMessage = error instanceof Error
        ? error.message.replace(/[^A-Z0-9_]/gi, "_").slice(0, 100)
        : "RELAY_CONFIGURATION_ERROR";

      await setRelayFailure(relay.id, safeMessage);
      retryAfter.set(
        relay.id,
        Date.now() + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(relay.attempts, 5)),
      );
    }
  }

  for (const id of children.keys()) {
    if (!wanted.has(id)) {
      await stopRelay(id);
      await prisma.liveRelay.updateMany({
        where: { id, status: { not: "STOPPED" } },
        data: { status: "STOPPED", stoppedAt: new Date() },
      });
    }
  }
}

export async function stopLiveRelays() {
  await Promise.all([...children.keys()].map(stopRelay));
}
