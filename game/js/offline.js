// Saves everything the first visit loaded, before the service worker was there to do it.
async function saveLoadedFiles() {
  const here = new URL("./", location.href).href;
  const loaded = performance.getEntriesByType("resource").map(({ name }) => name);
  const cache = await caches.open("game");
  await cache.addAll([...new Set([here, ...loaded.filter((url) => url.startsWith(here))])]);
}

export async function keepForOffline() {
  if (!navigator.serviceWorker) return;
  const isFirstVisit = !navigator.serviceWorker.controller;
  await navigator.serviceWorker.register("sw.js");
  if (isFirstVisit) await saveLoadedFiles();
}
