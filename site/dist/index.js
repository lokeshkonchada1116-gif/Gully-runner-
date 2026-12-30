var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/index.js
import { DurableObject } from "cloudflare:workers";

// worker/store.js
var sql;
var CHUNK = 18e5;
function useStorage(storage) {
  sql = storage.sql;
  sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT NOT NULL, i INTEGER NOT NULL, v BLOB, PRIMARY KEY (k, i)) WITHOUT ROWID");
}
__name(useStorage, "useStorage");
function getStore({ name }) {
  const key = /* @__PURE__ */ __name((k) => name + ":" + k, "key");
  const has = /* @__PURE__ */ __name((k) => sql.exec("SELECT 1 FROM kv WHERE k = ? AND i = 0", key(k)).toArray().length > 0, "has");
  return {
    async get(k, { type } = {}) {
      const rows = sql.exec("SELECT v FROM kv WHERE k = ? ORDER BY i", key(k)).toArray();
      if (!rows.length) return null;
      let buf = rows[0].v;
      if (rows.length > 1) {
        const all = new Uint8Array(rows.reduce((n, r) => n + r.v.byteLength, 0));
        let at = 0;
        for (const r of rows) {
          all.set(new Uint8Array(r.v), at);
          at += r.v.byteLength;
        }
        buf = all.buffer;
      }
      if (type === "arrayBuffer") return buf;
      const text = new TextDecoder().decode(buf);
      return type === "json" ? JSON.parse(text) : text;
    },
    async set(k, value, { onlyIfNew } = {}) {
      const buf = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
      if (onlyIfNew && has(k)) return { modified: false };
      sql.exec("DELETE FROM kv WHERE k = ?", key(k));
      for (let i = 0; i === 0 || i * CHUNK < buf.length; i++) sql.exec("INSERT INTO kv (k, i, v) VALUES (?, ?, ?)", key(k), i, buf.slice(i * CHUNK, (i + 1) * CHUNK).buffer);
      return { modified: true };
    },
    setJSON(k, value, o) {
      return this.set(k, JSON.stringify(value), o);
    },
    async delete(k) {
      sql.exec("DELETE FROM kv WHERE k = ?", key(k));
    },
    async list({ prefix = "" } = {}) {
      const p = key(prefix);
      return { blobs: sql.exec("SELECT k FROM kv WHERE k >= ? AND k < ? AND i = 0 ORDER BY k", p, p + "\uFFFF").toArray().map((r) => ({ key: r.k.slice(name.length + 1) })) };
    }
  };
}
__name(getStore, "getStore");

// worker/api.mjs
import crypto2 from "node:crypto";

