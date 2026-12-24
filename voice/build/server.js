var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// server.js
import { DurableObject } from "cloudflare:workers";
import APP from "./24173a56ac5c664fc15e05089ce6f3bc6d8b5ddd-app.html";
import TTS from "./c6c3ed5d86b79a316c319212edfcfa53ddcdd846-tts.txt";
var DAY = 864e5;
var enc = new TextEncoder();
var hex = /* @__PURE__ */ __name((b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""), "hex");
var rnd = /* @__PURE__ */ __name((n) => hex(crypto.getRandomValues(new Uint8Array(n))), "rnd");
var sha = /* @__PURE__ */ __name(async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s))), "sha");
var pw = /* @__PURE__ */ __name(async (p, salt) => hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 1e5 }, await crypto.subtle.importKey("raw", enc.encode(p), "PBKDF2", false, ["deriveBits"]), 256)), "pw");
var CSP = "default-src 'self'; script-src 'self' blob: 'unsafe-inline' 'wasm-unsafe-eval' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; connect-src 'self' blob: https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src blob:; worker-src 'self' blob: https://cdn.jsdelivr.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
var sec = /* @__PURE__ */ __name((t) => ({ "content-type": t, "content-security-policy": CSP, "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "cache-control": "no-cache", "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" }), "sec");
var J = /* @__PURE__ */ __name((o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...h } }), "J");
var Err = class extends Error {
  static {
    __name(this, "Err");
  }
  constructor(m, s = 400) {
    super(m);
    this.s = s;
  }
};
var DEF = {
  upi: "",
  payee: "Loki Voice",
  whatsapp: "917093271968",
  hdCap: 9e5,
  hdRate: 4,
  gemAll: false,
  share: 50,
  days: 30,
  plans: { free: { name: "Free", price: 0, credits: 5e3 }, pro: { name: "Pro", price: 199, credits: 1e5 }, extra: { name: "Extra Pro", price: 499, credits: 4e5 } }
};
var HD = "Achernar Aoede Autonoe Callirrhoe Despina Erinome Gacrux Kore Laomedeia Leda Pulcherrima Sulafat Vindemiatrix Zephyr Achird Algenib Algieba Alnilam Charon Enceladus Fenrir Iapetus Orus Puck Rasalgethi Sadachbia Sadaltager Schedar Umbriel Zubenelgenubi".split(" ");
var LANGS = ["te-IN", "hi-IN", "ta-IN", "kn-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN", "en-IN", "en-US", "en-GB", "es-ES", "fr-FR", "de-DE", "ja-JP"];
var OPEN = ["padmavathi", "venkatesh", "kristin", "ljspeech", "bryce", "john", "norman", "cori", "ald", "siwis", "thorsten"];
var KOKO = "af_heart af_bella af_nicole af_sarah af_aoede af_kore af_alloy af_nova af_sky af_jessica af_river am_michael am_fenrir am_puck am_onyx am_echo am_eric am_liam am_adam bf_emma bf_isabella bf_alice bf_lily bm_george bm_fable bm_lewis bm_daniel hf_alpha hf_beta hm_omega hm_psi ef_dora em_alex ff_siwis if_sara im_nicola pf_dora pm_alex".split(" ");
var OSLR = { te: 39, kn: 45, ta: 40, ml: 38, mr: 9, gu: 35 };
var STYLE = { natural: "natural, clear and warm narration", excited: "excited, high energy", calm: "calm and soothing", story: "engaging storyteller, expressive", news: "confident news presenter", sad: "sad and emotional" };
var HF = "https://huggingface.co/";
var G = "https://generativelanguage.googleapis.com/v1beta/";
var b64 = /* @__PURE__ */ __name((s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0)), "b64");
function pcm(b) {
  if (String.fromCharCode(...b.slice(0, 4)) !== "RIFF") return b;
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  let o = 12;
  while (o + 8 < b.length) {
    const n = v.getUint32(o + 4, true);
    if (String.fromCharCode(...b.slice(o, o + 4)) === "data") return b.subarray(o + 8, Math.min(b.length, o + 8 + n));
    o += 8 + n + (n & 1);
  }
  return b.subarray(44);
}
__name(pcm, "pcm");
function wavHead(n, sr) {
  const b = new DataView(new ArrayBuffer(44)), w = /* @__PURE__ */ __name((o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))), "w");
  w(0, "RIFF");
  b.setUint32(4, 36 + n, true);
  w(8, "WAVEfmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, sr, true);
  b.setUint32(28, sr * 2, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  w(36, "data");
  b.setUint32(40, n, true);
  return b.buffer;
}
__name(wavHead, "wavHead");
var Voice = class extends DurableObject {
  static {
    __name(this, "Voice");
  }
  constructor(c, e) {
    super(c, e);
    this.q = c.storage.sql;
    this.hits = /* @__PURE__ */ new Map();
    this.q.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,salt TEXT,hash TEXT,role TEXT,plan TEXT,until INT,used INT,ps INT,at INT);
CREATE TABLE IF NOT EXISTS sess(t TEXT PRIMARY KEY,uid TEXT,exp INT);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,uid TEXT,plan TEXT,amount INT,utr TEXT,status TEXT,at INT);
CREATE UNIQUE INDEX IF NOT EXISTS utr ON orders(utr) WHERE status!='rejected';
CREATE TABLE IF NOT EXISTS gens(id TEXT PRIMARY KEY,uid TEXT,voice TEXT,chars INT,plan TEXT,lic INT,snip TEXT,at INT);
CREATE INDEX IF NOT EXISTS gu ON gens(uid,at);
CREATE TABLE IF NOT EXISTS clones(id TEXT PRIMARY KEY,uid TEXT,name TEXT,sex TEXT,emb TEXT,gid TEXT,at INT);
CREATE TABLE IF NOT EXISTS artists(id TEXT PRIMARY KEY,uid TEXT,name TEXT,sex TEXT,lang TEXT,bio TEXT,upi TEXT,emb TEXT,status TEXT,share INT,at INT);
CREATE TABLE IF NOT EXISTS clips(id TEXT,kind TEXT,data BLOB,PRIMARY KEY(id,kind));
CREATE TABLE IF NOT EXISTS royalties(gen TEXT PRIMARY KEY,artist TEXT,uid TEXT,chars INT,amount REAL,at INT);
CREATE INDEX IF NOT EXISTS ru ON royalties(uid);
CREATE TABLE IF NOT EXISTS payouts(id TEXT PRIMARY KEY,uid TEXT,amount REAL,at INT);`);
    if (!this.all("PRAGMA table_info(users)").some((x) => x.name === "rate")) this.q.exec("ALTER TABLE users ADD COLUMN rate REAL DEFAULT 0");
  }
  canGem(u) {
    return !!this.get("gem") && !!u && (u.role === "owner" || this.cfg().gemAll && u.plan !== "free");
  }
  // what an artist has earned, been paid and is still owed, in rupees
  dues(uid) {
    const e = this.one("SELECT coalesce(sum(amount),0) n,coalesce(sum(chars),0) c FROM royalties WHERE uid=?", uid), p = this.one("SELECT coalesce(sum(amount),0) n FROM payouts WHERE uid=?", uid).n, f = /* @__PURE__ */ __name((x) => Math.floor(x * 100 + 1e-6) / 100, "f");
    return { chars: e.c, earned: f(e.n), paid: f(p), due: Math.max(0, f(e.n - p)) };
  }
  cap(u) {
    return u.role === "owner" ? 60 : 8;
  }
  paid(u) {
    if (u.role !== "owner" && u.plan === "free") throw new Err("This needs a paid plan.", 402);
  }
  // Gemini speech: tries the full model, then the lite one when the free daily limit is used up
  async gemini(text, voice, style, sp) {
    const key = this.get("gem"), st = (STYLE[style] || STYLE.natural) + (sp > 1.08 ? ", fast pace" : sp < 0.92 ? ", slow pace" : "");
    let last;
    for (const model of ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]) {
      const q = await fetch(G + "models/" + model + ":generateContent", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text, speech_metadata: { style: st } }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { voice } } } }) });
      const d = await q.json().catch(() => ({})), a = d.candidates?.[0]?.content?.parts?.find((x) => x.inlineData || x.inline_data);
      if (q.ok && a) return pcm(b64((a.inlineData || a.inline_data).data));
      last = [q.status, d.error?.message || d.candidates?.[0]?.finishReason || "no audio"];
      console.error("gemini", model, ...last);
      if (q.status !== 429 && q.status !== 404 && q.status < 500) break;
    }
    const e = new Err(last[0] === 429 ? "Google's HD limit is used up for now. Use the other voices, or try HD again tomorrow." : "Google: " + last[1], last[0] === 429 ? 429 : 502);
    throw e;
  }
  all(s, ...a) {
    return this.q.exec(s, ...a).toArray();
  }
  one(s, ...a) {
    return this.all(s, ...a)[0];
  }
  get(k) {
    const r = this.one("SELECT v FROM kv WHERE k=?", k);
    return r && JSON.parse(r.v);
  }
  set(k, v) {
    this.q.exec("INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, JSON.stringify(v));
  }
  cfg() {
    const c = { ...DEF, ...this.get("cfg") || {} };
    for (const k in c.plans) if (["\u0C2B\u0C4D\u0C30\u0C40", "\u0C2A\u0C4D\u0C30\u0C4B", "\u0C0E\u0C15\u0C4D\u0C38\u0C4D\u200C\u0C1F\u0C4D\u0C30\u0C3E \u0C2A\u0C4D\u0C30\u0C4B"].includes(c.plans[k].name)) c.plans[k] = { ...c.plans[k], name: DEF.plans[k].name };
    return c;
  }
  limit(k, n, ms) {
    const t = Date.now(), a = (this.hits.get(k) || []).filter((x) => x > t - ms);
    if (a.length >= n) throw new Err("Too many tries. Please wait a while and try again.", 429);
    a.push(t);
    this.hits.set(k, a);
    if (this.hits.size > 5e3) this.hits.clear();
  }
  hdUsed(add = 0) {
    const m = "hd" + (/* @__PURE__ */ new Date()).toISOString().slice(0, 7), v = (this.get(m) || 0) + add;
    if (add) this.set(m, v);
    return v;
  }
  async user(req) {
    const t = /(?:^|; )lv=([a-f0-9]{64})/.exec(req.headers.get("cookie") || "");
    if (!t) return;
    const s = this.one("SELECT uid FROM sess WHERE t=? AND exp>?", await sha(t[1]), Date.now());
    return s && this.fresh(s.uid);
  }
  fresh(id) {
    const u = this.one("SELECT * FROM users WHERE id=?", id), now = Date.now();
    if (!u) return;
    if (u.plan !== "free" && u.until < now) {
      u.plan = "free";
      u.used = 0;
      u.ps = now;
    } else if (u.plan === "free" && u.ps + 30 * DAY < now) {
      u.used = 0;
      u.ps = now;
    } else return u;
    this.q.exec("UPDATE users SET plan=?,used=?,ps=? WHERE id=?", u.plan, u.used, u.ps, id);
    return u;
  }
  me(u) {
    if (!u) return null;
    const c = this.cfg(), o = u.role === "owner";
    return { email: u.email, owner: o, plan: u.plan, planName: o ? "Owner" : c.plans[u.plan].name, until: u.plan === "free" ? 0 : u.until, left: o ? null : Math.max(0, c.plans[u.plan].credits - u.used), total: c.plans[u.plan].credits, lic: o || u.plan !== "free" };
  }
  async login(u) {
    const t = rnd(32);
    this.q.exec("DELETE FROM sess WHERE exp<?", Date.now());
    this.q.exec("INSERT INTO sess VALUES(?,?,?)", await sha(t), u.id, Date.now() + 30 * DAY);
    return J({ me: this.me(this.fresh(u.id)) }, 200, { "set-cookie": `lv=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` });
  }
  async create(email, p, role) {
    email = String(email || "").trim().toLowerCase();
    p = String(p || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw new Err("That email doesn't look right.");
    if (p.length < 8 || p.length > 200) throw new Err("The password needs at least 8 characters.");
    const salt = rnd(16), h = await pw(p, salt), id = rnd(8), n = Date.now();
    if (this.one("SELECT 1 FROM users WHERE email=?", email)) throw new Err("This email already has an account. Please log in.");
    if (role === "owner" && this.one("SELECT 1 FROM users WHERE role='owner'")) throw new Err("The owner account already exists.", 403);
    this.q.exec("INSERT INTO users(id,email,salt,hash,role,plan,until,used,ps,at) VALUES(?,?,?,?,?,'free',0,0,?,?)", id, email, salt, h, role, n, n);
    return { id };
  }
  charge(u, cost) {
    if (u.role === "owner") return;
    const left = this.cfg().plans[u.plan].credits - u.used;
    if (cost > left) throw new Err(`Not enough credits. This needs ${cost} and you have ${Math.max(0, left)}.`, 402);
    this.q.exec("UPDATE users SET used=used+? WHERE id=?", cost, u.id);
  }
  log(u, voice, text) {
    const id = "LV" + rnd(6).toUpperCase(), o = u.role === "owner";
    this.q.exec("INSERT INTO gens VALUES(?,?,?,?,?,?,?,?)", id, u.id, voice, text.length, o ? "owner" : u.plan, o || u.plan !== "free" ? 1 : 0, text.slice(0, 60), Date.now());
    return id;
  }
  async fetch(req) {
    try {
      return await this.route(req, new URL(req.url).pathname.slice(5));
    } catch (e) {
      if (!(e instanceof Err)) console.error(e);
      return J({ error: e instanceof Err ? e.message : "Something went wrong on our side. Please try again." }, e.s || 500);
    }
  }
  async route(req, p) {
    const u = await this.user(req), c = this.cfg(), ip = req.headers.get("cf-connecting-ip") || "";
    if (req.method === "GET") {
      if (p === "state") return J({ me: this.me(u), plans: c.plans, days: c.days, whatsapp: c.whatsapp, hd: !!this.get("gkey") || this.canGem(u), gem: this.canGem(u), clones: u ? this.all("SELECT id,name,sex,emb,gid FROM clones WHERE uid=? ORDER BY at DESC", u.id).map((x) => ({ ...x, emb: JSON.parse(x.emb), gid: x.gid ? 1 : 0 })) : [], share: c.share, artists: this.all("SELECT id,name,sex,lang,bio,emb FROM artists WHERE status='live' ORDER BY at").map(({ emb, ...x }) => u && (u.role === "owner" || u.plan !== "free") ? { ...x, emb: JSON.parse(emb) } : x), hdRate: c.hdRate, hdVoices: HD, hdLangs: LANGS, canBuy: !!c.upi, upi: c.upi, payee: c.payee, claimed: !!this.one("SELECT 1 FROM users WHERE role='owner'") });
      if (p.startsWith("license/")) {
        const g = this.one("SELECT id,voice,chars,plan,lic,at FROM gens WHERE id=?", p.slice(8).toUpperCase());
        if (!g) throw new Err("No audio has this number.", 404);
        return J(g);
      }
      if (p.startsWith("clip/")) {
        const [, id, kind] = p.split("/"), a = this.one("SELECT uid,status FROM artists WHERE id=?", id), o = u && a && (u.role === "owner" || u.id === a.uid);
        if (!a || !(o || kind === "sample" && a.status === "live")) throw new Err("Not found", 404);
        const d = this.one("SELECT data FROM clips WHERE id=? AND kind=?", id, kind);
        if (!d) throw new Err("Not found", 404);
        return new Response(d.data, { headers: { "content-type": "audio/wav", "cache-control": o ? "private, no-store" : "public, max-age=3600", "x-content-type-options": "nosniff" } });
      }
      if (!u) throw new Err("Please log in first.", 401);
      if (p === "artist") return J({ voices: this.all("SELECT a.id,a.name,a.status,a.share,a.upi,coalesce(sum(r.chars),0) chars,coalesce(sum(r.amount),0) amount FROM artists a LEFT JOIN royalties r ON r.artist=a.id WHERE a.uid=? GROUP BY a.id ORDER BY a.at DESC", u.id), dues: this.dues(u.id), payouts: this.all("SELECT amount,at FROM payouts WHERE uid=? ORDER BY at DESC LIMIT 30", u.id) });
      if (p === "account") return J({ gens: this.all("SELECT id,voice,chars,lic,snip,at FROM gens WHERE uid=? ORDER BY at DESC LIMIT 50", u.id), orders: this.all("SELECT id,plan,amount,utr,status,at FROM orders WHERE uid=? ORDER BY at DESC LIMIT 20", u.id) });
      if (p === "library") {
        if (!this.canGem(u)) throw new Err("This needs a Google AI Studio key in Admin.");
        const f = new URL(req.url).searchParams, g = new URLSearchParams({ type: "prebuilt", page_size: "60" });
        if (f.get("q")) g.set("search", f.get("q").slice(0, 60));
        if (/^(female|male)$/.test(f.get("sex"))) g.set("gender", f.get("sex"));
        const q = await fetch(G + "voices?" + g, { headers: { "x-goog-api-key": this.get("gem") } }), d = await q.json().catch(() => ({}));
        if (!q.ok) throw new Err("Google: " + (d.error?.message || q.status), 502);
        return J({ voices: (d.voices || []).map((v) => ({ id: v.id || v.name, name: v.display_name || v.displayName || v.id, sex: v.gender, accent: v.accent, lang: v.language_code || v.languageCode, about: String(v.description || "").slice(0, 140) })) });
      }
      if (p === "admin") {
        this.own(u);
        return J({
          cfg: c,
          gkey: !!this.get("gkey"),
          gem: !!this.get("gem"),
          hdUsed: this.hdUsed(),
          orders: this.all("SELECT o.*,u.email FROM orders o JOIN users u ON u.id=o.uid ORDER BY (o.status='pending') DESC,o.at DESC LIMIT 100"),
          users: this.all("SELECT id,email,role,plan,until,used,at,(SELECT coalesce(sum(amount),0) FROM orders o WHERE o.uid=users.id AND o.status='approved') paid FROM users ORDER BY at DESC LIMIT 200"),
          artists: this.all("SELECT a.id,a.uid,a.name,a.sex,a.lang,a.bio,a.upi,a.status,a.share,a.at,u.email FROM artists a JOIN users u ON u.id=a.uid WHERE a.status!='removed' ORDER BY (a.status='pending') DESC,a.at DESC LIMIT 200"),
          owed: this.all("SELECT DISTINCT uid FROM royalties").map((x) => ({ uid: x.uid, email: this.one("SELECT email FROM users WHERE id=?", x.uid)?.email, upi: this.one("SELECT upi FROM artists WHERE uid=? ORDER BY at DESC", x.uid)?.upi || "", ...this.dues(x.uid) })).sort((a, b2) => b2.due - a.due),
          royalty: { total: this.one("SELECT coalesce(sum(amount),0) n FROM royalties").n, paid: this.one("SELECT coalesce(sum(amount),0) n FROM payouts").n },
          stats: { users: this.one("SELECT count(*) n FROM users WHERE role!='owner'").n, paid: this.one("SELECT count(*) n FROM users WHERE plan!='free' AND until>?", Date.now()).n },
          earn: (() => {
            const months = this.all("SELECT strftime('%Y-%m',at/1000+19800,'unixepoch') m,sum(amount) n FROM orders WHERE status='approved' GROUP BY m ORDER BY m DESC LIMIT 12"), now = new Date(Date.now() + 198e5).toISOString().slice(0, 7);
            return { months: months.slice(0, 6), month: months.find((x) => x.m === now)?.n || 0, total: this.one("SELECT coalesce(sum(amount),0) n FROM orders WHERE status='approved'").n, plans: this.all("SELECT plan,count(*) c,sum(amount) n FROM orders WHERE status='approved' GROUP BY plan") };
          })()
        });
      }
      throw new Err("Not found", 404);
    }
    if (req.method !== "POST") throw new Err("Not found", 405);
    const b = await req.json().catch(() => {
      throw new Err("Bad request");
    }) || {};
    if (p === "setup") {
      this.limit("setup", 10, 36e5);
      if (!this.env.SETUP_HASH || await sha(String(b.key || "")) !== this.env.SETUP_HASH) throw new Err("Wrong setup key.", 403);
      return this.login(await this.create(b.email, b.password, "owner"));
    }
    if (p === "signup") {
      this.limit("s" + ip, 5, DAY);
      return this.login(await this.create(b.email, b.password, "user"));
    }
    if (p === "login") {
      const m = String(b.email || "").trim().toLowerCase();
      this.limit("l" + m, 8, 9e5);
      this.limit("i" + ip, 30, 9e5);
      const x = this.one("SELECT * FROM users WHERE email=?", m), h = await pw(String(b.password || "").slice(0, 200), x ? x.salt : "x");
      if (!x || h !== x.hash) throw new Err("Wrong email or password.", 401);
      return this.login(x);
    }
    if (p === "logout") {
      const t = /lv=([a-f0-9]{64})/.exec(req.headers.get("cookie") || "");
      if (t) this.q.exec("DELETE FROM sess WHERE t=?", await sha(t[1]));
      return J({}, 200, { "set-cookie": "lv=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax" });
    }
    if (!u) throw new Err("Please log in first.", 401);
    if (p === "password") {
      this.limit("p" + u.id, 8, 9e5);
      if (await pw(String(b.old || ""), u.salt) !== u.hash) throw new Err("The current password is wrong.");
      await this.setPw(u.id, b.password);
      return this.login(u);
    }
    if (p === "gen") {
      const text = this.text(b.text, 5e3);
      let vn = b.voice;
      const os = /^([a-z]{2})-(\d{1,2})$/.exec(vn);
      if (!OPEN.includes(vn) && !KOKO.includes(vn) && !(os && +os[2] < OSLR[os[1]])) throw new Err("Please choose a voice.");
      if (os) vn = String(b.label || vn).slice(0, 40);
      if (b.clone) {
        this.paid(u);
        const k = this.one("SELECT name FROM clones WHERE id=? AND uid=?", String(b.clone), u.id);
        if (!k) throw new Err("Your cloned voice was not found.");
        vn = "Clone: " + k.name;
      }
      let art;
      if (b.art) {
        this.paid(u);
        art = this.one("SELECT id,uid,name,share FROM artists WHERE id=? AND status='live'", String(b.art));
        if (!art) throw new Err("This artist voice is no longer available.");
        vn = "Artist: " + art.name;
      }
      this.charge(u, text.length);
      const gid = this.log(u, vn, text);
      if (art && u.role !== "owner" && u.id !== art.uid && u.rate > 0) this.q.exec("INSERT INTO royalties VALUES(?,?,?,?,?,?)", gid, art.id, art.uid, text.length, text.length * u.rate * art.share / 100, Date.now());
      return J({ id: gid, me: this.me(this.fresh(u.id)) });
    }
    if (p === "hd") {
      const cloud = this.get("gkey"), gem = this.canGem(u);
      if (!cloud && !gem) throw new Err("HD voices are not switched on yet.");
      this.paid(u);
      const [l, v] = String(b.voice || "").split("/"), own = l === "clone" ? this.one("SELECT name,gid FROM clones WHERE id=? AND uid=? AND gid IS NOT NULL", v, u.id) : 0;
      if (own === void 0 || !own && (!LANGS.includes(l) || !HD.includes(v))) throw new Err("Please choose a voice.");
      if (own && !gem) throw new Err("The HD clone needs a Google AI Studio key.");
      const text = this.text(b.text, 3e3), n = text.length, cost = n * c.hdRate, sp = Math.min(1.5, Math.max(0.6, +b.speed || 1)), O = u.role === "owner";
      if (!O && this.hdUsed() + n > c.hdCap) throw new Err("This month's HD limit is used up. Please use the other voices.", 429);
      this.charge(u, cost);
      let counted = 0;
      try {
        const out = [];
        let type = "audio/wav", err;
        if (gem) try {
          let len = 0;
          for (const t of split(text, 2e3)) {
            const x = await this.gemini(t, own ? own.gid : v, b.style, sp);
            out.push(x);
            len += x.length;
          }
          out.unshift(wavHead(len, 24e3));
        } catch (e) {
          err = e;
          out.length = 0;
        }
        if (!out.length) {
          if (!cloud || own) throw err;
          if (this.hdUsed() + n > c.hdCap) throw new Err("This month's HD limit is used up.", 429);
          this.hdUsed(n);
          counted = n;
          type = "audio/mpeg";
          for (const t of split(text, 1400)) {
            const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": cloud }, body: JSON.stringify({ input: { text: t }, voice: { languageCode: l, name: `${l}-Chirp3-HD-${v}` }, audioConfig: { audioEncoding: "MP3", speakingRate: sp } }) });
            const d = await r.json();
            if (!r.ok) {
              console.error("google", r.status, d.error?.message);
              throw new Err("Google: " + (d.error?.message || r.status), 502);
            }
            out.push(b64(d.audioContent));
          }
        } else if (!O) {
          this.hdUsed(n);
          counted = n;
        }
        const id = this.log(u, own ? "HD clone: " + own.name : b.voice, text);
        return new Response(new Blob(out), { headers: { "content-type": type, "x-gen": id, "cache-control": "no-store" } });
      } catch (e) {
        if (!O) {
          this.q.exec("UPDATE users SET used=max(0,used-?) WHERE id=?", cost, u.id);
          if (e instanceof Err && e.message.startsWith("Google:")) e = new Err("HD voices are not working right now. No credits were used.", 502);
        }
        if (counted) this.hdUsed(-counted);
        throw e;
      }
    }
    if (p === "clone") {
      this.paid(u);
      if (b.consent !== true) throw new Err("Please confirm that this is your own voice.");
      const e = b.emb, name = String(b.name || "").trim().slice(0, 30) || "My voice";
      if (!Array.isArray(e) || e.length !== 256 || !e.every(Number.isFinite)) throw new Err("The recording did not work. Please record again.");
      if (this.one("SELECT count(*) n FROM clones WHERE uid=?", u.id).n >= this.cap(u)) throw new Err("Your voice list is full. Delete one first.");
      this.limit("c" + u.id, 10, 36e5);
      const id = rnd(6);
      this.q.exec("INSERT INTO clones VALUES(?,?,?,?,?,NULL,?)", id, u.id, name, b.sex === "f" ? "f" : "m", JSON.stringify(e.map((x) => +x.toFixed(5))), Date.now());
      let hd = 0, hdError;
      if (this.canGem(u) && b.source && b.say) {
        const w = /* @__PURE__ */ __name((x) => ({ mime_type: "audio/wav", data: String(x) }), "w");
        const q = await fetch(G + "voices", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": this.get("gem") }, body: JSON.stringify({ store: true, voice: { model: "gemini-3.8-flash-tts", type: "replicated", display_name: "Loki " + id, replicated: { source_audio: w(b.source), consent_audio: w(b.say) } } }) });
        const d = await q.json().catch(() => ({})), g = d.id || d.name?.replace(/^voices\//, "");
        if (q.ok && g) {
          this.q.exec("UPDATE clones SET gid=? WHERE id=?", g, id);
          hd = 1;
        } else {
          hdError = d.error?.message || "error " + q.status;
          console.error("clone", q.status, hdError);
        }
      }
      return J({ id, hd, hdError });
    }
    if (p === "artist/apply") {
      if (b.adult !== true || b.agree !== true) throw new Err("Please accept both statements.");
      this.limit("a" + u.id, 6, 36e5);
      const e = b.emb, t = /* @__PURE__ */ __name((x, n) => String(x || "").trim().slice(0, n), "t"), name = t(b.name, 30), upi = t(b.upi, 60);
      if (!name) throw new Err("Please enter a voice name.");
      if (!/^[\w.\-]{2,}@[A-Za-z][\w.]+$/.test(upi)) throw new Err("That UPI ID is not valid. Example: name@ybl");
      if (!Array.isArray(e) || e.length !== 256 || !e.every(Number.isFinite)) throw new Err("The recording did not work. Please record again.");
      if (this.one("SELECT count(*) n FROM artists WHERE uid=? AND status!='removed'", u.id).n >= 3) throw new Err("You can offer up to 3 voices.");
      const clips = ["rec", "say", "sample"].map((k) => {
        let x;
        try {
          x = b64(String(b[k] || ""));
        } catch {
        }
        if (!x || x.length < 8e3 || x.length > 19e5 || String.fromCharCode(...x.slice(0, 4)) !== "RIFF") throw new Err("The recording did not work. Please record again.");
        return [k, x];
      });
      const id = rnd(6);
      this.q.exec("INSERT INTO artists VALUES(?,?,?,?,?,?,?,?,'pending',?,?)", id, u.id, name, b.sex === "f" ? "f" : "m", t(b.lang, 20), t(b.bio, 120), upi, JSON.stringify(e.map((x) => +x.toFixed(5))), c.share, Date.now());
      for (const [k, x] of clips) this.q.exec("INSERT INTO clips VALUES(?,?,?)", id, k, x.buffer);
      return J({ id });
    }
    if (p === "artist/remove" || p === "artist/upi") {
      const a = this.one("SELECT id FROM artists WHERE id=? AND uid=? AND status!='removed'", String(b.id), u.id);
      if (!a) throw new Err("Voice not found");
      if (p === "artist/upi") {
        const upi = String(b.upi || "").trim();
        if (!/^[\w.\-]{2,}@[A-Za-z][\w.]+$/.test(upi)) throw new Err("That UPI ID is not valid. Example: name@ybl");
        this.q.exec("UPDATE artists SET upi=? WHERE uid=?", upi, u.id);
      } else {
        this.q.exec("UPDATE artists SET status='removed',emb='[]' WHERE id=?", a.id);
        this.q.exec("DELETE FROM clips WHERE id=? AND kind!='say'", a.id);
      }
      return J({ ok: 1 });
    }
    if (p === "design" || p === "library/add") {
      if (!this.canGem(u)) throw new Err("This needs a Google AI Studio key in Admin.");
      if (this.one("SELECT count(*) n FROM clones WHERE uid=?", u.id).n >= this.cap(u)) throw new Err("Your voice list is full. Delete one first.");
      this.limit("d" + u.id, 30, 36e5);
      const id = rnd(6), name = String(b.name || "").trim().slice(0, 30) || "New voice", sex = b.sex === "f" ? "f" : "m";
      let gid, sample;
      if (p === "design") {
        const q = await fetch(G + "voices", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": this.get("gem") }, body: JSON.stringify({ store: true, voice: { model: "gemini-3.8-flash-tts", type: "prompted", display_name: name, gender: sex === "f" ? "female" : "male", language_code: LANGS.includes(b.lang) ? b.lang : "te-IN", prompted: { input: this.text(b.prompt, 600) } } }) });
        const d = await q.json().catch(() => ({}));
        gid = d.id || d.name?.replace(/^voices\//, "");
        sample = d.sample_audio?.data || d.sampleAudio?.data;
        if (!q.ok || !gid) {
          console.error("design", q.status, d.error?.message);
          throw new Err("Google: " + (d.error?.message || "error " + q.status), 502);
        }
      } else {
        gid = String(b.id || "");
        if (!/^[\w.\/-]{2,120}$/.test(gid)) throw new Err("Please choose a voice.");
      }
      this.q.exec("INSERT INTO clones VALUES(?,?,?,?,?,?,?)", id, u.id, name, sex, p === "design" ? '"design"' : '"library"', gid, Date.now());
      return J({ id, sample });
    }
    if (p === "clone/delete") {
      const k = this.one("SELECT gid,emb FROM clones WHERE id=? AND uid=?", String(b.id), u.id);
      if (!k) throw new Err("Voice not found");
      if (k.gid && k.emb !== '"library"' && this.get("gem")) {
        const q = await fetch(G + "voices/" + encodeURIComponent(k.gid), { method: "DELETE", headers: { "x-goog-api-key": this.get("gem") } });
        if (!q.ok && q.status !== 404) throw new Err("Google could not delete it. Please try again.", 502);
      }
      this.q.exec("DELETE FROM clones WHERE id=?", String(b.id));
      return J({ ok: 1 });
    }
    if (p === "order") {
      const pl = c.plans[b.plan], utr = String(b.utr || "").trim();
      if (!pl || !pl.price) throw new Err("Please choose a plan.");
      if (!c.upi) throw new Err("Payment is not open yet.");
      if (!/^\d{12}$/.test(utr) || /^(\d)\1+$/.test(utr)) throw new Err("That UTR is not valid. Enter the 12-digit number shown in your UPI app.");
      this.limit("o" + u.id, 6, 36e5);
      if (this.one("SELECT 1 FROM orders WHERE utr=? AND status!='rejected'", utr)) throw new Err("This UTR has already been used.");
      if (this.one("SELECT 1 FROM orders WHERE uid=? AND status='pending'", u.id)) throw new Err("Your last payment is still being checked.");
      this.q.exec("INSERT INTO orders VALUES(?,?,?,?,?,'pending',?)", rnd(6), u.id, b.plan, pl.price, utr, Date.now());
      return J({ ok: 1 });
    }
    this.own(u);
    if (p === "admin/order") {
      const o = this.one("SELECT * FROM orders WHERE id=? AND status='pending'", String(b.id));
      if (!o) throw new Err("This payment is already done.");
      if (b.ok) this.grant(o.uid, o.plan, c.days, o.amount / Math.max(1, c.plans[o.plan].credits));
      this.q.exec("UPDATE orders SET status=? WHERE id=?", b.ok ? "approved" : "rejected", o.id);
      return J({ ok: 1 });
    }
    if (p === "admin/artist") {
      const a = this.one("SELECT id FROM artists WHERE id=? AND status!='removed'", String(b.id));
      if (!a || !["live", "rejected", "paused"].includes(b.status)) throw new Err("Voice not found");
      this.q.exec("UPDATE artists SET status=? WHERE id=?", b.status, a.id);
      return J({ ok: 1 });
    }
    if (p === "admin/payout") {
      const d = this.dues(String(b.uid)), n = Math.round(+b.amount * 100) / 100;
      if (!(n > 0) || n > d.due) throw new Err("The amount has changed. Open Admin again.");
      this.q.exec("INSERT INTO payouts VALUES(?,?,?,?)", rnd(6), String(b.uid), n, Date.now());
      return J({ ok: 1 });
    }
    if (p === "admin/plan") {
      if (!c.plans[b.plan]) throw new Err("Plan not found");
      const x = this.fresh(String(b.id));
      if (!x) throw new Err("Customer not found");
      if (b.plan === "free") this.q.exec("UPDATE users SET plan='free',until=0,used=0,ps=? WHERE id=?", Date.now(), x.id);
      else this.grant(x.id, b.plan, c.days);
      return J({ ok: 1 });
    }
    if (p === "admin/reset") {
      const t = rnd(5);
      await this.setPw(String(b.id), t);
      return J({ temp: t });
    }
    if (p === "admin/cfg") {
      const n = /* @__PURE__ */ __name((v, lo, hi) => {
        v = Math.round(+v);
        if (!(v >= lo && v <= hi)) throw new Err("One of the numbers is not valid.");
        return v;
      }, "n"), x = b.cfg || {}, upi = String(x.upi || "").trim();
      if (upi && !/^[\w.\-]{2,}@[A-Za-z][\w.]+$/.test(upi)) throw new Err("That UPI ID is not valid. Example: name@ybl");
      const plans = {};
      for (const k in DEF.plans) plans[k] = { name: String(x.plans?.[k]?.name || DEF.plans[k].name).slice(0, 30), price: k === "free" ? 0 : n(x.plans[k].price, 1, 1e5), credits: n(x.plans[k].credits, 0, 1e8) };
      this.set("cfg", { upi, payee: String(x.payee || "Loki Voice").slice(0, 50), whatsapp: String(x.whatsapp || "").replace(/\D/g, "").slice(0, 15), hdCap: n(x.hdCap, 0, 1e9), hdRate: n(x.hdRate, 1, 100), gemAll: !!x.gemAll, share: n(x.share ?? c.share, 0, 90), days: n(x.days, 1, 3650), plans });
      if (b.gkey) this.set("gkey", String(b.gkey).trim());
      if (b.gem) this.set("gem", String(b.gem).trim());
      if (b.gemOff) this.q.exec("DELETE FROM kv WHERE k='gem'");
      if (b.gkeyOff) this.q.exec("DELETE FROM kv WHERE k='gkey'");
      return J({ ok: 1 });
    }
    throw new Err("Not found", 404);
  }
  own(u) {
    if (u.role !== "owner") throw new Err("This is for the owner only.", 403);
  }
  text(t, max) {
    t = String(t || "").trim();
    if (!t) throw new Err("Write something first.");
    if (t.length > max) throw new Err(`Only ${max} characters at a time.`);
    return t;
  }
  async setPw(id, p) {
    p = String(p || "");
    if (p.length < 8 || p.length > 200) throw new Err("The password needs at least 8 characters.");
    const s = rnd(16), h = await pw(p, s);
    this.q.exec("UPDATE users SET salt=?,hash=? WHERE id=?", s, h, id);
    this.q.exec("DELETE FROM sess WHERE uid=?", id);
  }
  grant(id, plan, days, rate = 0) {
    const u = this.fresh(id), n = Date.now(), from = u.plan === plan && u.until > n ? u.until : n;
    this.q.exec("UPDATE users SET plan=?,until=?,used=0,ps=?,rate=? WHERE id=?", plan, from + days * DAY, n, rate, id);
  }
};
function split(t, max) {
  const o = [];
  let c = "";
  for (const s of t.match(/[^.!?।\n]+[.!?।\n]*|[.!?।\n]+/g) || [t]) for (const w of s.length > max ? s.match(new RegExp(`[\\s\\S]{1,${max}}`, "g")) : [s]) {
    if ((c + w).length > max) {
      o.push(c);
      c = "";
    }
    c += w;
  }
  if (c.trim()) o.push(c);
  return o.filter((x) => x.trim());
}
__name(split, "split");
var server_default = {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (p.startsWith("/api/")) {
      if (req.method === "POST") {
        const o2 = req.headers.get("origin");
        if (o2 && o2 !== url.origin) return J({ error: "Bad request" }, 403);
        if (+req.headers.get("content-length") > (p === "/api/clone" || p === "/api/artist/apply" ? 6e6 : 6e4)) return J({ error: "That is too large" }, 413);
      }
      return env.VOICE.get(env.VOICE.idFromName("main")).fetch(req);
    }
    const m = /^\/v\/((?:te|en|es|fr|de|kn|ta|ml|mr|gu)\/([a-z]{2}_[A-Z]{2})\/([a-z]+)\/(low|medium)\/\2-\3-\4\.onnx(?:\.json)?)$/.exec(p);
    const k = /^\/v\/k\/(onnx\/model_quantized\.onnx|tokenizer\.json|voices\/([a-z_]+)\.bin)$/.exec(p), o = /^\/v\/o\/((?:ref_encoder|converter)\.onnx)$/.exec(p);
    const src = m && (OPEN.includes(m[3]) || m[3] === "google" && OSLR[m[2].slice(0, 2)]) ? "rhasspy/piper-voices/resolve/main/" + m[1] : k && (!k[2] || KOKO.includes(k[2])) ? "onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/" + k[1] : o ? "moonbox-dev/OpenVoiceV2-ONNX/resolve/9c780bcb377cbeb1a61916abbf24ef926bffa605/int8/" + o[1] : 0;
    if (src) {
      const r = await fetch(HF + src, { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 2592e3, "300-599": 0 } } });
      if (!r.ok) {
        console.error("voice", r.status, src);
        return new Response("voice " + r.status, { status: 502 });
      }
      const h = new Headers({ "content-type": "application/octet-stream", "cache-control": "public, max-age=2592000" }), n = r.headers.get("content-length");
      if (n) h.set("content-length", n);
      return new Response(r.body, { headers: h });
    }
    if (p === "/tts.js") return new Response(TTS, { headers: sec("text/javascript;charset=utf-8") });
    if (p === "/") return new Response(APP, { headers: sec("text/html;charset=utf-8") });
    return Response.redirect(url.origin + "/", 302);
  }
};
export {
  Voice,
  server_default as default
};
//# sourceMappingURL=server.js.map
