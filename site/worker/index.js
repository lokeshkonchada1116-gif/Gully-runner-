import { DurableObject } from "cloudflare:workers";
import { useStorage } from "./store.js";
import api from "./api.mjs";

// One object holds the whole shop: its database, uploaded videos and server code.
export class Shop extends DurableObject {
  constructor(ctx, env) { super(ctx, env); globalThis.TEST_ENV = env; useStorage(ctx.storage); }
  fetch(req) { return api(req, { ip: req.headers.get("cf-connecting-ip") || "0" }); }
}
export default {
  fetch(req, env) {
    if (!new URL(req.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    return env.SHOP.get(env.SHOP.idFromName("main"), { locationHint: "apac" }).fetch(req);
  },
};
