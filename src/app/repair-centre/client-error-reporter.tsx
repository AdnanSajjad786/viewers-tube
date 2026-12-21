"use client";

import { useEffect } from "react";

export function ClientErrorReporter() {
  useEffect(() => {
    const endpoint = "/api/repair-centre/client-incident";
    const reported = new Set<string>();

    const report = (kind: string, message: string) => {
      const clean = message.slice(0, 1800);
      const key = `${kind}:${clean}`;
      if (reported.has(key)) return;
      reported.add(key);
      if (reported.size > 100) reported.clear();

      void window.fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, message: clean }),
      }).then((response) => {
        if (!response.ok) {
          console.warn(`[client-incident] Report was rejected: HTTP ${response.status}`);
        }
      }).catch((error) => {
        console.warn("[client-incident] Report could not reach the server:", error);
      });
    };

    const onError = (event: ErrorEvent) => {
      report("browser-error", [
        event.message || "Browser error",
        event.filename ? new URL(event.filename, window.location.origin).pathname : "",
        event.lineno ? `line ${event.lineno}` : "",
      ].filter(Boolean).join(" | "));
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      report("unhandledrejection",
        reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason ?? "Unhandled promise rejection")
      );
    };

    const originalFetch = window.fetch.bind(window);
    const monitoredFetch: typeof window.fetch = async (input, init) => {
      let path = "";
      try {
        const rawUrl = input instanceof Request ? input.url : String(input);
        path = new URL(rawUrl, window.location.origin).pathname;
      } catch {
        path = "";
      }

      const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
      const signal = init?.signal || (input instanceof Request ? input.signal : undefined);
      const retryable = (method === "GET" || method === "HEAD") && path !== endpoint;
      const retryDelay = () => new Promise<void>(resolve => setTimeout(resolve, 350));

      let response: Response;
      try {
        response = await originalFetch(input, init);
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (!retryable || name === "AbortError" || signal?.aborted) {
          if (path !== endpoint && name !== "AbortError") {
            const message = error instanceof Error ? error.message : String(error);
            report("fetch-network", `Network request failed at ${path || "unknown request"}: ${message}`);
          }
          throw error;
        }

        await retryDelay();
        if (signal?.aborted) throw error;

        try {
          response = await originalFetch(input, init);
        } catch (retryError) {
          const retryName = retryError instanceof Error ? retryError.name : "";
          if (retryName !== "AbortError") {
            const message = retryError instanceof Error ? retryError.message : String(retryError);
            report("fetch-network", `Network request failed after retry at ${path || "unknown request"}: ${message}`);
          }
          throw retryError;
        }
      }

      if (path !== endpoint && response.status >= 500 && retryable && !signal?.aborted) {
        await retryDelay();
        if (!signal?.aborted) {
          try {
            response = await originalFetch(input, init);
          } catch (retryError) {
            const retryName = retryError instanceof Error ? retryError.name : "";
            if (retryName !== "AbortError") {
              const message = retryError instanceof Error ? retryError.message : String(retryError);
              report("fetch-network", `Network request failed after retry at ${path || "unknown request"}: ${message}`);
            }
            throw retryError;
          }
        }
      }

      if (path !== endpoint && response.status >= 500) {
        report("fetch-http", `HTTP ${response.status} from ${path || "unknown request"} after retry where applicable`);
      }
      return response;
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.fetch = monitoredFetch;

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      if (window.fetch === monitoredFetch) window.fetch = originalFetch;
    };
  }, []);

  return null;
}
