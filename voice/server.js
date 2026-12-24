import { DurableObject } from "cloudflare:workers";
import APP from "./app.html";
import TTS from "./tts.txt";
const DAY = 864e5, enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const pw = async (p, salt) => hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, await crypto.subtle.importKey("raw", enc.encode(p), "PBKDF2", false, ["deriveBits"]), 256));
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; connect-src 'self' blob: https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src blob:; worker-src 'self' https://cdn.jsdelivr.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const sec = t => ({ "content-type": t, "content-security-policy": CSP, "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "cache-control": "no-cache" });
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...h } });
class Err extends Error { constructor(m, s = 400) { super(m); this.s = s } }
const DEF = {
  upi: "", payee: "Loki Voice", whatsapp: "917093271968", hdCap: 900000, hdRate: 4, days: 30,
  plans: { free: { name: "ఫ్రీ", price: 0, credits: 5000 }, pro: { name: "ప్రో", price: 199, credits: 100000 }, extra: { name: "ఎక్స్‌ట్రా ప్రో", price: 499, credits: 400000 } }
};
const HD = "Achernar Aoede Autonoe Callirrhoe Despina Erinome Gacrux Kore Laomedeia Leda Pulcherrima Sulafat Vindemiatrix Zephyr Achird Algenib Algieba Alnilam Charon Enceladus Fenrir Iapetus Orus Puck Rasalgethi Sadachbia Sadaltager Schedar Umbriel Zubenelgenubi".split(" ");
const LANGS = ["te-IN", "hi-IN", "ta-IN", "kn-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN", "en-IN", "en-US", "en-GB", "es-ES", "fr-FR", "de-DE", "ja-JP"];
const OPEN = ["padmavathi", "venkatesh", "kristin", "ljspeech", "bryce", "john", "norman", "cori", "ald", "siwis", "thorsten"];

