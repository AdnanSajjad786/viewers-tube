/* Viewers Tube: update-aware, network-first service worker.
   No application asset caching: avoids stale HTML, API responses and media. */
const VT_SW_VERSION = "viewers-tube-sw-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  if (event.data === "VT_SKIP_WAITING") {
    self.skipWaiting();
  }
});
