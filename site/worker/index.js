import { DurableObject } from "cloudflare:workers";
import { useStorage } from "./store.js";
import api from "./api.mjs";

// One object holds the whole shop: its database, uploaded videos and server code.
export class Shop extends DurableObject {
  constructor(ctx, env) { super(ctx, env); globalThis.TEST_ENV = env; useStorage(ctx.storage); }
  fetch(req) { return api(req, { ip: req.headers.get("cf-connecting-ip") || "0" }); }
}
// The page's own data is asked for again when the object is restarting (after an update, or a hiccup),
// and a visitor who is not logged in gets the last good copy rather than an error.
let lastCatalog = "";
export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const ask = () => env.SHOP.get(env.SHOP.idFromName("main"), { locationHint: "apac" }).fetch(req);
    if (req.method !== "GET") return ask();
    const plain = pathname === "/api/catalog" && !req.headers.get("cookie");
    for (let i = 0; ; i++) {
      let r, err;
      try { r = await ask(); } catch (e) { err = e; }
      if (r && r.status < 500) { if (plain) { const t = await r.text(); lastCatalog = t; return new Response(t, r); } return r; }
      if (i < 2) { await new Promise((k) => setTimeout(k, 200 * (i + 1))); continue; }
      console.error("shop unavailable", pathname, err?.message || r?.status);
      if (plain && lastCatalog) return new Response(lastCatalog, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      return r || new Response(JSON.stringify({ error: "Server కొంచెం busy గా ఉంది. మళ్లీ ప్రయత్నించండి.", code: "server" }), { status: 503, headers: { "content-type": "application/json; charset=utf-8", "retry-after": "5" } });
    }
  },
};