// worker/mail.js
import { connect } from "cloudflare:sockets";
var b64 = /* @__PURE__ */ __name((s) => {
  const a = typeof s === "string" ? new TextEncoder().encode(s) : s;
  let o = "";
  for (const c of a) o += String.fromCharCode(c);
  return btoa(o);
}, "b64");
var word = /* @__PURE__ */ __name((s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`, "word");
var line = /* @__PURE__ */ __name((s) => String(s).replace(/[\r\n]+/g, " "), "line");
var body = /* @__PURE__ */ __name((type, s) => `Content-Type: ${type}; charset=utf-8\r
Content-Transfer-Encoding: base64\r
\r
${b64(s).replace(/.{76}/g, "$&\r\n")}\r
`, "body");
var mail_default = {
  createTransport: /* @__PURE__ */ __name(({ host, port, secure, auth }) => ({
    async sendMail({ from, to, subject, text, html }) {
      const sock = connect({ hostname: host, port }, { secureTransport: secure ? "on" : "off", allowHalfOpen: false });
      const rd = sock.readable.getReader(), wr = sock.writable.getWriter(), enc = new TextEncoder(), dec = new TextDecoder();
      let buf = "", early = true, clock;
      const work = (async () => {
        const reply = /* @__PURE__ */ __name(async (ok) => {
          for (; ; ) {
            const m = /^(?:\d{3}-[^\n]*\n)*(\d{3}) [^\n]*\n/.exec(buf);
            if (m) {
              buf = buf.slice(m[0].length);
              if (m[1][0] !== ok) throw Object.assign(new Error("SMTP " + m[1]), { code: "SMTP" + m[1] });
              return;
            }
            const { value, done } = await rd.read();
            if (done) throw Object.assign(new Error("SMTP closed"), { code: "ECLOSED" });
            buf += dec.decode(value, { stream: true });
          }
        }, "reply");
        const say = /* @__PURE__ */ __name(async (s, ok) => {
          await wr.write(enc.encode(s + "\r\n"));
          await reply(ok);
        }, "say");
        await reply("2");
        await say("EHLO loki-explains", "2");
        if (auth) await say("AUTH PLAIN " + b64(`\0${auth.user}\0${auth.pass}`), "2");
        await say(`MAIL FROM:<${line(from.address)}>`, "2");
        await say(`RCPT TO:<${line(to)}>`, "2");
        await say("DATA", "3");
        early = false;
        const edge = "b" + crypto.randomUUID().replaceAll("-", ""), id = `${crypto.randomUUID()}@${from.address.split("@")[1]}`;
        const head = `From: ${word(line(from.name)).includes("=?") ? word(line(from.name)) : `"${line(from.name).replace(/["\\]/g, "")}"`} <${from.address}>\r
To: <${line(to)}>\r
Subject: ${word(line(subject))}\r
Date: ${(/* @__PURE__ */ new Date()).toUTCString().replace("GMT", "+0000")}\r
Message-ID: <${id}>\r
MIME-Version: 1.0\r
`;
        await say(head + (html ? `Content-Type: multipart/alternative; boundary="${edge}"\r
\r
--${edge}\r
${body("text/plain", text)}--${edge}\r
${body("text/html", html)}--${edge}--\r
` : body("text/plain", text)) + ".", "2");
        await wr.write(enc.encode("QUIT\r\n")).catch(() => {
        });
      })();
      try {
        await Promise.race([work, new Promise((_, no) => clock = setTimeout(() => no(Object.assign(new Error("SMTP timeout"), { code: "ETIMEOUT" })), 15e3))]);
      } catch (e) {
        if (early && !/^SMTP5/.test(e.code)) e.early = true;
        throw e;
      } finally {
        clearTimeout(clock);
        work.catch(() => {
        });
        sock.close().catch(() => {
        });
      }
    }
  }), "createTransport")
};

// worker/setup-hash.mjs
var setup_hash_default = "85e13eba4cd3709b59a31587ae688efd8133f4264dea02b9ff16a15490da29ba";

// worker/push.js
var te = new TextEncoder();
var S = /* @__PURE__ */ __name(() => crypto.subtle, "S");
var EC = { name: "ECDH", namedCurve: "P-256" };
var SIG = { name: "ECDSA", namedCurve: "P-256" };
var b64u = /* @__PURE__ */ __name((u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64u");
var un = /* @__PURE__ */ __name((s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), "un");
var cat = /* @__PURE__ */ __name((...a) => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of a) {
    o.set(x, i);
    i += x.length;
  }
  return o;
}, "cat");
async function newKeys() {
  const k = await S().generateKey(SIG, true, ["sign", "verify"]);
  return { jwk: await S().exportKey("jwk", k.privateKey), pub: b64u(await S().exportKey("raw", k.publicKey)) };
}
__name(newKeys, "newKeys");
var hkdf = /* @__PURE__ */ __name(async (salt, ikm, info, n) => new Uint8Array(await S().deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await S().importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8)), "hkdf");
async function seal(sub, text) {
  const ua = un(sub.p256dh), auth = un(sub.auth), mine = await S().generateKey(EC, true, ["deriveBits"]), pub2 = new Uint8Array(await S().exportKey("raw", mine.publicKey));
  const shared = new Uint8Array(await S().deriveBits({ name: "ECDH", public: await S().importKey("raw", ua, EC, false, []) }, mine.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(te.encode("WebPush: info\0"), ua, pub2), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await S().importKey("raw", await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const ct = new Uint8Array(await S().encrypt({ name: "AES-GCM", iv }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, pub2.length]), pub2, ct);
}
__name(seal, "seal");
async function push(sub, msg, keys, site) {
  const part = /* @__PURE__ */ __name((o) => b64u(te.encode(JSON.stringify(o))), "part");
  const head = part({ typ: "JWT", alg: "ES256" }) + "." + part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: site });
  const sig = await S().sign({ name: "ECDSA", hash: "SHA-256" }, await S().importKey("jwk", keys.jwk, SIG, false, ["sign"]), te.encode(head));
  const r = await fetch(sub.endpoint, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(8e3),
    body: await seal(sub, JSON.stringify(msg)),
    headers: { authorization: `vapid t=${head}.${b64u(sig)}, k=${keys.pub}`, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "high" }
  });
  await r.body?.cancel();
  return r.status;
}
__name(push, "push");

// worker/api.mjs
var PART = 4 * 1024 * 1024;
var DAY = 864e5;
var env = /* @__PURE__ */ __name((k) => globalThis.TEST_ENV?.[k], "env");
var db = /* @__PURE__ */ __name(() => getStore({ name: "loki", consistency: "strong" }), "db");
var media = /* @__PURE__ */ __name(() => getStore({ name: "loki-media", consistency: "strong" }), "media");
var Fail = class extends Error {
  static {
    __name(this, "Fail");
  }
  constructor(status, code, msg) {
    super(msg);
    this.status = status;
    this.code = code;
  }
};
var json = /* @__PURE__ */ __name((o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } }), "json");
var get = /* @__PURE__ */ __name((k) => db().get(k, { type: "json" }), "get");
var sha = /* @__PURE__ */ __name((s) => crypto2.createHash("sha256").update(s).digest("hex"), "sha");
var eh = /* @__PURE__ */ __name((email) => sha(email).slice(0, 40), "eh");
var same = /* @__PURE__ */ __name((a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto2.timingSafeEqual(x, y);
}, "same");
var rid = /* @__PURE__ */ __name(() => crypto2.randomBytes(8).toString("hex"), "rid");
var secretCache;
async function secret() {
  if (secretCache) return secretCache;
  await db().set("secret", crypto2.randomBytes(32).toString("hex"), { onlyIfNew: true });
  return secretCache = await db().get("secret");
}
__name(secret, "secret");
var mac = /* @__PURE__ */ __name(async (s) => crypto2.createHmac("sha256", await secret()).update(s).digest("base64url"), "mac");
async function sign(o) {
  const p = Buffer.from(JSON.stringify(o)).toString("base64url");
  return p + "." + await mac(p);
}
__name(sign, "sign");
async function unsign(t, kind) {
  const [p, m] = String(t || "").split(".");
  if (!p || !m || !same(m, await mac(p))) return null;
  const o = JSON.parse(Buffer.from(p, "base64url").toString());
  return o.k === kind && o.x > Date.now() ? o : null;
}
__name(unsign, "unsign");
async function takeSlot(prefix, max) {
  const { blobs } = await db().list({ prefix: prefix + "/" });
  for (let i = blobs.length; i < max; i++) {
    const { modified } = await db().set(`${prefix}/${i}`, "1", { onlyIfNew: true });
    if (modified) return true;
  }
  return false;
}
__name(takeSlot, "takeSlot");
async function limit(kind, who, max, windowMs) {
  const ok = await takeSlot(`rl/${kind}/${sha(who).slice(0, 24)}/${Math.floor(Date.now() / windowMs)}`, max);
  if (!ok) throw new Fail(429, "slow", "\u0C1A\u0C3E\u0C32\u0C3E\u0C38\u0C3E\u0C30\u0C4D\u0C32\u0C41 \u0C2A\u0C4D\u0C30\u0C2F\u0C24\u0C4D\u0C28\u0C3F\u0C02\u0C1A\u0C3E\u0C30\u0C41. \u0C15\u0C4A\u0C02\u0C24\u0C38\u0C47\u0C2A\u0C41 \u0C06\u0C17\u0C3F \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C1A\u0C47\u0C2F\u0C02\u0C21\u0C3F.");
}
__name(limit, "limit");
var scrypt = /* @__PURE__ */ __name((pw, salt) => new Promise((r, j) => crypto2.scrypt(pw, salt, 64, (e, k) => e ? j(e) : r(k.toString("hex")))), "scrypt");
async function hashPw(pw) {
  const salt = rid() + rid();
  return { salt, hash: await scrypt(pw, salt), v: rid() };
}
__name(hashPw, "hashPw");
var checkPw = /* @__PURE__ */ __name(async (u, pw) => same(u.hash, await scrypt(pw, u.salt)), "checkPw");
function goodPw(pw) {
  if (typeof pw !== "string" || pw.length < 8 || pw.length > 200) throw new Fail(400, "pw", "Password \u0C15\u0C28\u0C40\u0C38\u0C02 8 \u0C05\u0C15\u0C4D\u0C37\u0C30\u0C3E\u0C32\u0C41 \u0C09\u0C02\u0C21\u0C3E\u0C32\u0C3F.");
  return pw;
}
__name(goodPw, "goodPw");
function goodAdminPw(pw) {
  if (typeof pw !== "string" || pw.length < 8 || pw.length > 200) throw new Fail(400, "pw", "Kotha password kaneesam 8 aksharalu undali.");
  return pw;
}
__name(goodAdminPw, "goodAdminPw");
function goodEmail(e) {
  e = String(e || "").trim().toLowerCase();
  if (e.length > 200 || !/^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[a-z]{2,}$/.test(e)) throw new Fail(400, "email", "Email \u0C38\u0C30\u0C3F\u0C17\u0C4D\u0C17\u0C3E \u0C32\u0C47\u0C26\u0C41. \u0C12\u0C15\u0C38\u0C3E\u0C30\u0C3F \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F.");
  return e;
}
__name(goodEmail, "goodEmail");
var cookie = /* @__PURE__ */ __name((name, val, age) => `${name}=${val}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`, "cookie");
function readCookie(req, name) {
  for (const c of (req.headers.get("cookie") || "").split(/;\s*/)) if (c.startsWith(name + "=")) return c.slice(name.length + 1);
}
__name(readCookie, "readCookie");
var MAX_DEVICES = 2;
var devKey = /* @__PURE__ */ __name((email, n) => `dev/${eh(email)}/${n}`, "devKey");
function deviceName(ua = "") {
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android phone" : /Windows/.test(ua) ? "Windows computer" : /Mac OS/.test(ua) ? "Mac" : "Device";
  const br = /Instagram/.test(ua) ? "Instagram" : /FBAN|FBAV/.test(ua) ? "Facebook" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Edg/.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  return `${os}, ${br}`;
}
__name(deviceName, "deviceName");
var devices = /* @__PURE__ */ __name(async (email) => (await Promise.all([...Array(MAX_DEVICES).keys()].map(async (n) => {
  const d = await get(devKey(email, n));
  return d && { slot: n, ...d };
}))).filter(Boolean), "devices");
async function claimDevice(email, req) {
  const old = await unsign(readCookie(req, "s"), "s"), id = old ? old.d : rid(), list2 = await devices(email);
  let slot = list2.find((d) => d.id === id)?.slot;
  if (slot === void 0) {
    if (list2.length >= MAX_DEVICES) return null;
    if (!await takeSlot(`devnew/${eh(email)}/${Math.floor(Date.now() / (30 * DAY))}`, 8)) throw new Fail(429, "swaps", "\u0C08 \u0C28\u0C46\u0C32\u0C32\u0C4B \u0C1A\u0C3E\u0C32\u0C3E devices \u0C2E\u0C3E\u0C30\u0C4D\u0C1A\u0C3E\u0C30\u0C41. \u0C2E\u0C2E\u0C4D\u0C2E\u0C32\u0C4D\u0C28\u0C3F \u0C38\u0C02\u0C2A\u0C4D\u0C30\u0C26\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F.");
    for (let n = 0; n < MAX_DEVICES && slot === void 0; n++)
      if ((await db().setJSON(devKey(email, n), { id, name: deviceName(req.headers.get("user-agent") || ""), at: Date.now() }, { onlyIfNew: true })).modified) slot = n;
    if (slot === void 0) return null;
  }
  return json({ ok: true }, 200, await seat({ e: email, n: slot, d: id }));
}
__name(claimDevice, "claimDevice");
var seat = /* @__PURE__ */ __name(async (o) => ({ "set-cookie": cookie("s", await sign({ k: "s", ...o, x: Date.now() + 390 * DAY }), 390 * 86400) }), "seat");
async function me(req) {
  const o = await unsign(readCookie(req, "s"), "s");
  if (!o?.e) return null;
  const d = await get(devKey(o.e, o.n));
  return d && d.id === o.d ? { email: o.e, slot: o.n, device: o.d } : null;
}
__name(me, "me");
var loginOr = /* @__PURE__ */ __name(async (email, req) => await claimDevice(email, req) || json({ full: true, devices: (await devices(email)).map(({ slot, name, at }) => ({ slot, name, at })), ticket: await sign({ k: "t", e: email, n: rid(), x: Date.now() + 15 * 6e4 }) }), "loginOr");
async function isAdmin(req) {
  const o = await unsign(readCookie(req, "a"), "a");
  if (!o) return false;
  const a = await get("admin");
  return !!a && a.v === o.v;
}
__name(isAdmin, "isAdmin");
async function adminSession(v) {
  return { "set-cookie": cookie("a", await sign({ k: "a", v, x: Date.now() + 30 * DAY }), 30 * 86400) };
}
__name(adminSession, "adminSession");
var PAGES = { "refund": "\u0C15\u0C3F\u0C02\u0C26\u0C3F \u0C38\u0C02\u0C26\u0C30\u0C4D\u0C2D\u0C3E\u0C32\u0C4D\u0C32\u0C4B payment \u0C1A\u0C47\u0C38\u0C3F\u0C28 7 \u0C30\u0C4B\u0C1C\u0C41\u0C32\u0C4D\u0C32\u0C4B \u0C2E\u0C3E\u0C15\u0C41 message \u0C1A\u0C47\u0C2F\u0C02\u0C21\u0C3F (Contact page \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F):\n1. \u0C12\u0C15\u0C47 season \u0C15\u0C3F \u0C30\u0C46\u0C02\u0C21\u0C41\u0C38\u0C3E\u0C30\u0C4D\u0C32\u0C41 payment \u0C05\u0C2F\u0C3F\u0C24\u0C47\n2. Payment \u0C05\u0C2F\u0C3F\u0C28\u0C3E videos open \u0C15\u0C3E\u0C15\u0C2A\u0C4B\u0C24\u0C47, \u0C2E\u0C47\u0C02 \u0C15\u0C42\u0C21\u0C3E \u0C38\u0C30\u0C3F\u0C1A\u0C47\u0C2F\u0C32\u0C47\u0C15\u0C2A\u0C4B\u0C24\u0C47\n\n\u0C35\u0C3F\u0C35\u0C30\u0C3E\u0C32\u0C41 \u0C1A\u0C42\u0C38\u0C3F, \u0C2E\u0C40\u0C30\u0C41 payment \u0C1A\u0C47\u0C38\u0C3F\u0C28 account \u0C15\u0C47 \u0C21\u0C2C\u0C4D\u0C2C\u0C41 \u0C24\u0C3F\u0C30\u0C3F\u0C17\u0C3F \u0C2A\u0C02\u0C2A\u0C3F\u0C38\u0C4D\u0C24\u0C3E\u0C02. Bank \u0C28\u0C3F \u0C2C\u0C1F\u0C4D\u0C1F\u0C3F \u0C21\u0C2C\u0C4D\u0C2C\u0C41 \u0C30\u0C3E\u0C35\u0C21\u0C3E\u0C28\u0C3F\u0C15\u0C3F 5 \u0C28\u0C41\u0C02\u0C1A\u0C3F 7 \u0C2A\u0C28\u0C3F \u0C26\u0C3F\u0C28\u0C3E\u0C32\u0C41 \u0C2A\u0C1F\u0C4D\u0C1F\u0C35\u0C1A\u0C4D\u0C1A\u0C41.\n\n\u0C07\u0C26\u0C3F digital course. Videos open \u0C05\u0C2F\u0C4D\u0C2F\u0C3E\u0C15, \u0C28\u0C1A\u0C4D\u0C1A\u0C32\u0C47\u0C26\u0C28\u0C3F refund \u0C07\u0C35\u0C4D\u0C35\u0C32\u0C47\u0C2E\u0C41.\n\nRefund within 7 days if you were charged twice, or if the videos do not open and we cannot fix it. No refund after the videos have opened.", "about": "\u0C28\u0C47\u0C28\u0C41 Lokesh Konchada. LOKI EXPLAINS \u0C32\u0C4B science \u0C35\u0C3F\u0C37\u0C2F\u0C3E\u0C32\u0C28\u0C41 3D videos \u0C24\u0C4B \u0C24\u0C46\u0C32\u0C41\u0C17\u0C41\u0C32\u0C4B \u0C1A\u0C46\u0C2C\u0C41\u0C24\u0C3E\u0C28\u0C41. \u0C05\u0C32\u0C3E\u0C02\u0C1F\u0C3F videos \u0C0E\u0C32\u0C3E \u0C1A\u0C47\u0C2F\u0C3E\u0C32\u0C4B \u0C08 website \u0C32\u0C4B \u0C2E\u0C4A\u0C26\u0C1F\u0C3F \u0C28\u0C41\u0C02\u0C1A\u0C3F \u0C28\u0C47\u0C30\u0C4D\u0C2A\u0C3F\u0C38\u0C4D\u0C24\u0C3E\u0C28\u0C41.", "address": "Lokesh Konchada\nLOKI EXPLAINS\nVizianagaram, Andhra Pradesh 535218\n\nInstagram: @loki_explains03" };
var settings = /* @__PURE__ */ __name(async () => ({ ...PAGES, ...await get("settings") || {} }), "settings");
var isTest = /* @__PURE__ */ __name((s) => (s.rzpId || "").startsWith("rzp_test_"), "isTest");
var payBy = /* @__PURE__ */ __name((s) => {
  const r = s.rzpId && s.rzpSecret;
  return !s.gmail || !s.gmailPass ? "" : r && !(isTest(s) && s.upiId) ? "rzp" : s.upiId ? "upi" : "";
}, "payBy");
var claims = /* @__PURE__ */ __name(async (email) => (await Promise.all((await db().list({ prefix: "claim/" + (email ? eh(email) + "/" : "") })).blobs.map((b) => get(b.key)))).filter(Boolean), "claims");
var claimKey = /* @__PURE__ */ __name((o) => `claim/${eh(o.email)}/${o.id}`, "claimKey");
var WAIT = "\u0C2E\u0C40 payment \u0C35\u0C3F\u0C35\u0C30\u0C3E\u0C32\u0C41 \u0C05\u0C02\u0C26\u0C3E\u0C2F\u0C3F. \u0C1A\u0C42\u0C38\u0C3F confirm \u0C1A\u0C47\u0C2F\u0C17\u0C3E\u0C28\u0C47 email \u0C35\u0C38\u0C4D\u0C24\u0C41\u0C02\u0C26\u0C3F. \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C15\u0C1F\u0C4D\u0C1F\u0C15\u0C02\u0C21\u0C3F.";
var h = /* @__PURE__ */ __name((x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), "h");
var letter = /* @__PURE__ */ __name((lines, btn, url, after = "") => `<div style="font-family:sans-serif;max-width:440px;color:#002119;font-size:16px;line-height:1.5">${lines.map((l) => `<p>${h(l)}</p>`).join("")}<p style="margin:20px 0"><a href="${h(url)}" style="background:#ff7a45;color:#002119;font-weight:700;text-decoration:none;padding:14px 22px;border-radius:8px;display:inline-block">${h(btn)}</a></p>${after ? `<p style="color:#667;font-size:14px">${h(after)}</p>` : ""}</div>`, "letter");
function mailer(s) {
  if (!s.gmail || !s.gmailPass) throw new Fail(503, "mail", "OTP email \u0C07\u0C02\u0C15\u0C3E set \u0C1A\u0C47\u0C2F\u0C32\u0C47\u0C26\u0C41.");
  const opt = env("TEST_SMTP_PORT") ? { host: "127.0.0.1", port: +env("TEST_SMTP_PORT"), secure: false, ignoreTLS: true } : { host: "smtp.gmail.com", port: 465, secure: true, auth: { user: s.gmail, pass: s.gmailPass } };
  return mail_default.createTransport({ ...opt, connectionTimeout: 15e3 });
}
__name(mailer, "mailer");
async function sendMail(s, to, subject, text, html) {
  const t = mailer(s);
  const flag = /* @__PURE__ */ __name(async (bad) => {
    const c = await get("settings") || {};
    if (!!c.mailBad !== bad) await db().setJSON("settings", { ...c, mailBad: bad });
  }, "flag");
  const go = /* @__PURE__ */ __name(() => t.sendMail({ from: { name: s.name || "LOKI EXPLAINS", address: s.gmail }, to, subject, text, html }), "go");
  try {
    try {
      await go();
    } catch (e) {
      if (!e.early) throw e;
      await go();
    }
    await flag(false);
  } catch (e) {
    console.error("mail failed", e.code || e.name);
    if (e.code === "SMTP535" || e.code === "SMTP534") {
      await flag(true);
      throw new Fail(502, "mail", "Gmail login avvaledu: Gmail address leda App Password tappu. Ade Gmail account lo kotha App Password teesukoni Settings lo pettandi.");
    }
    throw new Fail(502, "mail", "Email \u0C35\u0C46\u0C33\u0C4D\u0C32\u0C32\u0C47\u0C26\u0C41. \u0C15\u0C4A\u0C02\u0C24\u0C38\u0C47\u0C2A\u0C41 \u0C06\u0C17\u0C3F \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C2A\u0C4D\u0C30\u0C2F\u0C24\u0C4D\u0C28\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F.");
  }
}
__name(sendMail, "sendMail");
async function rzp(s, path, body2) {
  const r = await fetch((env("TEST_RZP_URL") || "https://api.razorpay.com") + "/v1" + path, {
    method: body2 ? "POST" : "GET",
    headers: { authorization: "Basic " + Buffer.from(s.rzpId + ":" + s.rzpSecret).toString("base64"), "content-type": "application/json" },
    body: body2 ? JSON.stringify(body2) : void 0,
    signal: AbortSignal.timeout(2e4)
  });
  const o = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("razorpay", path.split("/")[1], r.status, o?.error?.code);
    throw new Fail(502, "pay", "Payment service \u0C38\u0C4D\u0C2A\u0C02\u0C26\u0C3F\u0C02\u0C1A\u0C32\u0C47\u0C26\u0C41. \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C2A\u0C4D\u0C30\u0C2F\u0C24\u0C4D\u0C28\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F.");
  }
  return o;
}
__name(rzp, "rzp");
async function sendOtp(email, ip, origin) {
  const s = await settings();
  mailer(s);
  await limit("otp-ip", ip, 20, 36e5);
  await limit("otp", email, 6, 36e5);
  const code = String(crypto2.randomInt(0, 1e6)).padStart(6, "0"), n = rid();
  await db().setJSON("otp/" + eh(email), { h: await mac("otp" + n + code), n, x: Date.now() + 10 * 6e4 });
  const link = `${origin}/#open=${await sign({ k: "l", e: email, n: rid(), x: Date.now() + 10 * 6e4 })}`, brand = s.name || "LOKI EXPLAINS";
  const t = [`${brand} \u0C32\u0C4B login \u0C05\u0C35\u0C4D\u0C35\u0C21\u0C3E\u0C28\u0C3F\u0C15\u0C3F \u0C2E\u0C40 OTP: ${code}`, "\u0C32\u0C47\u0C26\u0C3E \u0C15\u0C3F\u0C02\u0C26 button \u0C28\u0C4A\u0C15\u0C4D\u0C15\u0C02\u0C21\u0C3F, \u0C28\u0C47\u0C30\u0C41\u0C17\u0C3E login \u0C05\u0C35\u0C41\u0C24\u0C3E\u0C30\u0C41."], end = "OTP, button \u0C30\u0C46\u0C02\u0C21\u0C42 10 \u0C28\u0C3F\u0C2E\u0C3F\u0C37\u0C3E\u0C32\u0C47 \u0C2A\u0C28\u0C3F\u0C1A\u0C47\u0C38\u0C4D\u0C24\u0C3E\u0C2F\u0C3F. \u0C35\u0C40\u0C1F\u0C3F\u0C28\u0C3F \u0C0E\u0C35\u0C30\u0C3F\u0C15\u0C40 \u0C2A\u0C02\u0C2A\u0C15\u0C02\u0C21\u0C3F. \u0C2E\u0C40\u0C30\u0C41 \u0C05\u0C21\u0C17\u0C15\u0C2A\u0C4B\u0C24\u0C47 \u0C08 email \u0C28\u0C3F \u0C35\u0C26\u0C3F\u0C32\u0C47\u0C2F\u0C02\u0C21\u0C3F.";
  await sendMail(s, email, `\u0C2E\u0C40 login OTP ${code} - ${brand}`, [...t, link, end].join("\n\n"), letter(t, "Login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F", link, end).replace(code, `<b style="font-size:30px;letter-spacing:4px;white-space:nowrap">${code}</b>`));
}
__name(sendOtp, "sendOtp");
var lasts = /* @__PURE__ */ __name((months, from) => {
  if (!months) return 0;
  const d = new Date(from + 330 * 6e4), day2 = d.getUTCDate(), e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  e.setUTCDate(Math.min(day2, new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate()));
  return e.getTime() + DAY - 1e3 - 330 * 6e4;
}, "lasts");
var alive = /* @__PURE__ */ __name((r) => !r.until || r.until > Date.now(), "alive");
var until = /* @__PURE__ */ __name((r) => r.until || Infinity, "until");
var day = /* @__PURE__ */ __name((t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }), "day");
async function bought(email, s) {
  const { blobs } = await db().list({ prefix: `own/${eh(email)}/` });
  return (await Promise.all(blobs.map((b) => get(b.key)))).filter((r) => r && (!r.test || isTest(s)));
}
__name(bought, "bought");
async function owned(email, s) {
  return (await bought(email, s)).filter(alive).map((r) => r.season);
}
__name(owned, "owned");
var SITE = "";
var pushKeys = /* @__PURE__ */ __name(async () => await get("push-key") || (await db().setJSON("push-key", await newKeys(), { onlyIfNew: true }), get("push-key")), "pushKeys");
var PUSH_HOST = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
async function tell(title, body2, tag, only) {
  try {
    const subs = (await list("push/")).filter((x) => !only || x.id === only);
    if (!subs.length) return 0;
    const keys = await pushKeys();
    return (await Promise.all(subs.map(async (x) => {
      try {
        const st = await push(x, { title, body: body2, tag, url: "/admin" }, keys, SITE);
        if (st === 404 || st === 410) await db().delete("push/" + x.id);
        else if (st >= 300) console.error("push", st);
        return st < 300;
      } catch (e) {
        console.error("push", e.message);
        return false;
      }
    }))).filter(Boolean).length;
  } catch (e) {
    console.error("push", e.message);
    return 0;
  }
}
__name(tell, "tell");
async function sold(o) {
  const all = (await list("sale/")).filter((x) => !x.manual && !x.test);
  await tell(`${o.test ? "Test: " : ""}\u20B9${o.amount} vachindi! ${o.title}`, `${o.email} konnaru. Ippati varaku ${all.length} sales, \u20B9${all.reduce((n, x) => n + x.amount, 0).toLocaleString("en-IN")}.`, "sale-" + o.id);
}
__name(sold, "sold");
async function grant(o, paymentId) {
  const rec = { season: o.season, order: o.id, payment: paymentId, test: !!o.test, at: Date.now(), until: lasts(o.months, Date.now()) };
  const key = `own/${eh(o.email)}/${o.season}`;
  const old = await get(key);
  if (!old || old.test && !rec.test || old.order !== o.id && until(rec) > until(old)) await db().setJSON(key, rec);
  const { modified } = await db().setJSON("sale/" + o.id, { ...rec, email: o.email, title: o.title, amount: o.amount, coupon: o.coupon || "", manual: !!o.manual }, { onlyIfNew: true });
  if (modified && !o.manual && !o.test) await db().set(`seat/${o.season}/${o.id}`, "1");
  if (o.coupon) await db().set(`cuse/${o.coupon}/${o.id}`, "1");
  await db().delete(`pend/${eh(o.email)}/${o.id}`);
  return modified;
}
__name(grant, "grant");
async function settle(s, o, p) {
  if (p.order_id !== o.id || p.amount !== o.amount * 100 || p.currency !== "INR") return false;
  if (p.status === "authorized") p = await rzp(s, `/payments/${p.id}/capture`, { amount: p.amount, currency: "INR" });
  if (p.status !== "captured") return false;
  if (await grant(o, p.id)) {
    await sold(o);
    const t = [`Rs ${o.amount} Razorpay lo vachindi (${o.title}).`, `Payment ID: ${p.id}`, `${o.email} ki videos open ayyayi. Meeru emi cheyakkarledu.`];
    try {
      await sendMail(s, s.gmail, `${o.test ? "Test: " : ""}Rs ${o.amount} vachindi - ${o.title}`.replace(/[\r\n]/g, " "), t.join("\n\n"), letter(t, "Admin open cheyandi", SITE + "/admin"));
    } catch (e) {
      console.error("owner mail", e.message);
    }
  }
  return true;
}
__name(settle, "settle");
async function recover(email, s) {
  if (!s.rzpId) return;
  const { blobs } = await db().list({ prefix: `pend/${eh(email)}/` });
  for (const b of blobs.slice(-10)) {
    try {
      const o = await get("order/" + b.key.split("/").pop());
      if (!o || o.test !== isTest(s)) continue;
      const { items = [] } = await rzp(s, `/orders/${o.id}/payments`);
      for (const p of items) if (["captured", "authorized"].includes(p.status) && await settle(s, o, p)) break;
      if (Date.now() - o.at > 3 * DAY) await db().delete(b.key);
    } catch (e) {
      console.error("recover", e.message);
    }
  }
}
__name(recover, "recover");
var EX = "examples";
var list = /* @__PURE__ */ __name(async (prefix) => {
  const { blobs } = await db().list({ prefix });
  return (await Promise.all(blobs.map((b) => get(b.key)))).filter(Boolean).sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
}, "list");
var HEXC = /^#[0-9a-f]{6}$/;
var PARTS = ["examples", "seasons", "how", "faq"];
var offerOn = /* @__PURE__ */ __name((v) => !v.ends || Date.now() <= Date.parse(v.ends + "T23:59:59+05:30"), "offerOn");
var seatsLeft = /* @__PURE__ */ __name(async (v) => v.seats ? Math.max(0, v.seats - (await db().list({ prefix: `seat/${v.id}/` })).blobs.length) : null, "seatsLeft");
var withLeft = /* @__PURE__ */ __name(async (v) => ({ ...v, left: await seatsLeft(v) }), "withLeft");
var full = /* @__PURE__ */ __name((v) => v.left === 0 && v.seatStop, "full");
var priceOf = /* @__PURE__ */ __name((v) => offerOn(v) && !(v.left === 0 && !v.seatStop) ? v.price : v.mrp, "priceOf");
async function coupon(code, season) {
  const c = await get("coupon/" + String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20));
  if (!c || !c.on || c.season && c.season !== season.id || c.ends && !offerOn(c) || c.max && (await db().list({ prefix: `cuse/${c.code}/` })).blobs.length >= c.max) throw new Fail(404, "coupon", "\u0C08 coupon \u0C2A\u0C28\u0C3F\u0C1A\u0C47\u0C2F\u0C26\u0C41.");
  return { code: c.code, pct: c.pct, price: Math.max(1, Math.round(priceOf(season) * (100 - c.pct) / 100)) };
}
__name(coupon, "coupon");
var PLAN = [["Introduction", "\u0C08 season \u0C32\u0C4B \u0C0F\u0C2E\u0C3F \u0C28\u0C47\u0C30\u0C4D\u0C1A\u0C41\u0C15\u0C41\u0C02\u0C1F\u0C3E\u0C30\u0C41, \u0C1A\u0C3F\u0C35\u0C30\u0C3F\u0C15\u0C3F \u0C2E\u0C40\u0C30\u0C41 \u0C0F video \u0C1A\u0C47\u0C2F\u0C17\u0C32\u0C41\u0C17\u0C41\u0C24\u0C3E\u0C30\u0C41.", true], ["Example videos", "\u0C2E\u0C47\u0C02 \u0C1A\u0C47\u0C38\u0C3F\u0C28 videos \u0C1A\u0C42\u0C38\u0C3F, \u0C35\u0C3E\u0C1F\u0C3F\u0C32\u0C4B hook, scene, caption \u0C0E\u0C32\u0C3E \u0C09\u0C28\u0C4D\u0C28\u0C3E\u0C2F\u0C4B \u0C17\u0C2E\u0C28\u0C3F\u0C02\u0C1A\u0C21\u0C02.", false], ["\u0C05\u0C35\u0C38\u0C30\u0C02 \u0C09\u0C28\u0C4D\u0C28 apps", "Script, 3D, voice, editing \u0C15\u0C3F \u0C0F apps \u0C15\u0C3E\u0C35\u0C3E\u0C32\u0C3F. \u0C0F\u0C35\u0C3F free, \u0C0F\u0C35\u0C3F paid.", false], ["\u0C06 apps \u0C0E\u0C32\u0C3E \u0C35\u0C3E\u0C21\u0C3E\u0C32\u0C3F", "\u0C12\u0C15\u0C4D\u0C15\u0C4B app \u0C32\u0C4B account, settings, \u0C2E\u0C4A\u0C26\u0C1F\u0C3F \u0C1A\u0C3F\u0C28\u0C4D\u0C28 practice.", false], ["Videos \u0C0E\u0C32\u0C3E \u0C1A\u0C47\u0C36\u0C3E\u0C02", "Topic \u0C28\u0C41\u0C02\u0C1A\u0C3F script, 3D scene, camera, voice \u0C35\u0C30\u0C15\u0C41 \u0C12\u0C15 \u0C2A\u0C42\u0C30\u0C4D\u0C24\u0C3F video.", false], ["Editing", "Cuts, captions, music, sound effects, \u0C1A\u0C3F\u0C35\u0C30\u0C3F export settings.", false], ["Upload", "Thumbnail, title, description, hashtags, tags \u0C2A\u0C46\u0C1F\u0C4D\u0C1F\u0C3F YouTube, Instagram \u0C32\u0C4B upload \u0C1A\u0C47\u0C2F\u0C21\u0C02.", false], ["Upload \u0C24\u0C30\u0C4D\u0C35\u0C3E\u0C24", "Views, retention \u0C1A\u0C42\u0C21\u0C1F\u0C02, comments \u0C15\u0C3F \u0C1C\u0C35\u0C3E\u0C2C\u0C41, \u0C24\u0C30\u0C4D\u0C35\u0C3E\u0C24\u0C3F video \u0C2C\u0C3E\u0C17\u0C3E \u0C1A\u0C47\u0C2F\u0C21\u0C02.", false]];
async function seed() {
  if (await db().get("seeded") || !(await db().set("seeded", "1", { onlyIfNew: true })).modified) return;
  if ((await db().list({ prefix: "season/" })).blobs.length) return;
  const season = rid();
  await db().setJSON("season/" + season, { id: season, title: "Season 1", price: 299, mrp: 999, desc: "", ends: "", cover: "", live: false, pos: 0 });
  for (const [i, [title, desc, free]] of PLAN.entries()) {
    const id = rid();
    await db().setJSON("video/" + id, { id, season, title, desc, live: true, free, file: null, yt: "", ig: "", duration: 0, thumb: "", pos: i });
  }
}
__name(seed, "seed");
var seasons = /* @__PURE__ */ __name(async () => Promise.all((await list("season/")).map(withLeft)), "seasons");
var videos = /* @__PURE__ */ __name(() => list("video/"), "videos");
var ready = /* @__PURE__ */ __name((v) => v.live && !!(v.file || v.yt || v.ig), "ready");
var look = /* @__PURE__ */ __name((s) => ({
  name: s.name || "LOKI EXPLAINS",
  logo: s.logo ? `/api/thumb/${s.logo}` : "logo.jpg",
  links: s.links || [{ label: "YouTube", url: "https://www.youtube.com/@lokiexplains03" }, { label: "Instagram", url: "https://www.instagram.com/loki_explains03" }],
  colors: !s.colors || s.colors.main === "#1a41dc" && s.colors.btn === "#ffc21a" && s.colors.bg === "#eef2ff" ? { main: "#00664f", btn: "#ff7a45", bg: "#e6f4ec" } : s.colors,
  banner: { on: false, te: "", en: "", url: "", ...s.banner, img: s.banner?.photo ? `/api/thumb/${s.banner.photo}` : "" },
  wa: s.wa || "",
  parts: (s.parts || PARTS.map((id) => ({ id, on: true }))).map((p) => p.photo ? { ...p, img: `/api/thumb/${p.photo}` } : p)
}), "look");
var pub = /* @__PURE__ */ __name((v) => ({ id: v.id, title: v.title, desc: v.desc, duration: v.duration, free: !!v.free, yt: v.yt || "", ig: v.ig || "", thumb: v.thumb ? `/api/thumb/${v.thumb}` : null }), "pub");
var nextPos = /* @__PURE__ */ __name((a) => Math.max(-1, ...a.map((x) => x.pos)) + 1, "nextPos");
async function stream(req, id) {
  const [m, s, v] = await Promise.all([me(req), settings(), get("video/" + id)]);
  if (!v || !v.file) return new Response("Not found", { status: 404 });
  const open = v.live && (v.free || v.season === EX || m && (await owned(m.email, s)).includes(v.season));
  if (!open && !await isAdmin(req)) return new Response("Not allowed", { status: 403 });
  const { size, up, mime } = v.file;
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "bytes=0-");
  let start = 0, end = size - 1;
  if (r) {
    if (r[1] === "" && r[2] !== "") start = Math.max(0, size - +r[2]);
    else {
      start = +(r[1] || 0);
      if (r[2] !== "") end = Math.min(end, +r[2]);
    }
  }
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  const n = Math.floor(start / PART);
  end = Math.min(end, (n + 1) * PART - 1);
  const buf = await media().get(`${up}/${n}`, { type: "arrayBuffer" });
  if (!buf) return new Response("Missing part", { status: 500 });
  return new Response(buf.slice(start - n * PART, end - n * PART + 1), {
    status: 206,
    headers: { "content-type": mime, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1), "cache-control": "private, no-store" }
  });
}
__name(stream, "stream");
var resOf = /* @__PURE__ */ __name(() => list("res/"), "resOf");
var ROOM = 46e8;
var room = /* @__PURE__ */ __name(async () => [...await videos(), ...await resOf()].reduce((n, x) => n + (x.file?.size || 0), 0), "room");
var resPub = /* @__PURE__ */ __name(({ id, title, desc, url, file }) => ({ id, title, desc, url: url || "", size: file?.size || 0, type: file ? (/\.(\w{1,5})$/.exec(file.name) || [])[1]?.toUpperCase() || "FILE" : "" }), "resPub");
async function sendFile(req, id) {
  const [m, s, v] = await Promise.all([me(req), settings(), get("res/" + id)]);
  if (!v || !v.file) return new Response("Not found", { status: 404 });
  if (!(m && (await owned(m.email, s)).includes(v.season)) && !await isAdmin(req)) return new Response("Not allowed", { status: 403 });
  const { up, size, name } = v.file, r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || ""), start = r ? +r[1] : 0, end = r && r[2] ? Math.min(+r[2], size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  const { readable, writable } = new FixedLengthStream(end - start + 1);
  (async () => {
    const w = writable.getWriter();
    try {
      for (let n = Math.floor(start / PART); n * PART <= end; n++) {
        const buf = await media().get(`${up}/${n}`, { type: "arrayBuffer" });
        if (!buf) throw new Error("missing part");
        await w.write(new Uint8Array(buf).subarray(Math.max(0, start - n * PART), Math.min(buf.byteLength, end - n * PART + 1)));
      }
      await w.close();
    } catch (e) {
      await w.abort(e).catch(() => {
      });
    }
  })();
  return new Response(readable, { status: r ? 206 : 200, headers: {
    "content-type": "application/octet-stream",
    "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\%]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`,
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    ...r ? { "content-range": `bytes ${start}-${end}/${size}` } : {}
  } });
}
__name(sendFile, "sendFile");
async function dropMedia(up) {
  const { blobs } = await media().list({ prefix: up + "/" });
  await Promise.all(blobs.map((b) => media().delete(b.key)));
}
__name(dropMedia, "dropMedia");
var UPI_ID = /^upi_[0-9a-f]{16}$/;
function madeUp(u) {
  const step = [...u].slice(1).map((c, i) => (c - u[i] + 10) % 10);
  return new Set(u).size <= 3 || /(\d)\1{5}/.test(u) || /^(\d{1,4})\1+$/.test(u) || step.every((x) => x < 2) || step.every((x) => x === 0 || x === 9) || step.filter((x) => x === 1).length > 8 || step.filter((x) => x === 9).length > 8;
}
__name(madeUp, "madeUp");
function readSms(t) {
  t = String(t || "").replace(/\s+/g, " ").slice(0, 1500);
  if (/\botp (is|for|to)\b|\bis (your|the) .{0,30}\botp\b|one.?time/i.test(t)) return { why: "other" };
  if (!/credited|received|deposited|\bcr\b|జమ/i.test(t) || /debited|withdrawn|\bspent\b|\bsent (to|from)\b|\bpaid to\b|will be credited|request(ed)?\b|\bfailed\b|declined/i.test(t)) return { why: "other" };
  const a = /(?:\brs\.?|\binr|₹)\s*([\d,]+(?:\.\d+)?)/i.exec(t), amount = a ? Number(a[1].replace(/,/g, "")) : 0;
  if (!(amount > 0)) return { why: "amount" };
  const near = /(?:upi|ref|rrn|utr|txn|transaction)[^\d]{0,30}(?<!\d)(\d{12})(?!\d)/i.exec(t), any = (t.match(/(?<![\dXx*])\d{12}(?!\d)/g) || []).filter((x) => !/^91[6-9]/.test(x));
  const utr = near ? near[1] : any.length === 1 ? any[0] : "";
  return utr ? { amount, utr } : { amount, why: "utr" };
}
__name(readSms, "readSms");
var autoCheck = /* @__PURE__ */ __name(async (s) => !!(s.bankKey && s.bankOn && await get("bank-ok")), "autoCheck");
var covers = /* @__PURE__ */ __name((m, o) => !!m && m.amount >= o.amount && Date.now() - m.at < 3 * DAY, "covers");
async function approve(o, utr, s, url) {
  if (!(await db().set("utr/" + utr, o.id, { onlyIfNew: true })).modified && await db().get("utr/" + utr) !== o.id) return false;
  const c = { ...o, state: "ok", utr, paidAt: Date.now() };
  await grant(c, "UPI " + utr);
  await db().setJSON("order/" + o.id, c);
  await Promise.all(["chk/" + utr, o.utr && "chk/" + o.utr, claimKey(o)].filter(Boolean).map((k) => db().delete(k)));
  if (!(await db().set("auto/" + o.id, "1", { onlyIfNew: true })).modified) return true;
  await sold(c);
  const post = /* @__PURE__ */ __name(async (to, m) => {
    try {
      await sendMail(s, to, m.subject, m.text, m.html);
    } catch (e) {
      console.error("auto mail", e.message);
    }
  }, "post");
  await post(o.email, await accessMail(c, s, url));
  const t = [`Rs ${o.amount} mee bank ki vachindi (${o.title}).`, `UTR: ${utr}`, `${o.email} ki videos tane open ayyayi. Meeru emi cheyakkarledu.`];
  await post(s.gmail, { subject: `Rs ${o.amount} vachindi - ${o.title}`, text: t.join("\n\n"), html: letter(t, "Admin open cheyandi", url.origin + "/admin") });
  return true;
}
__name(approve, "approve");
async function bankSms(key, req, url) {
  const s = await settings();
  if (!s.bankKey || !same(key, s.bankKey)) throw new Fail(404, "none", "Not found");
  const raw = (await req.text()).slice(0, 8e3);
  let t = raw;
  try {
    const j = JSON.parse(raw);
    t = typeof j === "string" ? j : String(j.text ?? j.message ?? j.body ?? j.msg ?? Object.values(j).filter((x) => typeof x === "string").join(" "));
  } catch {
  }
  const m = readSms(t), at = Date.now();
  if (m.why === "other") return json({ ok: true });
  await db().setJSON("bank-last", { at, amount: m.amount || 0, why: m.why || "" });
  if (!m.utr) return json({ ok: true });
  await db().setJSON("bank/" + m.utr, { amount: m.amount, at }, { onlyIfNew: true });
  if (!await get("bank-ok")) await db().setJSON("bank-ok", { at });
  const id = await db().get("chk/" + m.utr) || await db().get("utr/" + m.utr), o = UPI_ID.test(id || "") && await get("order/" + id);
  if (s.bankOn && o && (o.state === "chk" || o.state === "wait") && o.utr === m.utr && covers({ ...m, at }, o)) await approve(o, m.utr, s, url);
  return json({ ok: true });
}
__name(bankSms, "bankSms");
var HEX = /^[0-9a-f]{16}$/;
var askKey = /* @__PURE__ */ __name((email, id) => `ask/${eh(email)}/${id}`, "askKey");
var askOut = /* @__PURE__ */ __name((o) => ({ id: o.id, name: o.name, season: o.season, video: o.video, t: o.t, last: o.last }), "askOut");
var askPub = /* @__PURE__ */ __name((o) => ({ ...askOut(o), msgs: o.msgs.slice(0, o.msgs.findLastIndex((m) => m.by === "o") + 1).map(({ by, text }) => ({ by, text })) }), "askPub");
async function publicPost(path, req, ip) {
  const b = await req.json().catch(() => ({}));
  switch (path) {
    case "order": {
      const s = await settings(), m = await me(req), email = m ? m.email : goodEmail(b.email);
      const v0 = HEX.test(b.season) && await get("season/" + b.season), v = v0 && await withLeft(v0);
      if (!v || !v.live || !(await videos()).some((x) => x.season === v.id && ready(x))) throw new Fail(404, "gone", "\u0C08 season \u0C07\u0C2A\u0C4D\u0C2A\u0C41\u0C21\u0C41 \u0C05\u0C2E\u0C4D\u0C2E\u0C15\u0C02\u0C32\u0C4B \u0C32\u0C47\u0C26\u0C41.");
      const by = payBy(s);
      if (!by) throw new Fail(503, "soon", "\u0C15\u0C4A\u0C28\u0C41\u0C17\u0C4B\u0C32\u0C41 \u0C24\u0C4D\u0C35\u0C30\u0C32\u0C4B \u0C2E\u0C4A\u0C26\u0C32\u0C35\u0C41\u0C24\u0C41\u0C02\u0C26\u0C3F.");
      await limit("order", ip, 40, 36e5);
      if (by === "rzp") await recover(email, s);
      if ((await owned(email, s)).includes(v.id)) throw new Fail(409, "owned", "\u0C08 email \u0C24\u0C4B \u0C08 season \u0C07\u0C2A\u0C4D\u0C2A\u0C1F\u0C3F\u0C15\u0C47 \u0C15\u0C4A\u0C28\u0C4D\u0C28\u0C3E\u0C30\u0C41. Login \u0C05\u0C2F\u0C3F \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F.");
      if (full(v)) throw new Fail(409, "full", "Seats \u0C05\u0C2F\u0C3F\u0C2A\u0C4B\u0C2F\u0C3E\u0C2F\u0C3F.");
      const cp = b.coupon ? await coupon(b.coupon, v) : null, due = cp ? cp.price : priceOf(v);
      if (by === "upi") {
        if ((await claims(email)).some((c) => c.season === v.id)) throw new Fail(409, "upiwait", WAIT);
        const o2 = { id: "upi_" + rid(), email, season: v.id, title: v.title, amount: due, coupon: cp?.code || "", test: false, months: v.months || 0, state: "new", at: Date.now() };
        await db().setJSON("order/" + o2.id, o2);
        return json({ upi: { id: s.upiId, name: s.upiName || s.name || "LOKI EXPLAINS" }, order: o2.id, season: v.id, amount: due, title: v.title, email });
      }
      const r = await rzp(s, "/orders", { amount: due * 100, currency: "INR", receipt: v.id, notes: { item: v.title.slice(0, 200) } });
      const o = { id: r.id, email, season: v.id, title: v.title, amount: due, coupon: cp?.code || "", test: isTest(s), months: v.months || 0, at: Date.now() };
      await db().setJSON("order/" + o.id, o);
      await db().set(`pend/${eh(email)}/${o.id}`, "1");
      return json({ key: s.rzpId, order: o.id, amount: due * 100, title: v.title, email });
    }
    case "coupon": {
      await limit("coupon", ip, 30, 36e5);
      const v0 = HEX.test(b.season) && await get("season/" + b.season), v = v0 && await withLeft(v0);
      if (!v || !v.live) throw new Fail(404, "gone", "\u0C08 season \u0C07\u0C2A\u0C4D\u0C2A\u0C41\u0C21\u0C41 \u0C05\u0C2E\u0C4D\u0C2E\u0C15\u0C02\u0C32\u0C4B \u0C32\u0C47\u0C26\u0C41.");
      return json(await coupon(b.code, v));
    }
    case "upi-paid": {
      const id = String(b.order || ""), utr = String(b.utr || "").replace(/[\s-]/g, ""), o = /^upi_[0-9a-f]{16}$/.test(id) && await get("order/" + id);
      if (!o) throw new Fail(404, "bad", "Order \u0C26\u0C4A\u0C30\u0C15\u0C32\u0C47\u0C26\u0C41.");
      if (o.state === "ok") return json({ state: "ok" });
      if (o.state === "wait") return json({ state: "wait" });
      if (!/^\d{12}$/.test(utr)) throw new Fail(400, "utr", "UTR number 12 \u0C05\u0C02\u0C15\u0C46\u0C32\u0C41 \u0C09\u0C02\u0C21\u0C3E\u0C32\u0C3F.");
      await limit("upi-paid", ip, 20, 36e5);
      if (madeUp(utr)) throw new Fail(400, "fake", "\u0C08 UTR number \u0C24\u0C2A\u0C4D\u0C2A\u0C41. \u0C2E\u0C40 UPI app \u0C32\u0C4B \u0C06 payment \u0C24\u0C46\u0C30\u0C3F\u0C1A\u0C3F, \u0C05\u0C15\u0C4D\u0C15\u0C21 \u0C09\u0C28\u0C4D\u0C28 12 \u0C05\u0C02\u0C15\u0C46\u0C32 number \u0C1A\u0C42\u0C38\u0C3F \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F.");
      const st = await settings(), bank = await get("bank/" + utr);
      if (st.bankKey && st.bankOn && covers(bank, o)) {
        if (await approve(o, utr, st, new URL(req.url))) return json({ state: "ok" });
        throw new Fail(409, "dup", "\u0C08 UTR number \u0C07\u0C2A\u0C4D\u0C2A\u0C1F\u0C3F\u0C15\u0C47 \u0C35\u0C3E\u0C21\u0C3E\u0C30\u0C41. \u0C2E\u0C40 payment \u0C32\u0C4B \u0C09\u0C28\u0C4D\u0C28 number \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F.");
      }
      if (await autoCheck(st)) {
        if (await db().get("utr/" + utr)) throw new Fail(409, "dup", "\u0C08 UTR number \u0C07\u0C2A\u0C4D\u0C2A\u0C1F\u0C3F\u0C15\u0C47 \u0C35\u0C3E\u0C21\u0C3E\u0C30\u0C41. \u0C2E\u0C40 payment \u0C32\u0C4B \u0C09\u0C28\u0C4D\u0C28 number \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F.");
        if (o.utr && o.utr !== utr && await db().get("chk/" + o.utr) === id) await db().delete("chk/" + o.utr);
        await db().setJSON("order/" + id, { ...o, state: "chk", utr, paidAt: Date.now() });
        await db().set("chk/" + utr, id);
        const late = await get("bank/" + utr);
        if (covers(late, o) && await approve({ ...o, utr }, utr, st, new URL(req.url))) return json({ state: "ok" });
        return json({ state: "chk" });
      }
      if (!(await db().set("utr/" + utr, id, { onlyIfNew: true })).modified) throw new Fail(409, "dup", "\u0C08 UTR number \u0C07\u0C2A\u0C4D\u0C2A\u0C1F\u0C3F\u0C15\u0C47 \u0C35\u0C3E\u0C21\u0C3E\u0C30\u0C41. \u0C2E\u0C40 payment \u0C32\u0C4B \u0C09\u0C28\u0C4D\u0C28 number \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F.");
      const c = { ...o, state: "wait", utr, paidAt: Date.now() };
      await db().setJSON("order/" + id, c);
      await db().setJSON(claimKey(o), c);
      await tell(`\u20B9${o.amount} payment check cheyandi`, `${o.email} kattanu ani chepparu. UTR ${utr}. Dabbu vachindo chusi admin lo confirm cheyandi.`, "claim-" + id);
      try {
        const s = await settings(), url = new URL(req.url).origin + "/admin";
        await limit("upi-mail", "owner", 60, DAY);
        const t = [`${o.email} Rs ${o.amount} pampanu ani chepparu (${o.title}).`, `UTR: ${utr}`, "Mee bank leda UPI app lo ee dabbu nijanga vachindo chusi, admin lo 'Access ivvandi' nokkandi."];
        await sendMail(s, s.gmail, `Rs ${o.amount} payment check cheyandi`, t.join("\n\n") + "\n\n" + url, letter(t, "Admin open cheyandi", url));
      } catch (e) {
        console.error("owner mail", e.message);
      }
      return json({ state: "wait" });
    }
    case "doubt": {
      const m = await me(req);
      if (!m) throw new Fail(401, "login", "\u0C2E\u0C41\u0C02\u0C26\u0C41 login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      const st = await settings(), text = String(b.text || "").trim().slice(0, 1e3);
      if (text.length < 2) throw new Fail(400, "doubt", "\u0C2E\u0C40 doubt \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F.");
      const old = HEX.test(b.id) && await get(askKey(m.email, b.id));
      if (b.id && !old) throw new Fail(404, "none", "\u0C08 doubt \u0C26\u0C4A\u0C30\u0C15\u0C32\u0C47\u0C26\u0C41.");
      if (!(await owned(m.email, st)).includes(old ? old.season : b.season)) throw new Fail(403, "nobuy", "\u0C08 season \u0C15\u0C4A\u0C28\u0C4D\u0C28\u0C35\u0C3E\u0C33\u0C4D\u0C32\u0C47 doubts \u0C05\u0C21\u0C17\u0C17\u0C32\u0C30\u0C41.");
      const name = old ? old.name : String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (!name) throw new Fail(400, "doubt", "\u0C2E\u0C40 \u0C2A\u0C47\u0C30\u0C41 \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F.");
      if (old && old.msgs.length >= 60) throw new Fail(409, "long", "\u0C15\u0C4A\u0C24\u0C4D\u0C24 doubt \u0C17\u0C3E \u0C05\u0C21\u0C17\u0C02\u0C21\u0C3F.");
      await limit("doubt", m.email, 20, DAY);
      const v = !old && HEX.test(b.video) ? await get("video/" + b.video) : null, now = Date.now();
      const o = old || { id: rid(), email: m.email, name, season: b.season, video: v && v.season === b.season ? v.id : "", t: v ? Math.max(0, Math.min(86400, Math.floor(Number(b.t) || 0))) : 0, msgs: [], at: now, pub: false, unread: false };
      o.msgs.push({ by: "c", text, at: now });
      o.open = true;
      o.last = now;
      await db().setJSON(askKey(m.email, o.id), o);
      try {
        await limit("doubt-mail", "owner", 30, DAY);
        await tell(`${o.name} doubt adigaru`, text.slice(0, 160), "doubt-" + o.id);
        const l = [`${o.name} oka doubt adigaru.`, text, "Admin lo Doubts open chesi answer ivvandi."];
        if (st.gmail) await sendMail(st, st.gmail, `Kotha doubt: ${o.name}`.replace(/[\r\n]/g, " "), l.join("\n\n") + "\n\n" + new URL(req.url).origin + "/admin", letter(l, "Admin open cheyandi", new URL(req.url).origin + "/admin"));
      } catch (e) {
        console.error("doubt mail", e.message);
      }
      return json({ ok: true, id: o.id });
    }
    case "doubts": {
      const m = await me(req);
      if (!m) throw new Fail(401, "login", "\u0C2E\u0C41\u0C02\u0C26\u0C41 login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      const all = (await list(`ask/${eh(m.email)}/`)).sort((x, y) => y.last - x.last);
      if (b.read === true) {
        for (const o of all) if (o.unread) await db().setJSON(askKey(m.email, o.id), { ...o, unread: false });
      }
      return json({ doubts: all.map((o) => ({ ...askOut(o), open: o.open, unread: o.unread, msgs: o.msgs })) });
    }
    case "review": {
      const m = await me(req);
      if (!m) throw new Fail(401, "login", "\u0C2E\u0C41\u0C02\u0C26\u0C41 login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      const st = await settings(), rec = HEX.test(b.season) && (await bought(m.email, st)).find((r) => r.season === b.season);
      if (!rec || String(rec.order).startsWith("manual_")) throw new Fail(403, "nobuy", "\u0C08 season \u0C15\u0C4A\u0C28\u0C4D\u0C28\u0C35\u0C3E\u0C33\u0C4D\u0C32\u0C47 \u0C05\u0C2D\u0C3F\u0C2A\u0C4D\u0C30\u0C3E\u0C2F\u0C02 \u0C30\u0C3E\u0C2F\u0C17\u0C32\u0C30\u0C41.");
      const stars = Number(b.stars), text = String(b.text || "").trim().slice(0, 400), name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5 || text.length < 5 || !name) throw new Fail(400, "review", "Stars, \u0C2A\u0C47\u0C30\u0C41, \u0C05\u0C2D\u0C3F\u0C2A\u0C4D\u0C30\u0C3E\u0C2F\u0C02 \u0C2E\u0C42\u0C21\u0C42 \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F.");
      await limit("review", m.email, 10, DAY);
      const id = `${b.season}-${eh(m.email)}`;
      await db().setJSON("rev/" + id, { id, season: b.season, email: m.email, stars, text, name, at: Date.now(), ok: false });
      return json({ ok: true });
    }
    case "upi-status": {
      const id = String(b.order || ""), o = /^upi_[0-9a-f]{16}$/.test(id) && await get("order/" + id);
      return json({ state: o ? o.state : "gone" });
    }
    case "upi-open": {
      const id = String(b.order || ""), o = /^upi_[0-9a-f]{16}$/.test(id) && await get("order/" + id), s = await settings();
      if (!o || o.state !== "ok" || Date.now() - o.paidAt > 7 * DAY) throw new Fail(400, "link", "OTP \u0C24\u0C4B login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      const { blobs } = await db().list({ prefix: `own/${eh(o.email)}/` }), own = await Promise.all(blobs.map((x) => get(x.key)));
      if (own.length !== 1 || own[0].order !== o.id || (await devices(o.email)).length || !(await db().set("uopen/" + o.id, "1", { onlyIfNew: true })).modified) throw new Fail(400, "link", "OTP \u0C24\u0C4B login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      return await loginOr(o.email, req);
    }
    case "open": {
      const t = await unsign(b.token, "l"), m = await me(req);
      if (t && m && m.email === t.e) return json({ ok: true });
      if (!t || !(await db().set("link/" + t.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "link", "\u0C08 link \u0C12\u0C15\u0C38\u0C3E\u0C30\u0C47 \u0C2A\u0C28\u0C3F\u0C1A\u0C47\u0C38\u0C4D\u0C24\u0C41\u0C02\u0C26\u0C3F. OTP \u0C24\u0C4B login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      return await loginOr(t.e, req);
    }
    case "verify": {
      const s = await settings(), id = String(b.order || ""), pay = String(b.payment || "");
      if (!/^order_\w{6,40}$/.test(id) || !/^pay_\w{6,40}$/.test(pay)) throw new Fail(400, "bad", "Payment \u0C35\u0C3F\u0C35\u0C30\u0C3E\u0C32\u0C41 \u0C38\u0C30\u0C3F\u0C17\u0C4D\u0C17\u0C3E \u0C32\u0C47\u0C35\u0C41.");
      const good = crypto2.createHmac("sha256", s.rzpSecret || rid()).update(id + "|" + pay).digest("hex");
      if (!same(good, b.signature)) throw new Fail(400, "bad", "Payment \u0C28\u0C3F \u0C28\u0C3F\u0C30\u0C4D\u0C27\u0C3E\u0C30\u0C3F\u0C02\u0C1A\u0C32\u0C47\u0C15\u0C2A\u0C4B\u0C2F\u0C3E\u0C02.");
      const o = await get("order/" + id);
      if (!o) throw new Fail(404, "bad", "Order \u0C26\u0C4A\u0C30\u0C15\u0C32\u0C47\u0C26\u0C41.");
      if (!await get("sale/" + id) && !await settle(s, o, await rzp(s, "/payments/" + pay)))
        throw new Fail(202, "wait", "Payment \u0C07\u0C02\u0C15\u0C3E \u0C28\u0C3F\u0C30\u0C4D\u0C27\u0C3E\u0C30\u0C23 \u0C05\u0C35\u0C41\u0C24\u0C4B\u0C02\u0C26\u0C3F. \u0C15\u0C4A\u0C28\u0C4D\u0C28\u0C3F \u0C28\u0C3F\u0C2E\u0C3F\u0C37\u0C3E\u0C32\u0C4D\u0C32\u0C4B \u0C07\u0C26\u0C47 email \u0C24\u0C4B login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.");
      const m = await me(req);
      if (m && m.email === o.email) return json({ next: "watch", email: o.email });
      let mailError = null;
      try {
        await sendOtp(o.email, ip, new URL(req.url).origin);
      } catch (e) {
        mailError = e.message;
      }
      return json({ next: "otp", email: o.email, mailError });
    }
    case "otp": {
      const email = goodEmail(b.email), s = await settings();
      await limit("otp-ask", ip, 30, 36e5);
      await recover(email, s);
      if (!(await owned(email, s)).length && (await claims(email)).length) throw new Fail(409, "upiwait", WAIT);
      const had = (await owned(email, s)).length ? [] : await bought(email, s);
      if (had.length) throw new Fail(403, "expired", "\u0C2E\u0C40 validity \u0C05\u0C2F\u0C3F\u0C2A\u0C4B\u0C2F\u0C3F\u0C02\u0C26\u0C3F. \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C1A\u0C42\u0C21\u0C3E\u0C32\u0C02\u0C1F\u0C47 \u0C07\u0C26\u0C47 email \u0C24\u0C4B \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C15\u0C4A\u0C28\u0C02\u0C21\u0C3F.");
      if (!(await owned(email, s)).length)
        throw new Fail(404, "none", "\u0C08 email \u0C24\u0C4B \u0C07\u0C02\u0C15\u0C3E \u0C15\u0C4A\u0C28\u0C32\u0C47\u0C26\u0C41. Payment \u0C1A\u0C47\u0C38\u0C3F\u0C28\u0C2A\u0C4D\u0C2A\u0C41\u0C21\u0C41 \u0C07\u0C1A\u0C4D\u0C1A\u0C3F\u0C28 email \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F.");
      await sendOtp(email, ip, new URL(req.url).origin);
      return json({ ok: true });
    }
    case "otp-check": {
      const email = goodEmail(b.email), k = "otp/" + eh(email), o = await get(k);
      if (!o || o.x < Date.now()) throw new Fail(400, "old", "OTP \u0C17\u0C21\u0C41\u0C35\u0C41 \u0C05\u0C2F\u0C3F\u0C2A\u0C4B\u0C2F\u0C3F\u0C02\u0C26\u0C3F. \u0C15\u0C4A\u0C24\u0C4D\u0C24\u0C26\u0C3F \u0C2A\u0C02\u0C2A\u0C2E\u0C28\u0C02\u0C21\u0C3F.");
      if (!await takeSlot(`try/${o.n}`, 5)) throw new Fail(429, "old", "5 \u0C38\u0C3E\u0C30\u0C4D\u0C32\u0C41 \u0C24\u0C2A\u0C4D\u0C2A\u0C41 OTP. \u0C15\u0C4A\u0C24\u0C4D\u0C24\u0C26\u0C3F \u0C2A\u0C02\u0C2A\u0C2E\u0C28\u0C02\u0C21\u0C3F.");
      if (!same(o.h, await mac("otp" + o.n + String(b.code || "").trim()))) throw new Fail(400, "otp", "OTP \u0C24\u0C2A\u0C4D\u0C2A\u0C41. Email \u0C32\u0C4B \u0C09\u0C28\u0C4D\u0C28 6 \u0C05\u0C02\u0C15\u0C46\u0C32\u0C41 \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F.");
      if (!(await db().set("used/" + o.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "\u0C08 OTP \u0C35\u0C3E\u0C21\u0C47\u0C36\u0C3E\u0C30\u0C41. \u0C15\u0C4A\u0C24\u0C4D\u0C24\u0C26\u0C3F \u0C2A\u0C02\u0C2A\u0C2E\u0C28\u0C02\u0C21\u0C3F.");
      await db().delete(k);
      return await loginOr(email, req);
    }
    case "device": {
      const t = await unsign(b.ticket, "t"), slot = Number(b.slot);
      if (!t || ![0, 1].includes(slot) || !(await db().set("ticket/" + t.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "\u0C38\u0C2E\u0C2F\u0C02 \u0C05\u0C2F\u0C3F\u0C2A\u0C4B\u0C2F\u0C3F\u0C02\u0C26\u0C3F. OTP \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C24\u0C40\u0C38\u0C41\u0C15\u0C4B\u0C02\u0C21\u0C3F.");
      await db().delete(devKey(t.e, slot));
      return await loginOr(t.e, req);
    }
    case "logout": {
      const m = await me(req);
      if (m) await db().delete(devKey(m.email, m.slot));
      return json({ ok: true }, 200, m ? await seat({ d: m.device }) : { "set-cookie": cookie("s", "", 0) });
    }
    case "admin/setup": {
      await limit("setup", ip, 10, 36e5);
      if (!same(sha(String(b.code || "")), setup_hash_default)) throw new Fail(403, "code", "Setup link tappu.");
      const a = await hashPw(goodPw(b.password));
      if (!(await db().setJSON("admin", a, { onlyIfNew: true })).modified) throw new Fail(409, "done", "Admin password already pettaru. Login avvandi.");
      return json({ ok: true }, 200, await adminSession(a.v));
    }
    case "admin/login": {
      await limit("admin", ip, 10, 9e5);
      const a = await get("admin");
      if (!a) throw new Fail(409, "setup", "Mundu setup link open chesi password pettandi.");
      if (!await checkPw(a, String(b.password || "").slice(0, 200))) throw new Fail(401, "wrong", "Password tappu.");
      return json({ ok: true }, 200, await adminSession(a.v));
    }
    // Forgot the admin password: a code goes to the owner's own Gmail from Settings, never to an address typed here.
    case "admin/forgot": {
      await limit("forgot", ip, 10, 36e5);
      const s = await settings();
      if (!await get("admin")) throw new Fail(409, "setup", "Mundu setup link open chesi password pettandi.");
      if (!s.gmail || !s.gmailPass) throw new Fail(503, "mail", "Gmail inka set avvaledu, anduke code raadu. Mee backup code vadandi.");
      await limit("forgot-all", "admin", 6, 36e5);
      const code = String(crypto2.randomInt(0, 1e6)).padStart(6, "0"), n = rid();
      await db().setJSON("aotp", { h: await mac("aotp" + n + code), n, x: Date.now() + 10 * 6e4 });
      await sendMail(
        s,
        s.gmail,
        `${code} - Admin password code`,
        `Admin password marchadaniki code: ${code}

Idi 10 nimishalu pani chestundi. Evariki cheppakandi.
Meeru adagakapothe ee email ni vadileyandi, mee password maaradu.`,
        `<div style="font-family:sans-serif;max-width:420px;color:#002119"><p>Admin password marchadaniki code:</p><p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p><p>Idi 10 nimishalu pani chestundi. Evariki cheppakandi.</p><p style="color:#667">Meeru adagakapothe ee email ni vadileyandi, mee password maaradu.</p></div>`
      );
      return json({ ok: true });
    }
    case "admin/reset": {
      await limit("areset", ip, 10, 9e5);
      const pw = goodAdminPw(b.password), raw = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
      if (!await get("admin")) throw new Fail(409, "setup", "Mundu setup link open chesi password pettandi.");
      let backup = false;
      if (/^\d{6}$/.test(raw)) {
        const o = await get("aotp");
        if (!o || o.x < Date.now()) throw new Fail(400, "old", "Code time ayipoyindi. Kotha code teesukondi.");
        if (!await takeSlot(`try/${o.n}`, 5)) throw new Fail(429, "old", "5 sarlu tappu code. Kotha code teesukondi.");
        if (!same(o.h, await mac("aotp" + o.n + raw))) throw new Fail(400, "otp", "Code tappu. Email lo unna 6 ankelu rayandi.");
        if (!(await db().set("used/" + o.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "Ee code vadesaru. Kotha code teesukondi.");
      } else {
        const k = await get("abackup");
        if (!k || !same(k.h, sha(raw))) throw new Fail(400, "otp", "Code tappu. Malli chusi rayandi.");
        if (!(await db().set("used/" + k.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "Ee backup code vadesaru.");
        await db().delete("abackup");
        backup = true;
      }
      const a = await hashPw(pw);
      await db().setJSON("admin", a);
      await db().delete("aotp");
      return json({ ok: true, backup }, 200, await adminSession(a.v));
    }
    case "admin/logout":
      return json({ ok: true }, 200, { "set-cookie": cookie("a", "", 0) });
  }
  throw new Fail(404, "none", "Not found");
}
__name(publicPost, "publicPost");
async function accessMail(o, s, url) {
  const link = `${url.origin}/#open=${await sign({ k: "l", e: o.email, s: o.season, n: rid(), x: Date.now() + 7 * DAY })}`;
  const rec = await get(`own/${eh(o.email)}/${o.season}`), last = rec?.until ? ` ${day(rec.until)} \u0C35\u0C30\u0C15\u0C41 \u0C1A\u0C42\u0C21\u0C35\u0C1A\u0C4D\u0C1A\u0C41.` : "";
  const t = [`${o.amount ? `\u0C2E\u0C40 \u20B9${o.amount} payment confirm \u0C05\u0C2F\u0C3F\u0C02\u0C26\u0C3F. ` : ""}${o.title} videos open \u0C05\u0C2F\u0C4D\u0C2F\u0C3E\u0C2F\u0C3F.${last}`, "\u0C15\u0C3F\u0C02\u0C26 button \u0C28\u0C4A\u0C15\u0C4D\u0C15\u0C3F\u0C24\u0C47 \u0C28\u0C47\u0C30\u0C41\u0C17\u0C3E login \u0C05\u0C2F\u0C3F videos \u0C1A\u0C42\u0C21\u0C35\u0C1A\u0C4D\u0C1A\u0C41."], end = "\u0C08 button \u0C12\u0C15\u0C38\u0C3E\u0C30\u0C47, 7 \u0C30\u0C4B\u0C1C\u0C41\u0C32 \u0C32\u0C4B\u0C2A\u0C41 \u0C2A\u0C28\u0C3F\u0C1A\u0C47\u0C38\u0C4D\u0C24\u0C41\u0C02\u0C26\u0C3F. \u0C26\u0C40\u0C28\u0C4D\u0C28\u0C3F \u0C0E\u0C35\u0C30\u0C3F\u0C15\u0C40 \u0C2A\u0C02\u0C2A\u0C15\u0C02\u0C21\u0C3F. \u0C24\u0C30\u0C4D\u0C35\u0C3E\u0C24 \u0C07\u0C26\u0C47 email, OTP \u0C24\u0C4B login \u0C05\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F.";
  return { subject: `\u0C2E\u0C40 videos open \u0C05\u0C2F\u0C4D\u0C2F\u0C3E\u0C2F\u0C3F - ${s.name || "LOKI EXPLAINS"}`, text: [...t, link, end].join("\n\n"), html: letter(t, "Videos \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F", link, end) };
}
__name(accessMail, "accessMail");
async function adminPost(path, req, url) {
  if (path === "admin/part") {
    const up = url.searchParams.get("up"), n = +url.searchParams.get("n");
    if (!HEX.test(up) || !Number.isInteger(n) || n < 0 || n > 2e3) throw new Fail(400, "bad", "Bad part");
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > PART) throw new Fail(400, "bad", "Bad part size");
    await media().set(`${up}/${n}`, buf);
    return json({ ok: true });
  }
  if (path === "admin/thumb") {
    const buf = await req.arrayBuffer(), h2 = new Uint8Array(buf.slice(0, 3));
    if (buf.byteLength > 2e6 || h2[0] !== 255 || h2[1] !== 216) throw new Fail(400, "bad", "Photo JPEG avvali.");
    const id = rid();
    await media().set("thumb-" + id, buf);
    return json({ thumb: id });
  }
  const b = await req.json().catch(() => ({}));
  if (path === "admin/video") {
    const old = b.id ? HEX.test(b.id) && await get("video/" + b.id) : null;
    if (b.id && !old) throw new Fail(404, "gone", "Video ledu.");
    const season = b.season || old?.season;
    if (old && season !== old.season && (old.yt || old.ig) && season !== EX) throw new Fail(400, "bad", "YouTube, Instagram links ni season lo pettalemu. Video file upload cheyandi.");
    if (season !== EX && !(HEX.test(season) && await get("season/" + season))) throw new Fail(404, "gone", "Season ledu.");
    const title = String(b.title || "").trim().slice(0, 150);
    if (!title) throw new Fail(400, "bad", "Title rayandi.");
    let file = old?.file || null, duration = old?.duration || 0;
    if (b.file) {
      const { up, size, mime } = b.file;
      if (!HEX.test(up) || !Number.isInteger(size) || size < 1 || !/^video\/[\w.+-]+$/.test(mime)) throw new Fail(400, "bad", "Video file sarigga ledu.");
      const { blobs } = await media().list({ prefix: up + "/" });
      if (blobs.length !== Math.ceil(size / PART)) throw new Fail(400, "bad", "Upload purthi kaledu. Malli try cheyandi.");
      if (file && file.up !== up) await dropMedia(file.up);
      file = { up, size, mime };
      duration = Math.max(0, Math.round(+b.file.duration || 0));
    }
    if (b.thumb && !HEX.test(b.thumb)) throw new Fail(400, "bad", "Photo sarigga ledu.");
    const v = { id: old?.id || rid(), season, title, desc: String(b.desc || "").trim().slice(0, 3e3), live: !!b.live, free: !!b.free, file, yt: old?.yt || "", ig: old?.ig || "", duration, thumb: b.thumb || old?.thumb || "", pos: old ? old.pos : nextPos(await videos()) };
    await db().setJSON("video/" + v.id, v);
    if (b.file && v.live && season !== EX) {
      const g = await get("season/" + season);
      if (g && !g.live && !g.hidden) await db().setJSON("season/" + season, { ...g, live: true });
    }
    return json({ id: v.id });
  }
  if (path === "admin/res") {
    if (b.del) {
      const v2 = HEX.test(b.id) && await get("res/" + b.id);
      if (!v2) throw new Fail(404, "gone", "Idi ippatike ledu.");
      await db().delete("res/" + v2.id);
      if (v2.file) await dropMedia(v2.file.up);
      return json({ ok: true });
    }
    const old = b.id ? HEX.test(b.id) && await get("res/" + b.id) : null, season = old?.season || b.season;
    if (b.id && !old) throw new Fail(404, "gone", "Idi ippatike ledu.");
    if (!(HEX.test(season) && await get("season/" + season))) throw new Fail(404, "gone", "Season ledu.");
    const title = String(b.title || "").trim().slice(0, 150), v = { id: old?.id || rid(), season, title, desc: String(b.desc || "").trim().slice(0, 500), url: "", file: old?.file || null, pos: old ? old.pos : nextPos(await resOf()) };
    if (b.file && !old) {
      const { up, size } = b.file, name = String(b.file.name || "").replace(/[\x00-\x1f\x7f/\\:*?"<>|\u202a-\u202e]/g, "_").slice(-150);
      if (!HEX.test(up) || !Number.isInteger(size) || size < 1 || !name) throw new Fail(400, "bad", "File sarigga ledu.");
      if ((await media().list({ prefix: up + "/" })).blobs.length !== Math.ceil(size / PART)) throw new Fail(400, "bad", "Upload purthi kaledu. Malli try cheyandi.");
      if (await room() + size > ROOM) {
        await dropMedia(up);
        throw new Fail(400, "room", "Website lo jaaga nindipoyindi. Paatha videos leda files delete chesi malli try cheyandi, leda Google Drive link pettandi.");
      }
      v.file = { up, size, name };
    } else if (!v.file) {
      let u;
      try {
        const t = String(b.url || "").trim();
        u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[\w.-]+:\d/.test(t) ? t : "https://" + t);
      } catch {
      }
      if (!u || !/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.href.length > 2e3) throw new Fail(400, "bad", "Link sarigga ledu. Udaharana: https://example.com");
      v.url = u.href;
    }
    if (!title) throw new Fail(400, "bad", "Peru rayandi.");
    await db().setJSON("res/" + v.id, v);
    return json({ id: v.id });
  }
  if (path === "admin/links") {
    const ids = [...new Set([...String(b.links || "").matchAll(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([\w-]{11})(?![\w-])/g)].map((m) => m[1]))].slice(0, 50);
    const reels = [...new Set([...String(b.links || "").matchAll(/instagram\.com\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]{5,40})/g)].map((m) => m[1]))].slice(0, 50);
    if (!ids.length && !reels.length) throw new Fail(400, "bad", "YouTube leda Instagram video links kanipinchaledu. Okko line lo okko link pettandi.");
    const have = await videos(), start = nextPos(have), fresh = ids.filter((id) => !have.some((v) => v.yt === id));
    await Promise.all(fresh.map(async (yt, i) => {
      const o = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + yt), { signal: AbortSignal.timeout(8e3) }).then((r) => r.ok ? r.json() : {}).catch(() => ({}));
      const id = rid();
      await db().setJSON("video/" + id, { id, season: EX, title: String(o.title || "LOKI EXPLAINS").slice(0, 150), desc: "", live: true, free: true, file: null, yt, duration: 0, thumb: "", pos: start + i });
    }));
    const newReels = reels.filter((c) => !have.some((v) => v.ig === c));
    await Promise.all(newReels.map((ig, i) => {
      const id = rid();
      return db().setJSON("video/" + id, { id, season: EX, title: "Instagram Reel", desc: "", live: true, free: true, file: null, yt: "", ig, duration: 0, thumb: "", pos: start + fresh.length + i });
    }));
    return json({ added: fresh.length + newReels.length, skipped: ids.length + reels.length - fresh.length - newReels.length });
  }
  if (path === "admin/season") {
    const old = b.id ? HEX.test(b.id) && await get("season/" + b.id) : null;
    if (b.id && !old) throw new Fail(404, "gone", "Season ledu.");
    const title = String(b.title || "").trim().slice(0, 100), price = Number(b.price), mrp = Number(b.mrp || b.price);
    if (!title) throw new Fail(400, "bad", "Season peru rayandi.");
    if (!Number.isInteger(price) || price < 1 || price > 1e5) throw new Fail(400, "bad", "Offer price \u20B91 nunchi undali (paise lekunda).");
    if (!Number.isInteger(mrp) || mrp < price || mrp > 1e5) throw new Fail(400, "bad", "Original price, offer price kante takkuva undakudadu.");
    if (b.ends && !/^\d{4}-\d\d-\d\d$/.test(b.ends)) throw new Fail(400, "bad", "Offer date sarigga ledu.");
    if (b.cover && !HEX.test(b.cover)) throw new Fail(400, "bad", "Photo sarigga ledu.");
    const months = b.months === void 0 ? old?.months || 0 : Number(b.months || 0);
    if (!Number.isInteger(months) || months < 0 || months > 60) throw new Fail(400, "bad", "Validity 0 nunchi 60 nelalu varaku undali.");
    const keep = b.seats === void 0 || old?.seats && b.seats === b.seatsWas, seats = keep ? old?.seats || 0 : Number(b.seats || 0);
    if (!Number.isInteger(seats) || seats < 0 || seats > 1e5) throw new Fail(400, "bad", "Seats 1 nunchi undali. Limit vaddante khaaliga vadileyandi.");
    const v = { seats, seatStop: b.seatStop === void 0 ? !!old?.seatStop : !!b.seatStop, months, id: old?.id || rid(), ends: b.ends || "", cover: b.cover === "" ? "" : b.cover || old?.cover || "", title, price, mrp, desc: String(b.desc || "").trim().slice(0, 3e3), live: !!b.live, hidden: !b.live, pos: old ? old.pos : nextPos(await seasons()) };
    if (!keep) for (const x of (await db().list({ prefix: `seat/${v.id}/` })).blobs) await db().delete(x.key);
    await db().setJSON("season/" + v.id, v);
    return json({ id: v.id });
  }
  if (path === "admin/season-delete") {
    const v = HEX.test(b.id) && await get("season/" + b.id);
    if (!v) throw new Fail(404, "gone", "Season ledu.");
    if ((await videos()).some((x) => x.season === v.id)) throw new Fail(409, "bad", "Mundu ee season lo videos delete cheyandi.");
    if ((await resOf()).some((x) => x.season === v.id)) throw new Fail(409, "bad", "Mundu ee season lo files, links delete cheyandi.");
    await db().delete("season/" + v.id);
    return json({ ok: true });
  }
  if (path === "admin/order") {
    const kind = b.kind === "season" ? "season" : b.kind === "res" ? "res" : "video", all = kind === "season" ? await seasons() : (await (kind === "res" ? resOf() : videos())).filter((v) => v.season === b.season), ids = Array.isArray(b.ids) ? b.ids : [];
    if (ids.length !== all.length || !all.every((v) => ids.includes(v.id))) throw new Fail(409, "bad", "Page refresh chesi malli try cheyandi.");
    const spots = all.map((v) => v.pos).sort((x, y) => x - y);
    await Promise.all(all.map((v) => {
      const pos = spots[ids.indexOf(v.id)];
      return pos === v.pos ? 0 : db().setJSON(`${kind}/${v.id}`, { ...v, pos });
    }));
    return json({ ok: true });
  }
  if (path === "admin/video-clear") {
    const v = HEX.test(b.id) && await get("video/" + b.id);
    if (!v || !v.file) throw new Fail(404, "gone", "Video ledu.");
    await db().setJSON("video/" + v.id, { ...v, file: null, duration: 0, thumb: "" });
    await dropMedia(v.file.up);
    return json({ ok: true });
  }
  if (path === "admin/delete") {
    const v = HEX.test(b.id) && await get("video/" + b.id);
    if (!v) throw new Fail(404, "gone", "Video ledu.");
    await db().delete("video/" + v.id);
    if (v.file) await dropMedia(v.file.up);
    return json({ ok: true });
  }
  if (path === "admin/settings") {
    const s = await settings(), was = s.gmail;
    const set = /* @__PURE__ */ __name((k, re, msg) => {
      if (b[k]) {
        const x = String(b[k]).replace(/\s/g, "");
        if (!re.test(x)) throw new Fail(400, "bad", msg);
        s[k] = x;
      }
    }, "set");
    set("rzpId", /^rzp_(test|live)_\w+$/, "Razorpay Key ID 'rzp_live_' leda 'rzp_test_' tho modalavvali.");
    set("rzpSecret", /^\w{10,}$/, "Razorpay Key Secret sarigga ledu.");
    set("gmail", /^[^\s@]+@[^\s@]+\.\w+$/, "Gmail address sarigga ledu.");
    set("gmailPass", /^[a-z]{16}$/i, "Gmail App Password 16 aksharalu untundi.");
    if (b.upiId !== void 0) {
      const x = String(b.upiId).replace(/\s/g, "");
      if (x && !/^[\w.-]{2,200}@[a-z][a-z0-9]{1,60}$/i.test(x)) throw new Fail(400, "bad", "UPI ID sarigga ledu. Udaharana: name@okaxis");
      s.upiId = x;
    }
    if (b.upiName !== void 0) s.upiName = String(b.upiName).trim().replace(/[<>"&]/g, "").slice(0, 60);
    if (b.support !== void 0) s.support = b.support ? goodEmail(b.support) : "";
    for (const k of ["refund", "about", "address"]) if (b[k] !== void 0) s[k] = String(b[k]).trim().slice(0, 3e3);
    await db().setJSON("settings", s);
    let mail = "";
    if (s.gmail && s.gmailPass && (b.gmailPass || s.gmail !== was || s.mailBad)) try {
      await sendMail(s, s.gmail, "LOKI EXPLAINS test email", "OTP email pani chestundi.");
      mail = "ok";
    } catch (e) {
      mail = e.message;
    }
    return json({ ok: true, mail });
  }
  if (path === "admin/site") {
    const s = await settings(), name = String(b.name || "").trim().slice(0, 60);
    if (!name) throw new Fail(400, "bad", "Website peru rayandi.");
    if (b.logo && !HEX.test(b.logo)) throw new Fail(400, "bad", "Logo sarigga ledu.");
    const links = (Array.isArray(b.links) ? b.links : []).slice(0, 12).map((l) => ({ label: String(l.label || "").trim().slice(0, 60), url: String(l.url || "").trim().slice(0, 500) })).filter((l) => l.label || l.url);
    for (const l of links) if (!l.label || !/^https:\/\/[^\s"'<>]+$/.test(l.url)) throw new Fail(400, "bad", `Link ki peru, https:// tho address rendu undali: ${l.label || l.url}`);
    const h2 = b.hero ? HEX.test(b.hero) && await get("video/" + b.hero) : null;
    if (b.hero && !(h2 && h2.file && h2.season === EX)) throw new Fail(400, "bad", "Paina pettadaniki upload chesina example video enchukondi.");
    await db().setJSON("settings", { ...s, name, logo: b.logo || s.logo || "", links, hero: h2 ? h2.id : "" });
    return json({ ok: true });
  }
  if (path === "admin/design") {
    const s = await settings(), t = /* @__PURE__ */ __name((x, n) => String(x || "").trim().slice(0, n), "t"), url2 = /* @__PURE__ */ __name((x, what) => {
      x = t(x, 500);
      if (x && !/^(https:\/\/[^\s"'<>]+|#[a-z0-9-]+)$/.test(x)) throw new Fail(400, "bad", `${what}: link https:// tho modalavvali.`);
      return x;
    }, "url");
    if (b.colors) {
      for (const k of ["main", "btn", "bg"]) if (!HEXC.test(b.colors[k])) throw new Fail(400, "bad", "Rangu sarigga ledu.");
      s.colors = { main: b.colors.main, btn: b.colors.btn, bg: b.colors.bg };
    }
    if (b.banner?.photo && !HEX.test(b.banner.photo)) throw new Fail(400, "bad", "Photo sarigga ledu.");
    if (b.banner) s.banner = { photo: b.banner.photo ?? s.banner?.photo ?? "", on: !!b.banner.on, te: t(b.banner.te, 200), en: t(b.banner.en, 200), url: url2(b.banner.url, "Offer line") };
    if (b.wa !== void 0) {
      const n = String(b.wa).replace(/\D/g, "");
      if (n && (n.length < 10 || n.length > 15)) throw new Fail(400, "bad", "WhatsApp number 91 tho kalipi rayandi.");
      s.wa = n.length === 10 ? "91" + n : n;
    }
    if (b.parts) {
      if (!Array.isArray(b.parts) || b.parts.length > 30 || !PARTS.every((p) => b.parts.some((x) => x.id === p))) throw new Fail(400, "bad", "Sections sarigga levu.");
      s.parts = b.parts.map((p) => {
        if (PARTS.includes(p.id)) return { id: p.id, on: p.id === "seasons" || !!p.on };
        const yt = p.yt ? /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/|^)([\w-]{11})(?![\w-])/.exec(String(p.yt)) : null;
        if (p.yt && !yt) throw new Fail(400, "bad", "Section lo YouTube link sarigga ledu.");
        const o = { id: HEX.test(p.id) ? p.id : rid(), on: !!p.on, h: t(p.h, 150), hEn: t(p.hEn, 150), p: t(p.p, 3e3), pEn: t(p.pEn, 3e3), btn: t(p.btn, 80), btnEn: t(p.btnEn, 80), url: url2(p.url, "Section button"), yt: yt ? yt[1] : "", photo: HEX.test(p.photo) ? p.photo : "" };
        if (!o.h && !o.p && !o.photo && !o.yt) throw new Fail(400, "bad", "Section khaaliga undi. Heading leda text rayandi.");
        return o;
      });
    }
    await db().setJSON("settings", s);
    return json({ ok: true });
  }
  if (path === "admin/coupon") {
    const code = String(b.code || "").trim().toUpperCase(), pct = Number(b.pct), max = Number(b.max || 0);
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new Fail(400, "bad", "Coupon code: English aksharalu, numbers matrame. Udaharana LOKI20.");
    if (!Number.isInteger(pct) || pct < 1 || pct > 99) throw new Fail(400, "bad", "Taggimpu 1 nunchi 99% varaku undali.");
    if (!Number.isInteger(max) || max < 0) throw new Fail(400, "bad", "Entha mandi ane number sarigga ledu.");
    if (b.season && !(HEX.test(b.season) && await get("season/" + b.season))) throw new Fail(404, "gone", "Season ledu.");
    if (b.ends && !/^\d{4}-\d\d-\d\d$/.test(b.ends)) throw new Fail(400, "bad", "Date sarigga ledu.");
    const old = await get("coupon/" + code);
    await db().setJSON("coupon/" + code, { code, pct, max, season: b.season || "", ends: b.ends || "", on: b.on !== false, pos: old?.pos ?? Date.now() });
    return json({ ok: true });
  }
  if (path === "admin/coupon-delete") {
    if (/^[A-Z0-9]{3,20}$/.test(b.code)) await db().delete("coupon/" + b.code);
    return json({ ok: true });
  }
  if (path === "admin/words") {
    const words = {};
    for (const l of ["te", "en"]) {
      words[l] = {};
      for (const [k, v] of Object.entries(b[l] || {}).slice(0, 300)) if (/^\w{1,30}$/.test(k) && typeof v === "string" && v.trim()) words[l][k] = v.trim().replace(/[<>]/g, "").replace(/"/g, "\u201D").slice(0, 5e3);
    }
    await db().setJSON("words", words);
    return json({ ok: true });
  }
  if (path === "admin/testmail") {
    const s = await settings();
    await sendMail(s, s.gmail, "LOKI EXPLAINS test email", "OTP email pani chestundi.");
    return json({ ok: true, to: s.gmail });
  }
  if (path === "admin/testpay") {
    const s = await settings();
    if (!s.rzpId || !s.rzpSecret) throw new Fail(400, "bad", "Razorpay keys save cheyandi.");
    await rzp(s, "/payments?count=1");
    return json({ ok: true, test: isTest(s) });
  }
  if (path === "admin/password" || path === "admin/backup") {
    await limit("apw", "admin", 10, 9e5);
    if (!await checkPw(await get("admin"), String(b.old || "").slice(0, 200))) throw new Fail(400, "wrong", "Ippati password tappu.");
    if (path === "admin/password") {
      const a = await hashPw(goodAdminPw(b.password));
      await db().setJSON("admin", a);
      return json({ ok: true }, 200, await adminSession(a.v));
    }
    const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", c = Array.from({ length: 16 }, () => abc[crypto2.randomInt(abc.length)]).join("");
    await db().setJSON("abackup", { h: sha(c), n: rid(), at: Date.now() });
    return json({ code: c.match(/.{4}/g).join("-") });
  }
  if (path === "admin/move") {
    const from = goodEmail(b.from), to = goodEmail(b.to);
    if (from === to) throw new Fail(400, "bad", "Rendu emails okate unnayi.");
    const own = (await db().list({ prefix: `own/${eh(from)}/` })).blobs, pend = (await db().list({ prefix: `pend/${eh(from)}/` })).blobs;
    if (!own.length && !pend.length) throw new Fail(404, "none", "Paatha email tho emi konaledu. Sales list lo chudandi.");
    for (const x of own) {
      const rec = await get(x.key), k = `own/${eh(to)}/${rec.season}`, have = await get(k);
      if (!have || have.test && !rec.test || until(rec) > until(have)) await db().setJSON(k, rec);
      await db().delete(x.key);
    }
    for (const x of pend) {
      const id = x.key.split("/").pop(), o = await get("order/" + id);
      if (o) {
        await db().setJSON("order/" + id, { ...o, email: to });
        await db().set(`pend/${eh(to)}/${id}`, "1");
      }
      await db().delete(x.key);
    }
    for (const x of (await db().list({ prefix: "sale/" })).blobs) {
      const r = await get(x.key);
      if (r?.email === from) await db().setJSON(x.key, { ...r, email: to });
    }
    for (const x of (await db().list({ prefix: `ask/${eh(from)}/` })).blobs) {
      const r = await get(x.key);
      await db().setJSON(askKey(to, r.id), { ...r, email: to });
      await db().delete(x.key);
    }
    for (const r of await list("rev/")) if (r.email === from) {
      const id = `${r.season}-${eh(to)}`;
      if (!await get("rev/" + id)) await db().setJSON("rev/" + id, { ...r, id, email: to });
      await db().delete("rev/" + r.id);
    }
    for (let n = 0; n < MAX_DEVICES; n++) await db().delete(devKey(from, n));
    await db().delete("otp/" + eh(from));
    return json({ moved: own.length });
  }
  if (path === "admin/devices") {
    const email = goodEmail(b.email), had = (await devices(email)).length;
    for (let n = 0; n < MAX_DEVICES; n++) await db().delete(devKey(email, n));
    for (const x of (await db().list({ prefix: `devnew/${eh(email)}/` })).blobs) await db().delete(x.key);
    return json({ had });
  }
  if (path === "admin/resend") {
    const x = /^\w{6,60}$/.test(b.id) && await get("sale/" + b.id), s = await settings();
    const own = x && await get(`own/${eh(x.email)}/${x.season}`);
    if (!own) throw new Fail(404, "gone", "Ee order ki access ledu. Page refresh cheyandi.");
    if (!alive(own)) throw new Fail(400, "bad", "Ee customer validity ayipoyindi. Malli ivvali ante Free access lo ivvandi.");
    const m = await accessMail(x, s, url);
    await sendMail(s, x.email, m.subject, m.text, m.html);
    return json({ email: x.email });
  }
  if (path === "admin/doubt") {
    const k = `ask/${String(b.key || "")}`, o = /^ask\/[0-9a-f]{40}\/[0-9a-f]{16}$/.test(k) && await get(k);
    if (!o) throw new Fail(404, "gone", "Ee doubt ippudu ledu. Page refresh cheyandi.");
    if (b.del === true) {
      await db().delete(k);
      return json({ ok: true });
    }
    if (typeof b.pub === "boolean" && b.text === void 0) {
      await db().setJSON(k, { ...o, pub: b.pub });
      return json({ ok: true });
    }
    const text = String(b.text || "").trim().slice(0, 3e3);
    if (!text) throw new Fail(400, "text", "Answer rayandi.");
    if (b.last !== o.last) throw new Fail(409, "changed", "Customer ippude inko message pampincharu. Page refresh chesi chudandi.");
    const now = Date.now();
    await db().setJSON(k, { ...o, msgs: [...o.msgs, { by: "o", text, at: now }], open: false, unread: true, pub: b.pub !== false, last: now });
    let mailed = true;
    try {
      const st = await settings(), u = new URL(req.url).origin + "/#doubts", l = ["\u0C2E\u0C40 doubt \u0C15\u0C3F answer \u0C35\u0C1A\u0C4D\u0C1A\u0C3F\u0C02\u0C26\u0C3F.", text];
      await sendMail(st, o.email, "\u0C2E\u0C40 doubt \u0C15\u0C3F answer \u0C35\u0C1A\u0C4D\u0C1A\u0C3F\u0C02\u0C26\u0C3F", l.join("\n\n") + "\n\n" + u, letter(l, "Doubts \u0C1A\u0C42\u0C21\u0C02\u0C21\u0C3F", u));
    } catch (e) {
      console.error("answer mail", e.message);
      mailed = false;
    }
    return json({ ok: true, mailed });
  }
  if (path === "admin/review") {
    const r = /^[0-9a-f]{16}-[0-9a-f]{40}$/.test(b.id) && await get("rev/" + b.id);
    if (!r) throw new Fail(404, "gone", "Ee review ippudu ledu. Page refresh cheyandi.");
    if (b.del === true) await db().delete("rev/" + r.id);
    else if (b.ok === true && b.at !== r.at) throw new Fail(409, "changed", "Customer ee review ni ippude marcharu. Page refresh chesi malli chadavandi.");
    else await db().setJSON("rev/" + r.id, { ...r, ok: b.ok === true });
    return json({ ok: true });
  }
  if (path === "admin/claim") {
    const o = UPI_ID.test(b.id) && await get("order/" + b.id), chk = o && o.state === "chk", c = o && (chk ? o : await get(claimKey(o)));
    if (!c) throw new Fail(404, "gone", "Idi ippatike ayipoyindi. Page refresh cheyandi.");
    const s = await settings(), brand = s.name || "LOKI EXPLAINS";
    if (chk && b.ok !== true) {
      await db().delete("chk/" + o.utr);
      await db().setJSON("order/" + o.id, { ...o, state: "no", utr: "" });
      return json({ ok: true, mailed: true, quiet: true, email: o.email });
    }
    if (chk && !(await db().set("utr/" + o.utr, o.id, { onlyIfNew: true })).modified) throw new Fail(409, "dup", "Ee UTR vere order ki vaadesaru.");
    if (chk) await db().delete("chk/" + o.utr);
    let mailed = true, subject, text, html;
    if (b.ok === true) {
      await grant(c, "UPI " + c.utr);
      await db().setJSON("order/" + o.id, { ...c, state: "ok" });
      ({ subject, text, html } = await accessMail(c, s, url));
    } else {
      await db().setJSON("order/" + o.id, { ...o, state: "no", utr: "" });
      await db().delete("utr/" + c.utr);
      const t = [`\u0C2E\u0C40\u0C30\u0C41 \u0C2A\u0C02\u0C2A\u0C3F\u0C28 UTR ${c.utr} \u0C24\u0C4B \u20B9${o.amount} payment \u0C2E\u0C3E\u0C15\u0C41 \u0C15\u0C28\u0C3F\u0C2A\u0C3F\u0C02\u0C1A\u0C32\u0C47\u0C26\u0C41.`, "UTR number \u0C38\u0C30\u0C3F\u0C1A\u0C42\u0C38\u0C41\u0C15\u0C41\u0C28\u0C3F website \u0C32\u0C4B \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C2A\u0C02\u0C2A\u0C02\u0C21\u0C3F. \u0C21\u0C2C\u0C4D\u0C2C\u0C41 \u0C15\u0C1F\u0C4D \u0C05\u0C2F\u0C3F \u0C09\u0C02\u0C1F\u0C47 \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C15\u0C1F\u0C4D\u0C1F\u0C15\u0C02\u0C21\u0C3F, \u0C08 email \u0C15\u0C3F payment screenshot \u0C24\u0C4B reply \u0C07\u0C35\u0C4D\u0C35\u0C02\u0C21\u0C3F."];
      subject = `\u0C2E\u0C40 payment \u0C15\u0C28\u0C3F\u0C2A\u0C3F\u0C02\u0C1A\u0C32\u0C47\u0C26\u0C41 - ${brand}`;
      text = [...t, url.origin].join("\n\n");
      html = letter(t, "Website \u0C24\u0C46\u0C30\u0C35\u0C02\u0C21\u0C3F", url.origin);
    }
    await db().delete(claimKey(o));
    try {
      await sendMail(s, o.email, subject, text, html);
    } catch {
      mailed = false;
    }
    return json({ ok: true, mailed, email: o.email });
  }
  if (path === "admin/push") {
    if (b.off) {
      await db().delete("push/" + sha(b.off).slice(0, 24));
      return json({ ok: true });
    }
    let u;
    try {
      u = new URL(b.endpoint);
    } catch {
    }
    const okHost = u && (u.protocol === "https:" && PUSH_HOST.test(u.hostname) || env("TEST_PUSH") && u.hostname === "localhost");
    if (!okHost || u.href.length > 1e3 || !/^[\w-]{86,88}$/.test(b.p256dh) || !/^[\w-]{22,24}$/.test(b.auth)) throw new Fail(400, "bad", "Ee browser notifications ki saripovatledu. Chrome lo open cheyandi.");
    const id = sha(b.endpoint).slice(0, 24), isNew = !await get("push/" + id);
    if (isNew && (await list("push/")).length >= 8) throw new Fail(409, "many", "Ippatike 8 phones lo ON undi. Oka daanilo OFF cheyandi.");
    if (isNew) await db().setJSON("push/" + id, { id, endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth, at: Date.now() });
    if ((isNew || b.test) && !await tell("Notifications ON ayyayi", "Evaraina konagane ikkada ilaa vastundi.", "test", id)) {
      if (isNew) await db().delete("push/" + id);
      throw new Fail(502, "push", "Notification vellaledu. Konchem sepu aagi malli try cheyandi.");
    }
    return json({ ok: true });
  }
  if (path === "admin/bank") {
    const s = await settings();
    if (b.act === "new") {
      s.bankKey = crypto2.randomBytes(16).toString("hex");
      s.bankOn = true;
      await db().delete("bank-last");
      await db().delete("bank-ok");
    } else if (b.act === "on" || b.act === "off") s.bankOn = b.act === "on";
    else if (b.act === "test") return json(readSms(b.text));
    else throw new Fail(400, "bad", "Malli try cheyandi.");
    await db().setJSON("settings", s);
    return json({ ok: true });
  }
  if (path === "admin/grant") {
    const email = goodEmail(b.email), v = HEX.test(b.season) && await get("season/" + b.season);
    if (!v) throw new Fail(404, "gone", "Season enchukondi.");
    await grant({ id: "manual_" + rid(), email, season: v.id, title: v.title, amount: 0, manual: true, months: v.months || 0 }, "");
    return json({ ok: true });
  }
  throw new Fail(404, "none", "Not found");
}
__name(adminPost, "adminPost");
var api_default = /* @__PURE__ */ __name(async (req, context) => {
  const url = new URL(req.url), path = url.pathname.replace(/^\/api\//, ""), ip = context?.ip || "0";
  SITE = url.origin;
  try {
    if (req.method === "GET") {
      let m;
      if (m = /^stream\/([0-9a-f]{16})$/.exec(path)) return await stream(req, m[1]);
      if (m = /^file\/([0-9a-f]{16})$/.exec(path)) return await sendFile(req, m[1]);
      if (m = /^thumb\/([0-9a-f]{16})$/.exec(path)) {
        const t = await media().get("thumb-" + m[1], { type: "arrayBuffer" });
        return t ? new Response(t, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } }) : new Response("Not found", { status: 404 });
      }
      if (path === "catalog") {
        const [all, groups, s, who, words, cps, revs, asks] = await Promise.all([videos(), seasons(), settings(), me(req), get("words"), list("coupon/"), list("rev/"), list("ask/")]);
        const res = who ? await resOf() : [], mine = who ? await bought(who.email, s) : [], own = mine.filter(alive).map((r) => r.season), end = /* @__PURE__ */ __name((id) => mine.find((r) => r.season === id)?.until || 0, "end"), shown = all.filter(ready);
        const hero = shown.find((v) => v.id === s.hero && v.file && v.season === EX);
        return json({
          site: { ...look(s), hero: hero ? pub(hero) : null, words: words || {} },
          examples: shown.filter((v) => v.season === EX).map(pub),
          seasons: groups.map((g) => ({ id: g.id, title: g.title, desc: g.desc, mrp: g.mrp, price: priceOf(g), ends: g.ends && offerOn(g) && priceOf(g) < g.mrp ? g.ends : "", left: g.left === null || !g.seatStop && priceOf(g) >= g.mrp ? null : g.left, stop: !!g.seatStop, full: !!full(g), cover: g.cover ? `/api/thumb/${g.cover}` : "", live: g.live, owned: own.includes(g.id), months: g.months || 0, until: end(g.id), lessons: shown.filter((v) => v.season === g.id).map(pub), files: own.includes(g.id) ? res.filter((x) => x.season === g.id).map(resPub) : [] })).filter((g) => g.lessons.length && (g.live || g.owned)),
          coupons: cps.some((c) => c.on && (!c.ends || offerOn(c))),
          qa: asks.filter((o) => o.pub).sort((x, y) => y.last - x.last).slice(0, 60).map(askPub),
          answers: who ? asks.filter((o) => o.email === who.email && o.unread).length : 0,
          reviews: revs.filter((r) => r.ok).sort((x, y) => y.at - x.at).slice(0, 30).map(({ season, stars, text, name }) => ({ season, stars, text, name })),
          mine: who ? Object.fromEntries(revs.filter((r) => r.email === who.email).map(({ season, stars, text, name }) => [season, { stars, text, name }])) : {},
          me: who && { email: who.email },
          ready: !!payBy(s),
          upi: payBy(s) === "upi",
          test: isTest(s) && payBy(s) !== "upi",
          support: s.support || "",
          refund: s.refund || "",
          about: s.about || "",
          address: s.address || ""
        });
      }
      if (path === "admin/data") {
        if (!await isAdmin(req)) return json({ admin: false, setup: !await get("admin") });
        await seed();
        const s = await settings(), { blobs } = await db().list({ prefix: "sale/" });
        const sales = (await Promise.all(blobs.map((b) => get(b.key)))).filter(Boolean).sort((a, b) => b.at - a.at);
        return json({
          admin: true,
          site: { ...look(s), hero: s.hero || "" },
          words: await get("words") || {},
          seasons: (await seasons()).map((x) => ({ ...x, img: x.cover ? `/api/thumb/${x.cover}` : "", over: !offerOn(x) })),
          coupons: await Promise.all((await list("coupon/")).map(async (c) => ({ ...c, used: (await db().list({ prefix: `cuse/${c.code}/` })).blobs.length }))),
          videos: (await videos()).map((v) => ({ ...pub(v), season: v.season, ready: ready(v), live: v.live, size: v.file?.size || 0, thumbId: v.thumb })),
          partSize: PART,
          settings: { upiId: s.upiId || "", upiName: s.upiName || "", payBy: payBy(s), mailBad: !!s.mailBad, rzpId: s.rzpId || "", hasRzpSecret: !!s.rzpSecret, gmail: s.gmail || "", hasGmailPass: !!s.gmailPass, support: s.support || "", refund: s.refund || "", about: s.about || "", address: s.address || "", test: isTest(s), backup: !!await get("abackup") },
          res: (await resOf()).map((x) => ({ ...resPub(x), season: x.season })),
          room: ROOM - await room(),
          push: (await pushKeys()).pub,
          pushIds: (await list("push/")).map((x) => x.id),
          asks: (await list("ask/")).sort((x, y) => y.open - x.open || (x.open ? x.last - y.last : y.last - x.last)).slice(0, 300).map((o) => ({ ...o, key: `${eh(o.email)}/${o.id}` })),
          reviews: (await list("rev/")).sort((x, y) => x.ok - y.ok || y.at - x.at).slice(0, 200),
          total: sales.filter((x) => !x.test).reduce((a, x) => a + x.amount, 0),
          count: sales.filter((x) => !x.test && !x.manual).length,
          bank: { url: s.bankKey ? `${url.origin}/api/bank-sms/${s.bankKey}` : "", on: !!s.bankOn, ok: !!await get("bank-ok"), last: await get("bank-last") },
          checks: (await Promise.all((await db().list({ prefix: "chk/" })).blobs.slice(-200).map(async (x) => get("order/" + await db().get(x.key))))).filter((o) => o && o.state === "chk").sort((x, y) => y.paidAt - x.paidAt).slice(0, 50).map(({ id, email, amount, utr, paidAt }) => ({ id, email, amount, utr, at: paidAt })),
          claims: (await claims()).sort((a, b) => a.paidAt - b.paidAt).map(({ id, email, title, amount, coupon: coupon2, utr, paidAt }) => ({ id, email, title, amount, coupon: coupon2, utr, at: paidAt })),
          sales: sales.slice(0, 200).map(({ order, email, title, amount, at, test, manual, coupon: coupon2, payment, until: until2 }) => ({ id: order, email, title, amount, at, until: until2, test, manual, coupon: coupon2, payment }))
        });
      }
    }
    if (req.method === "POST") {
      const bk = /^bank-sms\/([0-9a-f]{32})$/.exec(path);
      if (bk) return await bankSms(bk[1], req, url);
      if (req.headers.get("x-app") !== "loki") throw new Fail(403, "csrf", "Blocked");
      if (path.startsWith("admin/") && !["admin/login", "admin/setup", "admin/logout", "admin/forgot", "admin/reset"].includes(path)) {
        if (!await isAdmin(req)) throw new Fail(401, "admin", "Admin login avvandi.");
        return await adminPost(path, req, url);
      }
      return await publicPost(path, req, ip);
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message, code: e.code }, e.status);
    console.error(e);
    return json({ error: "\u0C0F\u0C26\u0C4B \u0C24\u0C2A\u0C4D\u0C2A\u0C41 \u0C1C\u0C30\u0C3F\u0C17\u0C3F\u0C02\u0C26\u0C3F. \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C2A\u0C4D\u0C30\u0C2F\u0C24\u0C4D\u0C28\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F.", code: "server" }, 500);
  }
}, "default");

// worker/index.js
var Shop = class extends DurableObject {
  static {
    __name(this, "Shop");
  }
  constructor(ctx, env2) {
    super(ctx, env2);
    globalThis.TEST_ENV = env2;
    useStorage(ctx.storage);
  }
  fetch(req) {
    return api_default(req, { ip: req.headers.get("cf-connecting-ip") || "0" });
  }
};
var lastCatalog = "";
var index_default = {
  async fetch(req, env2) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith("/api/")) return env2.ASSETS.fetch(req);
    const ask = /* @__PURE__ */ __name(() => env2.SHOP.get(env2.SHOP.idFromName("main"), { locationHint: "apac" }).fetch(req), "ask");
    if (req.method !== "GET") return ask();
    const plain = pathname === "/api/catalog" && !req.headers.get("cookie");
    for (let i = 0; ; i++) {
      let r, err;
      try {
        r = await ask();
      } catch (e) {
        err = e;
      }
      if (r && r.status < 500) {
        if (plain) {
          const t = await r.text();
          lastCatalog = t;
          return new Response(t, r);
        }
        return r;
      }
      if (i < 2) {
        await new Promise((k) => setTimeout(k, 200 * (i + 1)));
        continue;
      }
      console.error("shop unavailable", pathname, err?.message || r?.status);
      if (plain && lastCatalog) return new Response(lastCatalog, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      return r || new Response(JSON.stringify({ error: "Server \u0C15\u0C4A\u0C02\u0C1A\u0C46\u0C02 busy \u0C17\u0C3E \u0C09\u0C02\u0C26\u0C3F. \u0C2E\u0C33\u0C4D\u0C32\u0C40 \u0C2A\u0C4D\u0C30\u0C2F\u0C24\u0C4D\u0C28\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F.", code: "server" }), { status: 503, headers: { "content-type": "application/json; charset=utf-8", "retry-after": "5" } });
    }
  }
};
export {
  Shop,
  index_default as default
};
//# sourceMappingURL=index.js.map
