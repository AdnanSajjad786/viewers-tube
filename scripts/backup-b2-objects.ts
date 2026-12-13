import { loadEnvConfig } from "@next/env";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../src/generated/prisma-node/client";
import { createB2Client } from "../src/lib/b2-client";
import {
  ListObjectsV2Command,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  mkdir, rename, rm, stat, writeFile,
} from "node:fs/promises";
import { statfsSync } from "node:fs";
import { resolve, dirname, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

async function main() {
  loadEnvConfig(process.cwd());

  const destination = resolve(process.argv[2] || "");
  if (!process.argv[2] || !destination.startsWith(
    "/home/adnan/viewers-tube/backups/complete-restore-"
  )) {
    throw new Error("Invalid B2 backup destination.");
  }

  if (!process.env.DATABASE_URL ||
      !process.env.STORAGE_CREDENTIALS_ENCRYPTION_KEY) {
    throw new Error("Required database or storage encryption configuration missing.");
  }

  await mkdir(destination, { recursive: true, mode: 0o700 });

  const prisma = new PrismaClient({
    adapter: new PrismaNeon({
      connectionString: process.env.DATABASE_URL,
    }),
  });

  type BackupObjectRecord = {
    connectionId: string;
    bucket: string;
    key: string;
    size: number;
    etag: string | null;
    lastModified: string | null;
    status: string;
    sha256?: string;
    error?: string;
  };

  type BackupConnectionSummary = {
    id: string;
    label: string | null;
    bucket: string;
    status: string;
    result: string;
    error?: string;
  };

  const records: BackupObjectRecord[] = [];
  const connectionsResult: BackupConnectionSummary[] = [];

  const saveManifest = async (status: string) => {
    const temporary = resolve(destination, "manifest.json.tmp");
    await writeFile(temporary, JSON.stringify({
      generatedAt: new Date().toISOString(),
      status,
      connectionCount: connectionsResult.length,
      objectCount: records.length,
      totalBytes: records.reduce((n, x) => n + BigInt(x.size || 0), BigInt(0)).toString(),
      connections: connectionsResult,
      objects: records,
    }, null, 2), { mode: 0o600 });
    await rename(temporary, resolve(destination, "manifest.json"));
  };

  try {
    const connections = await prisma.storageConnection.findMany({
      where: { provider: "BACKBLAZE_B2" },
      select: {
        id: true, label: true, status: true, region: true,
        bucketName: true, endpoint: true, keyId: true,
        encryptedApplicationKey: true,
      },
    });

    for (const connection of connections) {
      const info: BackupConnectionSummary = {
        id: connection.id,
        label: connection.label,
        bucket: connection.bucketName,
        status: connection.status,
        result: "PENDING",
      };
      connectionsResult.push(info);

      if (connection.status !== "VERIFIED") {
        info.result = "SKIPPED — CONNECTION NOT VERIFIED";
        continue;
      }

      const client = createB2Client(connection);

      try {
        let token: string | undefined;
        do {
          const page = await client.send(new ListObjectsV2Command({
            Bucket: connection.bucketName,
            MaxKeys: 1000,
            ContinuationToken: token,
          }));

          for (const item of page.Contents ?? []) {
            if (!item.Key) continue;
            records.push({
              connectionId: connection.id,
              bucket: connection.bucketName,
              key: item.Key,
              size: item.Size ?? 0,
              etag: item.ETag ?? null,
              lastModified: item.LastModified?.toISOString() ?? null,
              status: "PENDING",
            });
          }

          token = page.IsTruncated ? page.NextContinuationToken : undefined;
          if (page.IsTruncated && !token) {
            throw new Error("Incomplete B2 listing pagination.");
          }
        } while (token);

        info.result = "LISTED";
      } catch (error) {
        info.result = "LIST FAILED";
        info.error = error instanceof Error ? error.message : "Unknown listing error";
      } finally {
        client.destroy();
      }
    }

    const totalBytes = records.reduce(
      (sum, item) => sum + BigInt(item.size), BigInt(0)
    );

    const available = BigInt(statfsSync(destination).bavail) *
      BigInt(statfsSync(destination).bsize);

    if (available < totalBytes) {
      throw new Error("Insufficient disk space for the B2 inventory.");
    }

    await saveManifest("IN_PROGRESS");

    for (const item of records) {
      const connection = connections.find(
        c => c.id === item.connectionId
      );
      if (!connection) {
        item.status = "FAILED";
        item.error = "Connection record unavailable.";
        await saveManifest("IN_PROGRESS");
        continue;
      }

      try {
        const segments = item.key.split("/");
        if (
          item.key.startsWith("/") ||
          segments.some((part: string) => part === "." || part === "..")
        ) throw new Error("Unsafe B2 object path.");

        const bucketDir = resolve(destination, `${item.bucket}--${item.connectionId}`);
        const output = resolve(bucketDir, ...segments);

        if (!output.startsWith(bucketDir + sep)) {
          throw new Error("Object path escaped backup directory.");
        }

        await mkdir(dirname(output), { recursive: true, mode: 0o700 });

        const temporary = `${output}.partial-${process.pid}`;
        let lastError: unknown;
        let downloaded = false;

        for (let attempt = 1; attempt <= 4; attempt++) {
          const client = createB2Client(connection);

          try {
            await rm(temporary, { force: true });

            // A fresh client and GetObject request are used for every attempt.
            const response = await client.send(new GetObjectCommand({
              Bucket: item.bucket,
              Key: item.key,
            }));

            if (!response.Body) throw new Error("Empty B2 download response.");

            const hash = createHash("sha256");
            const meter = new Transform({
              transform(chunk, _encoding, callback) {
                hash.update(chunk);
                callback(null, chunk);
              },
            });

            await pipeline(
              response.Body as Readable,
              meter,
              createWriteStream(temporary, { flags: "wx", mode: 0o600 })
            );

            const file = await stat(temporary);

            if (file.size !== item.size ||
                (response.ContentLength != null &&
                 file.size !== response.ContentLength)) {
              throw new Error("Downloaded object size verification failed.");
            }

            await rename(temporary, output);
            item.sha256 = hash.digest("hex");
            item.status = "VERIFIED";
            delete item.error;
            downloaded = true;
            break;
          } catch (error) {
            lastError = error;
            await rm(temporary, { force: true }).catch(() => {});

            const e = error as {
              name?: string;
              code?: string;
              Code?: string;
              message?: string;
              $metadata?: { httpStatusCode?: number };
            };
            const httpStatus = e.$metadata?.httpStatusCode;
            const errorText = `${e.name ?? ""} ${e.code ?? ""} ${e.Code ?? ""} ${e.message ?? ""}`;

            const retryable =
              httpStatus === 408 ||
              httpStatus === 429 ||
              (httpStatus !== undefined && httpStatus >= 500) ||
              /abort|timeout|ECONNRESET|ETIMEDOUT|EPIPE|socket|network|connection reset|streaming request/i.test(errorText);

            if (!retryable || attempt === 4) break;

            console.warn(
              `Transient B2 download error; retry ${attempt + 1}/4 after backoff.`
            );
            await new Promise(resolve =>
              setTimeout(resolve, 1000 * (2 ** (attempt - 1)))
            );
          } finally {
            client.destroy();
          }
        }

        if (!downloaded) {
          throw lastError instanceof Error
            ? lastError
            : new Error("B2 download failed after retry attempts.");
        }
      } catch (error) {
        item.status = "FAILED";
        item.error = error instanceof Error ? error.message : "Unknown download error";
      }

      await saveManifest("IN_PROGRESS");
    }

    const complete =
      connectionsResult.length > 0 &&
      connectionsResult.every(c => c.result === "LISTED") &&
      records.every(x => x.status === "VERIFIED");

    await saveManifest(complete ? "COMPLETE" : "PARTIAL — REVIEW REQUIRED");

    console.log(`B2 connections: ${connectionsResult.length}`);
    console.log(`B2 objects: ${records.length}`);
    console.log(`B2 bytes: ${totalBytes}`);
    console.log(`Verified: ${records.filter(x => x.status === "VERIFIED").length}`);
    console.log(`Failed: ${records.filter(x => x.status === "FAILED").length}`);
    console.log(`Manifest: ${resolve(destination, "manifest.json")}`);
    console.log(complete ? "B2 BACKUP COMPLETE" : "B2 BACKUP PARTIAL");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error("B2 BACKUP ERROR:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
