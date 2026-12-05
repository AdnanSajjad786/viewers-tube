// OpenNext generates this handler during the Cloudflare build.
import handler from "./.open-next/worker.js";

type WorkerEnv = {
  UPLOAD_CLEANUP_SECRET?: string;
  SCHEDULED_PUBLISH_SECRET?: string;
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

const worker = {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    return openNext.fetch(request, env, ctx);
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
