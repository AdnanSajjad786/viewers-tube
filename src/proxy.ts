import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  // Remove contact-form data submitted through a URL before rendering the page.
  if (request.method === "GET" && request.nextUrl.pathname === "/contact") {
    const cleanUrl = request.nextUrl.clone();
    const sensitiveKeys = ["email", "message", "name", "subject", "website"];
    let removed = false;

    for (const key of sensitiveKeys) {
      if (cleanUrl.searchParams.has(key)) {
        cleanUrl.searchParams.delete(key);
        removed = true;
      }
    }

    if (removed) {
      return NextResponse.redirect(cleanUrl, 303);
    }
  }

  const nonce = btoa(crypto.randomUUID());
  const isDevelopment = process.env.NODE_ENV !== "production";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' https: wss: blob: data:${isDevelopment ? " ws:" : ""}`,
    "media-src 'self' data: blob: https:",
    "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ];

  if (!isDevelopment) directives.push("upgrade-insecure-requests");

  const csp = directives.join("; ");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
