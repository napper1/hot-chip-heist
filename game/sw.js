// Always tries the network first, so updates show up; the saved copy is for when that fails.
const CACHE = "game";
const PATIENCE = 3000;
const RETRY_AFTER = 20000;

// After one stall, saved copies are used straight away for a while.
let stalledAt = -Infinity;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(load(event));
});

async function load(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, { ignoreSearch: true });
  const fresh = fetch(request, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) await cache.put(new URL(request.url).pathname, response.clone());
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => null));
  if (Date.now() - stalledAt < RETRY_AFTER) return saved;
  let timer;
  const tooSlow = new Promise((resolve) => {
    timer = setTimeout(() => {
      stalledAt = Date.now();
      resolve(saved);
    }, PATIENCE);
  });
  return Promise.race([fresh.catch(() => saved), tooSlow]).finally(() => clearTimeout(timer));
}