export class Voice extends DurableObject {
  constructor(c, e) {
    super(c, e); this.q = c.storage.sql; this.hits = new Map();
    this.q.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,salt TEXT,hash TEXT,role TEXT,plan TEXT,until INT,used INT,ps INT,at INT);
CREATE TABLE IF NOT EXISTS sess(t TEXT PRIMARY KEY,uid TEXT,exp INT);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,uid TEXT,plan TEXT,amount INT,utr TEXT,status TEXT,at INT);
CREATE UNIQUE INDEX IF NOT EXISTS utr ON orders(utr) WHERE status!='rejected';
CREATE TABLE IF NOT EXISTS gens(id TEXT PRIMARY KEY,uid TEXT,voice TEXT,chars INT,plan TEXT,lic INT,snip TEXT,at INT);
CREATE INDEX IF NOT EXISTS gu ON gens(uid,at);`);
  }
  all(s, ...a) { return this.q.exec(s, ...a).toArray() }
  one(s, ...a) { return this.all(s, ...a)[0] }
  get(k) { const r = this.one("SELECT v FROM kv WHERE k=?", k); return r && JSON.parse(r.v) }
  set(k, v) { this.q.exec("INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, JSON.stringify(v)) }
  cfg() { return { ...DEF, ...(this.get("cfg") || {}) } }
  limit(k, n, ms) {
    const t = Date.now(), a = (this.hits.get(k) || []).filter(x => x > t - ms);
    if (a.length >= n) throw new Err("చాలా సార్లు ప్రయత్నించారు. కాసేపు ఆగి మళ్లీ ప్రయత్నించండి.", 429);
    a.push(t); this.hits.set(k, a); if (this.hits.size > 5000) this.hits.clear();
  }
  hdUsed(add = 0) { const m = "hd" + new Date().toISOString().slice(0, 7), v = (this.get(m) || 0) + add; if (add) this.set(m, v); return v }
  async user(req) {
    const t = /(?:^|; )lv=([a-f0-9]{64})/.exec(req.headers.get("cookie") || ""); if (!t) return;
    const s = this.one("SELECT uid FROM sess WHERE t=? AND exp>?", await sha(t[1]), Date.now()); return s && this.fresh(s.uid);
  }
  fresh(id) {
    const u = this.one("SELECT * FROM users WHERE id=?", id), now = Date.now(); if (!u) return;
    if (u.plan !== "free" && u.until < now) { u.plan = "free"; u.used = 0; u.ps = now }
    else if (u.plan === "free" && u.ps + 30 * DAY < now) { u.used = 0; u.ps = now } else return u;
    this.q.exec("UPDATE users SET plan=?,used=?,ps=? WHERE id=?", u.plan, u.used, u.ps, id); return u;
  }
  me(u) {
    if (!u) return null; const c = this.cfg(), o = u.role === "owner";
    return { email: u.email, owner: o, plan: u.plan, planName: o ? "ఓనర్" : c.plans[u.plan].name, until: u.plan === "free" ? 0 : u.until, left: o ? null : Math.max(0, c.plans[u.plan].credits - u.used), total: c.plans[u.plan].credits, lic: o || u.plan !== "free" };
  }
  async login(u) {
    const t = rnd(32); this.q.exec("DELETE FROM sess WHERE exp<?", Date.now());
    this.q.exec("INSERT INTO sess VALUES(?,?,?)", await sha(t), u.id, Date.now() + 30 * DAY);
    return J({ me: this.me(this.fresh(u.id)) }, 200, { "set-cookie": `lv=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` });
  }
  async create(email, p, role) {
    email = String(email || "").trim().toLowerCase(); p = String(p || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw new Err("ఈమెయిల్ సరిగ్గా లేదు.");
    if (p.length < 8 || p.length > 200) throw new Err("పాస్‌వర్డ్ కనీసం 8 అక్షరాలు ఉండాలి.");
    const salt = rnd(16), h = await pw(p, salt), id = rnd(8), n = Date.now();
    if (this.one("SELECT 1 FROM users WHERE email=?", email)) throw new Err("ఈ ఈమెయిల్‌తో ఖాతా ఇప్పటికే ఉంది. లాగిన్ అవ్వండి.");
    if (role === "owner" && this.one("SELECT 1 FROM users WHERE role='owner'")) throw new Err("ఓనర్ ఖాతా ఇప్పటికే ఉంది.", 403);
    this.q.exec("INSERT INTO users VALUES(?,?,?,?,?,'free',0,0,?,?)", id, email, salt, h, role, n, n); return { id };
  }
  charge(u, cost) {
    if (u.role === "owner") return;
    const left = this.cfg().plans[u.plan].credits - u.used;
    if (cost > left) throw new Err(`క్రెడిట్లు సరిపోవు. కావాల్సినవి ${cost}, ఉన్నవి ${Math.max(0, left)}.`, 402);
    this.q.exec("UPDATE users SET used=used+? WHERE id=?", cost, u.id);
  }
  log(u, voice, text) {
    const id = "LV" + rnd(6).toUpperCase(), o = u.role === "owner";
    this.q.exec("INSERT INTO gens VALUES(?,?,?,?,?,?,?,?)", id, u.id, voice, text.length, o ? "owner" : u.plan, o || u.plan !== "free" ? 1 : 0, text.slice(0, 60), Date.now()); return id;
  }
  async fetch(req) {
    try { return await this.route(req, new URL(req.url).pathname.slice(5)) }
    catch (e) { if (!(e instanceof Err)) console.error(e); return J({ error: e instanceof Err ? e.message : "సర్వర్‌లో సమస్య వచ్చింది. మళ్లీ ప్రయత్నించండి." }, e.s || 500) }
  }
  async route(req, p) {
    const u = await this.user(req), c = this.cfg(), ip = req.headers.get("cf-connecting-ip") || "";
    if (req.method === "GET") {
      if (p === "state") return J({ me: this.me(u), plans: c.plans, days: c.days, whatsapp: c.whatsapp, hd: !!this.get("gkey"), hdRate: c.hdRate, hdVoices: HD, hdLangs: LANGS, canBuy: !!c.upi, upi: c.upi, payee: c.payee, claimed: !!this.one("SELECT 1 FROM users WHERE role='owner'") });
      if (p.startsWith("license/")) {
        const g = this.one("SELECT id,voice,chars,plan,lic,at FROM gens WHERE id=?", p.slice(8).toUpperCase()); if (!g) throw new Err("ఈ నంబర్‌తో ఆడియో లేదు.", 404); return J(g);
      }
      if (!u) throw new Err("ముందు లాగిన్ అవ్వండి.", 401);
      if (p === "account") return J({ gens: this.all("SELECT id,voice,chars,lic,snip,at FROM gens WHERE uid=? ORDER BY at DESC LIMIT 50", u.id), orders: this.all("SELECT id,plan,amount,utr,status,at FROM orders WHERE uid=? ORDER BY at DESC LIMIT 20", u.id) });
      if (p === "admin") {
        this.own(u); return J({
          cfg: c, gkey: !!this.get("gkey"), hdUsed: this.hdUsed(),
          orders: this.all("SELECT o.*,u.email FROM orders o JOIN users u ON u.id=o.uid ORDER BY (o.status='pending') DESC,o.at DESC LIMIT 100"),
          users: this.all("SELECT id,email,role,plan,until,used,at FROM users ORDER BY at DESC LIMIT 200"),
          stats: { users: this.one("SELECT count(*) n FROM users WHERE role!='owner'").n, paid: this.one("SELECT count(*) n FROM users WHERE plan!='free' AND until>?", Date.now()).n, money: this.one("SELECT coalesce(sum(amount),0) n FROM orders WHERE status='approved'").n }
        });
      }
      throw new Err("లేదు", 404);
    }
    if (req.method !== "POST") throw new Err("లేదు", 405);
    const b = await req.json().catch(() => { throw new Err("తప్పు రిక్వెస్ట్") }) || {};
    if (p === "setup") {
      this.limit("setup", 10, 36e5);
      if (!this.env.SETUP_HASH || await sha(String(b.key || "")) !== this.env.SETUP_HASH) throw new Err("సెటప్ కీ తప్పు.", 403);
      return this.login(await this.create(b.email, b.password, "owner"));
    }
    if (p === "signup") { this.limit("s" + ip, 5, DAY); return this.login(await this.create(b.email, b.password, "user")) }
    if (p === "login") {
      const m = String(b.email || "").trim().toLowerCase(); this.limit("l" + m, 8, 9e5); this.limit("i" + ip, 30, 9e5);
      const x = this.one("SELECT * FROM users WHERE email=?", m), h = await pw(String(b.password || "").slice(0, 200), x ? x.salt : "x");
      if (!x || h !== x.hash) throw new Err("ఈమెయిల్ లేదా పాస్‌వర్డ్ తప్పు.", 401); return this.login(x);
    }
    if (p === "logout") { const t = /lv=([a-f0-9]{64})/.exec(req.headers.get("cookie") || ""); if (t) this.q.exec("DELETE FROM sess WHERE t=?", await sha(t[1])); return J({}, 200, { "set-cookie": "lv=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax" }) }
    if (!u) throw new Err("ముందు లాగిన్ అవ్వండి.", 401);
    if (p === "password") {
      this.limit("p" + u.id, 8, 9e5);
      if (await pw(String(b.old || ""), u.salt) !== u.hash) throw new Err("పాత పాస్‌వర్డ్ తప్పు.");
      await this.setPw(u.id, b.password); return this.login(u);
    }
    if (p === "gen") {
      const text = this.text(b.text, 5000); if (!OPEN.includes(b.voice)) throw new Err("వాయిస్ ఎంచుకోండి.");
      this.charge(u, text.length); return J({ id: this.log(u, b.voice, text), me: this.me(this.fresh(u.id)) });
    }
    if (p === "hd") {
      const key = this.get("gkey"); if (!key) throw new Err("HD వాయిస్‌లు ఇంకా ఆన్ చేయలేదు.");
      if (u.role !== "owner" && u.plan === "free") throw new Err("HD వాయిస్‌లకు ప్రో ప్లాన్ కావాలి.", 402);
      const [l, v] = String(b.voice || "").split("/"); if (!LANGS.includes(l) || !HD.includes(v)) throw new Err("వాయిస్ ఎంచుకోండి.");
      const text = this.text(b.text, 3000), n = text.length, cost = n * c.hdRate, sp = Math.min(1.5, Math.max(.6, +b.speed || 1));
      if (this.hdUsed() + n > c.hdCap) throw new Err("ఈ నెల HD పరిమితి అయిపోయింది. మామూలు వాయిస్‌లు వాడండి.", 429);
      this.charge(u, cost); this.hdUsed(n);
      try {
        const out = [];
        for (const t of split(text, 1400)) {
          const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify({ input: { text: t }, voice: { languageCode: l, name: `${l}-Chirp3-HD-${v}` }, audioConfig: { audioEncoding: "MP3", speakingRate: sp } }) });
          const d = await r.json(); if (!r.ok) { console.error("google", r.status, d.error?.message); throw new Err(u.role === "owner" ? "Google: " + (d.error?.message || r.status) : "HD వాయిస్ ఇప్పుడు పనిచేయడం లేదు. క్రెడిట్లు కట్ కాలేదు.", 502) }
          out.push(Uint8Array.from(atob(d.audioContent), x => x.charCodeAt(0)));
        }
        const id = this.log(u, b.voice, text);
        return new Response(new Blob(out), { headers: { "content-type": "audio/mpeg", "x-gen": id, "cache-control": "no-store" } });
      } catch (e) { if (u.role !== "owner") this.q.exec("UPDATE users SET used=max(0,used-?) WHERE id=?", cost, u.id); this.hdUsed(-n); throw e }
    }
    if (p === "order") {
      const pl = c.plans[b.plan], utr = String(b.utr || "").trim(); if (!pl || !pl.price) throw new Err("ప్లాన్ ఎంచుకోండి."); if (!c.upi) throw new Err("పేమెంట్ ఇంకా ఆన్ చేయలేదు.");
      if (!/^\d{12}$/.test(utr) || /^(\d)\1+$/.test(utr)) throw new Err("UTR తప్పు. UPI యాప్‌లో కనిపించే 12 అంకెల నంబర్ ఇవ్వండి.");
      this.limit("o" + u.id, 6, 36e5);
      if (this.one("SELECT 1 FROM orders WHERE utr=? AND status!='rejected'", utr)) throw new Err("ఈ UTR ఇప్పటికే వాడారు.");
      if (this.one("SELECT 1 FROM orders WHERE uid=? AND status='pending'", u.id)) throw new Err("మీ పాత పేమెంట్ ఇంకా చెకింగ్‌లో ఉంది.");
      this.q.exec("INSERT INTO orders VALUES(?,?,?,?,?,'pending',?)", rnd(6), u.id, b.plan, pl.price, utr, Date.now()); return J({ ok: 1 });
    }
    this.own(u);
    if (p === "admin/order") {
      const o = this.one("SELECT * FROM orders WHERE id=? AND status='pending'", String(b.id)); if (!o) throw new Err("ఈ ఆర్డర్ ఇప్పటికే పూర్తయింది.");
      if (b.ok) this.grant(o.uid, o.plan, c.days); this.q.exec("UPDATE orders SET status=? WHERE id=?", b.ok ? "approved" : "rejected", o.id); return J({ ok: 1 });
    }
    if (p === "admin/plan") { if (!c.plans[b.plan]) throw new Err("ప్లాన్ లేదు"); const x = this.fresh(String(b.id)); if (!x) throw new Err("యూజర్ లేరు"); if (b.plan === "free") this.q.exec("UPDATE users SET plan='free',until=0,used=0,ps=? WHERE id=?", Date.now(), x.id); else this.grant(x.id, b.plan, c.days); return J({ ok: 1 }) }
    if (p === "admin/reset") { const t = rnd(5); await this.setPw(String(b.id), t); return J({ temp: t }) }
    if (p === "admin/cfg") {
      const n = (v, lo, hi) => { v = Math.round(+v); if (!(v >= lo && v <= hi)) throw new Err("ఒక నంబర్ సరిగ్గా లేదు."); return v }, x = b.cfg || {}, upi = String(x.upi || "").trim();
      if (upi && !/^[\w.\-]{2,}@[A-Za-z][\w.]+$/.test(upi)) throw new Err("UPI ID సరిగ్గా లేదు. ఉదాహరణ: name@ybl");
      const plans = {}; for (const k in DEF.plans) plans[k] = { name: String(x.plans?.[k]?.name || DEF.plans[k].name).slice(0, 30), price: k === "free" ? 0 : n(x.plans[k].price, 1, 1e5), credits: n(x.plans[k].credits, 0, 1e8) };
      this.set("cfg", { upi, payee: String(x.payee || "Loki Voice").slice(0, 50), whatsapp: String(x.whatsapp || "").replace(/\D/g, "").slice(0, 15), hdCap: n(x.hdCap, 0, 1e9), hdRate: n(x.hdRate, 1, 100), days: n(x.days, 1, 3650), plans });
      if (b.gkey) this.set("gkey", String(b.gkey).trim()); if (b.gkeyOff) this.q.exec("DELETE FROM kv WHERE k='gkey'"); return J({ ok: 1 });
    }
    throw new Err("లేదు", 404);
  }
  own(u) { if (u.role !== "owner") throw new Err("ఇది ఓనర్‌కి మాత్రమే.", 403) }
  text(t, max) { t = String(t || "").trim(); if (!t) throw new Err("టెక్స్ట్ రాయండి."); if (t.length > max) throw new Err(`ఒకసారికి ${max} అక్షరాలు మాత్రమే.`); return t }
  async setPw(id, p) { p = String(p || ""); if (p.length < 8 || p.length > 200) throw new Err("పాస్‌వర్డ్ కనీసం 8 అక్షరాలు ఉండాలి."); const s = rnd(16), h = await pw(p, s); this.q.exec("UPDATE users SET salt=?,hash=? WHERE id=?", s, h, id); this.q.exec("DELETE FROM sess WHERE uid=?", id) }
  grant(id, plan, days) { const u = this.fresh(id), n = Date.now(), from = u.plan === plan && u.until > n ? u.until : n; this.q.exec("UPDATE users SET plan=?,until=?,used=0,ps=? WHERE id=?", plan, from + days * DAY, n, id) }
}
function split(t, max) { const o = []; let c = ""; for (const s of t.match(/[^.!?।\n]+[.!?।\n]*|[.!?।\n]+/g) || [t]) for (const w of s.length > max ? s.match(new RegExp(`[\\s\\S]{1,${max}}`, "g")) : [s]) { if ((c + w).length > max) { o.push(c); c = "" } c += w } if (c.trim()) o.push(c); return o.filter(x => x.trim()) }
export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (p.startsWith("/api/")) {
      if (req.method === "POST") { const o = req.headers.get("origin"); if (o && o !== url.origin) return J({ error: "తప్పు రిక్వెస్ట్" }, 403); if (+req.headers.get("content-length") > 60000) return J({ error: "టెక్స్ట్ చాలా పెద్దది" }, 413) }
      return env.VOICE.get(env.VOICE.idFromName("main")).fetch(req);
    }
    const m = /^\/v\/((?:te|en|es|fr|de)\/([a-z]{2}_[A-Z]{2})\/([a-z]+)\/(low|medium)\/\2-\3-\4\.onnx(?:\.json)?)$/.exec(p);
    if (m && OPEN.includes(m[3])) {
      const r = await fetch("https://huggingface.co/rhasspy/piper-voices/resolve/main/" + m[1], { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 2592000, "300-599": 0 } } });
      if (!r.ok) { console.error("voice", r.status, m[1]); return new Response("voice " + r.status, { status: 502 }) }
      const h = new Headers({ "content-type": "application/octet-stream", "cache-control": "public, max-age=2592000" }), n = r.headers.get("content-length"); if (n) h.set("content-length", n);
      return new Response(r.body, { headers: h });
    }
    if (p === "/tts.js") return new Response(TTS, { headers: sec("text/javascript;charset=utf-8") });
    if (p === "/") return new Response(APP, { headers: sec("text/html;charset=utf-8") });
    return Response.redirect(url.origin + "/", 302);
  }
};
