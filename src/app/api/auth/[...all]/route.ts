import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

const handlers = toNextJsHandler(auth);

export const GET = handlers.GET;

export async function POST(request: Request) {
  try {
    const response = await handlers.POST(request as never);

    if (response.status >= 500) {
      let body = "";
      try {
        body = await response.clone().text();
      } catch {
        body = "[body unavailable]";
      }

      console.error("[AUTH_HTTP_ERROR]", {
        status: response.status,
        body: body.slice(0, 2000),
      });
    }

    return response;
  } catch (error) {
    const e = error instanceof Error ? error : new Error(String(error));
    console.error("[AUTH_ROUTE_EXCEPTION]", {
      name: e.name,
      message: e.message,
      stack: (e.stack || "").slice(0, 3000),
    });
    return Response.json({ error: "AUTH_INTERNAL_ERROR" }, { status: 500 });
  }
}
