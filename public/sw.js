// Minimal, safe Service Worker for MarcFlow PWA installability.
// Never caches /api/* or dynamic authenticated HTML pages so realtime data & auth stay fresh.

self.addEventListener("install", (event) => {
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
    // Pass-through network fetch (keeps PWA installable without stale auth/session cache issues)
    if (event.request.method !== "GET") return;
    const url = new URL(event.request.url);
    if (url.pathname.startsWith("/api/")) return;
});
