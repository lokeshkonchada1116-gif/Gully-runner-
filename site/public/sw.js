// Keeps a copy of the page on the phone, so it still opens when the internet or the server is down.
// Always asks the network first; the copy is used only when that fails or takes too long.
const PAGE = "loki-page-1", PICS = "loki-pics-1", CORE = ["/", "/style.css", "/text.js", "/theme.js", "/ring.js", "/app.js", "/logo.jpg", "/short.jpg"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(PAGE).then((c) => Promise.allSettled(CORE.map((u) => c.add(u))))); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== PAGE && k !== PICS).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const keep = async (name, key, r, max) => { const c = await caches.open(name); await c.put(key, r); if (max) { const k = await c.keys(); if (k.length > max) await c.delete(k[0]); } };
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url), p = u.pathname;
  if (e.request.method !== "GET" || u.origin !== location.origin || p.startsWith("/admin") || p === "/sw.js" || e.request.headers.has("range")) return;
  if (/^\/api\/thumb\//.test(p) || p.startsWith("/fonts/")) {   // these never change under the same address
    e.respondWith(caches.match(p).then((hit) => hit || fetch(e.request).then((r) => { if (r.status === 200) e.waitUntil(keep(PICS, p, r.clone(), 90).catch(() => {})); return r; })));
    return;
  }
  if (p.startsWith("/api/")) return;
  const live = fetch(e.request).then((r) => { if (r.status === 200) e.waitUntil(keep(PAGE, p, r.clone()).catch(() => {})); return r; });
  e.respondWith((async () => {
    const hit = await caches.match(p, { cacheName: PAGE });
    if (!hit) return live;
    const r = await Promise.race([live.catch(() => null), new Promise((k) => setTimeout(k, 6000, null))]);
    return r && r.status < 500 ? r : hit;
  })());
});
