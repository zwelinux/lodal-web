/* Lodal service worker. It does one small thing: when a page cannot be loaded because the phone is offline,
   it shows a friendly page instead of the browser's error. Everything else goes straight to the network,
   so nobody is ever shown an old copy of their planner. */
const CACHE = "lodal-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (r.method !== "GET" || r.mode !== "navigate") return; // not a page: leave it alone
  event.respondWith(fetch(r).catch(() => caches.match(OFFLINE).then((page) => page || Response.error())));
});
