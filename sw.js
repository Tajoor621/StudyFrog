const cacheName = "study-frog-web-v7";
const shell = [
  "__CHUNKS__",
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "manifest.json",
  "sample.jpg",
  "result.png",
  "branding/studyfrog-icon-192.png",
  "branding/studyfrog-icon-512.png",
  "study.html",
  "web/styles.css",
  "web/app.js",
  "web/science.mjs",
  "web/local-engine/ui.js",
  "web/local-engine/learning.js",
  "manifest.webmanifest",
  "content/study-catalog.json",
];
const urls = new Set(shell.map((p) => new URL(p, self.location.href).href));
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(shell))
      .then(() => self.skipWaiting()),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("study-frog-web-") && k !== cacheName)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
self.onfetch = (e) => {
  if (e.request.method === "GET" && urls.has(e.request.url))
    e.respondWith(
      caches
        .open(cacheName)
        .then(async (c) => (await c.match(e.request)) || fetch(e.request)),
    );
};
