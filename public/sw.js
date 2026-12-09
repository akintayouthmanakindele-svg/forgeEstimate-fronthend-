const CACHE_NAME = "forgeestimate-v10";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Bebas+Neue&family=JetBrains+Mono:wght@400;600;700&display=swap"
];

// Install — cache static assets
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log("ForgeEstimate PWA: Caching assets");
      return cache.addAll(STATIC_ASSETS).catch(err => console.warn("Cache error:", err));
    })
  );
  self.skipWaiting();
});

// Activate — clear old caches
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch — network first, fallback to cache
self.addEventListener("fetch", event => {
  // Never intercept Anthropic API or Paystack (always need live network)
  if (
    event.request.url.includes("anthropic.com") ||
    event.request.url.includes("paystack") ||
    event.request.url.includes("mongodb-api.com")
  ) return;

  event.respondWith(
    fetch(event.request)
      .then(response => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
