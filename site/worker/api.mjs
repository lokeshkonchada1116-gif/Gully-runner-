import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";
import nodemailer from "nodemailer";
import SETUP_HASH from "./setup-hash.mjs";
import { newKeys, push } from "./push.js";

const PART = 4 * 1024 * 1024;           // one stored piece of a video; fits the 6 MB function limit
const DAY = 86400e3;
const env = (k) => globalThis.TEST_ENV?.[k];
const db = () => getStore({ name: "loki", consistency: "strong" });
const media = () => getStore({ name: "loki-media", consistency: "strong" });

class Fail extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }
const json = (o, status = 200, headers = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const get = (k) => db().get(k, { type: "json" });
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const eh = (email) => sha(email).slice(0, 40);
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const rid = () => crypto.randomBytes(8).toString("hex");

/* ---------- small helpers ---------- */
let secretCache;
async function secret() {
  if (secretCache) return secretCache;
  await db().set("secret", crypto.randomBytes(32).toString("hex"), { onlyIfNew: true });
  return (secretCache = await db().get("secret"));
}
const mac = async (s) => crypto.createHmac("sha256", await secret()).update(s).digest("base64url");
async function sign(o) { const p = Buffer.from(JSON.stringify(o)).toString("base64url"); return p + "." + (await mac(p)); }
async function unsign(t, kind) {
  const [p, m] = String(t || "").split(".");
  if (!p || !m || !same(m, await mac(p))) return null;
  const o = JSON.parse(Buffer.from(p, "base64url").toString());
  return o.k === kind && o.x > Date.now() ? o : null;
}
// Each try claims a create-once slot, so parallel requests cannot get extra tries.
async function takeSlot(prefix, max) {
  const { blobs } = await db().list({ prefix: prefix + "/" });
  for (let i = blobs.length; i < max; i++) {
    const { modified } = await db().set(`${prefix}/${i}`, "1", { onlyIfNew: true });
    if (modified) return true;
  }
  return false;
}
async function limit(kind, who, max, windowMs) {
  const ok = await takeSlot(`rl/${kind}/${sha(who).slice(0, 24)}/${Math.floor(Date.now() / windowMs)}`, max);
  if (!ok) throw new Fail(429, "slow", "చాలాసార్లు ప్రయత్నించారు. కొంతసేపు ఆగి మళ్లీ చేయండి.");
}
const scrypt = (pw, salt) => new Promise((r, j) => crypto.scrypt(pw, salt, 64, (e, k) => (e ? j(e) : r(k.toString("hex")))));
async function hashPw(pw) { const salt = rid() + rid(); return { salt, hash: await scrypt(pw, salt), v: rid() }; }
const checkPw = async (u, pw) => same(u.hash, await scrypt(pw, u.salt));
function goodPw(pw) { if (typeof pw !== "string" || pw.length < 8 || pw.length > 200) throw new Fail(400, "pw", "Password కనీసం 8 అక్షరాలు ఉండాలి."); return pw; }
function goodAdminPw(pw) { if (typeof pw !== "string" || pw.length < 8 || pw.length > 200) throw new Fail(400, "pw", "Kotha password kaneesam 8 aksharalu undali."); return pw; }
function goodEmail(e) {
  e = String(e || "").trim().toLowerCase();
  if (e.length > 200 || !/^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[a-z]{2,}$/.test(e)) throw new Fail(400, "email", "Email సరిగ్గా లేదు. ఒకసారి చూడండి.");
  return e;
}
const cookie = (name, val, age) => `${name}=${val}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
function readCookie(req, name) {
  for (const c of (req.headers.get("cookie") || "").split(/;\s*/)) if (c.startsWith(name + "=")) return c.slice(name.length + 1);
}

/* ---------- people ---------- */
const MAX_DEVICES = 2;
const devKey = (email, n) => `dev/${eh(email)}/${n}`;
function deviceName(ua = "") {
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android phone" : /Windows/.test(ua) ? "Windows computer" : /Mac OS/.test(ua) ? "Mac" : "Device";
  const br = /Instagram/.test(ua) ? "Instagram" : /FBAN|FBAV/.test(ua) ? "Facebook" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Edg/.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  return `${os}, ${br}`;
}
const devices = async (email) => (await Promise.all([...Array(MAX_DEVICES).keys()].map(async (n) => { const d = await get(devKey(email, n)); return d && { slot: n, ...d }; }))).filter(Boolean);
// Each device takes one of two create-once slots, so two logins at the same moment cannot make a third.
async function claimDevice(email, req) {
  const old = await unsign(readCookie(req, "s"), "s"), id = old ? old.d : rid(), list = await devices(email);
  let slot = list.find((d) => d.id === id)?.slot;
  if (slot === undefined) {
    if (list.length >= MAX_DEVICES) return null;
    if (!(await takeSlot(`devnew/${eh(email)}/${Math.floor(Date.now() / (30 * DAY))}`, 8))) throw new Fail(429, "swaps", "ఈ నెలలో చాలా devices మార్చారు. మమ్మల్ని సంప్రదించండి.");
    for (let n = 0; n < MAX_DEVICES && slot === undefined; n++)
      if ((await db().setJSON(devKey(email, n), { id, name: deviceName(req.headers.get("user-agent") || ""), at: Date.now() }, { onlyIfNew: true })).modified) slot = n;
    if (slot === undefined) return null;
  }
  return json({ ok: true }, 200, await seat({ e: email, n: slot, d: id }));
}
// One cookie holds the device's lasting id and, while logged in, whose seat it has.
const seat = async (o) => ({ "set-cookie": cookie("s", await sign({ k: "s", ...o, x: Date.now() + 390 * DAY }), 390 * 86400) });
async function me(req) {
  const o = await unsign(readCookie(req, "s"), "s");
  if (!o?.e) return null;
  const d = await get(devKey(o.e, o.n));
  return d && d.id === o.d ? { email: o.e, slot: o.n, device: o.d } : null;
}
const loginOr = async (email, req) => (await claimDevice(email, req)) ||
  json({ full: true, devices: (await devices(email)).map(({ slot, name, at }) => ({ slot, name, at })), ticket: await sign({ k: "t", e: email, n: rid(), x: Date.now() + 15 * 60e3 }) });
async function isAdmin(req) {
  const o = await unsign(readCookie(req, "a"), "a");
  if (!o) return false;
  const a = await get("admin");
  return !!a && a.v === o.v;
}
async function adminSession(v) { return { "set-cookie": cookie("a", await sign({ k: "a", v, x: Date.now() + 30 * DAY }), 30 * 86400) }; }

/* ---------- settings, mail, Razorpay ---------- */
// Starting text for the footer pages. The admin page can change or empty each one.
const PAGES = {"refund": "కింది సందర్భాల్లో payment చేసిన 7 రోజుల్లో మాకు message చేయండి (Contact page చూడండి):\n1. ఒకే season కి రెండుసార్లు payment అయితే\n2. Payment అయినా videos open కాకపోతే, మేం కూడా సరిచేయలేకపోతే\n\nవివరాలు చూసి, మీరు payment చేసిన account కే డబ్బు తిరిగి పంపిస్తాం. Bank ని బట్టి డబ్బు రావడానికి 5 నుంచి 7 పని దినాలు పట్టవచ్చు.\n\nఇది digital course. Videos open అయ్యాక, నచ్చలేదని refund ఇవ్వలేము.\n\nRefund within 7 days if you were charged twice, or if the videos do not open and we cannot fix it. No refund after the videos have opened.", "about": "నేను Lokesh Konchada. LOKI EXPLAINS లో science విషయాలను 3D videos తో తెలుగులో చెబుతాను. అలాంటి videos ఎలా చేయాలో ఈ website లో మొదటి నుంచి నేర్పిస్తాను.", "address": "Lokesh Konchada\nLOKI EXPLAINS\nVizianagaram, Andhra Pradesh 535218\n\nInstagram: @loki_explains03"};
const settings = async () => ({ ...PAGES, ...((await get("settings")) || {}) });
const isTest = (s) => (s.rzpId || "").startsWith("rzp_test_");
// UPI: customers pay the owner's own UPI ID and the owner approves each payment. Live Razorpay keys take over from it.
const payBy = (s) => { const r = s.rzpId && s.rzpSecret; return !s.gmail || !s.gmailPass ? "" : r && !(isTest(s) && s.upiId) ? "rzp" : s.upiId ? "upi" : ""; };
const claims = async (email) => (await Promise.all((await db().list({ prefix: "claim/" + (email ? eh(email) + "/" : "") })).blobs.map((b) => get(b.key)))).filter(Boolean);
const claimKey = (o) => `claim/${eh(o.email)}/${o.id}`;
const WAIT = "మీ payment వివరాలు అందాయి. చూసి confirm చేయగానే email వస్తుంది. మళ్లీ కట్టకండి.";
const h = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const letter = (lines, btn, url, after = "") => `<div style="font-family:sans-serif;max-width:440px;color:#002119;font-size:16px;line-height:1.5">${lines.map((l) => `<p>${h(l)}</p>`).join("")}<p style="margin:20px 0"><a href="${h(url)}" style="background:#ff7a45;color:#002119;font-weight:700;text-decoration:none;padding:14px 22px;border-radius:8px;display:inline-block">${h(btn)}</a></p>${after ? `<p style="color:#667;font-size:14px">${h(after)}</p>` : ""}</div>`;
function mailer(s) {
  if (!s.gmail || !s.gmailPass) throw new Fail(503, "mail", "OTP email ఇంకా set చేయలేదు.");
  const opt = env("TEST_SMTP_PORT")
    ? { host: "127.0.0.1", port: +env("TEST_SMTP_PORT"), secure: false, ignoreTLS: true }
    : { host: "smtp.gmail.com", port: 465, secure: true, auth: { user: s.gmail, pass: s.gmailPass } };
  return nodemailer.createTransport({ ...opt, connectionTimeout: 15000 });
}
async function sendMail(s, to, subject, text, html) {
  const t = mailer(s);
  // Remembers a refused Gmail login so the admin page can warn about it until an email goes out again.
  const flag = async (bad) => { const c = (await get("settings")) || {}; if (!!c.mailBad !== bad) await db().setJSON("settings", { ...c, mailBad: bad }); };
  const go = () => t.sendMail({ from: { name: s.name || "LOKI EXPLAINS", address: s.gmail }, to, subject, text, html });
  try { try { await go(); } catch (e) { if (!e.early) throw e; await go(); } await flag(false); }   // Gmail sometimes doesn't answer the first time
  catch (e) { console.error("mail failed", e.code || e.name); if (e.code === "SMTP535" || e.code === "SMTP534") { await flag(true); throw new Fail(502, "mail", "Gmail login avvaledu: Gmail address leda App Password tappu. Ade Gmail account lo kotha App Password teesukoni Settings lo pettandi."); } throw new Fail(502, "mail", "Email వెళ్లలేదు. కొంతసేపు ఆగి మళ్లీ ప్రయత్నించండి."); }
}
async function rzp(s, path, body) {
  const r = await fetch((env("TEST_RZP_URL") || "https://api.razorpay.com") + "/v1" + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: "Basic " + Buffer.from(s.rzpId + ":" + s.rzpSecret).toString("base64"), "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const o = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("razorpay", path.split("/")[1], r.status, o?.error?.code); throw new Fail(502, "pay", "Payment service స్పందించలేదు. మళ్లీ ప్రయత్నించండి."); }
  return o;
}
async function sendOtp(email, ip, origin) {
  const s = await settings();
  mailer(s);
  await limit("otp-ip", ip, 20, 3600e3);
  await limit("otp", email, 6, 3600e3);
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0"), n = rid();
  await db().setJSON("otp/" + eh(email), { h: await mac("otp" + n + code), n, x: Date.now() + 10 * 60e3 });
  // Built like the "your videos are open" email, which reaches the inbox, and with a button for anyone who can't copy the code.
  const link = `${origin}/#open=${await sign({ k: "l", e: email, n: rid(), x: Date.now() + 10 * 60e3 })}`, brand = s.name || "LOKI EXPLAINS";
  const t = [`${brand} లో login అవ్వడానికి మీ OTP: ${code}`, "లేదా కింద button నొక్కండి, నేరుగా login అవుతారు."], end = "OTP, button రెండూ 10 నిమిషాలే పనిచేస్తాయి. వీటిని ఎవరికీ పంపకండి. మీరు అడగకపోతే ఈ email ని వదిలేయండి.";
  await sendMail(s, email, `మీ login OTP ${code} - ${brand}`, [...t, link, end].join("\n\n"), letter(t, "Login అవ్వండి", link, end).replace(code, `<b style="font-size:30px;letter-spacing:4px;white-space:nowrap">${code}</b>`));
}

/* ---------- purchases ---------- */
// How long a purchase lasts: whole months from the day it was bought, to the end of that day in India. 0 means for good.
const lasts = (months, from) => { if (!months) return 0; const d = new Date(from + 330 * 60e3), day = d.getUTCDate(), e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)); e.setUTCDate(Math.min(day, new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate())); return e.getTime() + DAY - 1000 - 330 * 60e3; };
const alive = (r) => !r.until || r.until > Date.now(), until = (r) => r.until || Infinity;
const day = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
async function bought(email, s) {   // everything ever bought, run out or not
  const { blobs } = await db().list({ prefix: `own/${eh(email)}/` });
  return (await Promise.all(blobs.map((b) => get(b.key)))).filter((r) => r && (!r.test || isTest(s)));   // test payments stop counting once live keys are in
}
async function owned(email, s) {
  return (await bought(email, s)).filter(alive).map((r) => r.season);
}
/* ---------- the owner's phone ---------- */
let SITE = "";   // this site's own address, set by each request
const pushKeys = async () => (await get("push-key")) || (await db().setJSON("push-key", await newKeys(), { onlyIfNew: true }), get("push-key"));
const PUSH_HOST = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
// Never holds up or fails the thing it reports. Returns how many phones it reached.
async function tell(title, body, tag, only) {
  try {
    const subs = (await list("push/")).filter((x) => !only || x.id === only); if (!subs.length) return 0;
    const keys = await pushKeys();
    return (await Promise.all(subs.map(async (x) => {
      try {
        const st = await push(x, { title, body, tag, url: "/admin" }, keys, SITE);
        if (st === 404 || st === 410) await db().delete("push/" + x.id); else if (st >= 300) console.error("push", st);
        return st < 300;
      } catch (e) { console.error("push", e.message); return false; }
    }))).filter(Boolean).length;
  } catch (e) { console.error("push", e.message); return 0; }
}
async function sold(o) {
  const all = (await list("sale/")).filter((x) => !x.manual && !x.test);
  await tell(`${o.test ? "Test: " : ""}₹${o.amount} vachindi! ${o.title}`, `${o.email} konnaru. Ippati varaku ${all.length} sales, ₹${all.reduce((n, x) => n + x.amount, 0).toLocaleString("en-IN")}.`, "sale-" + o.id);
}
async function grant(o, paymentId) {
  const rec = { season: o.season, order: o.id, payment: paymentId, test: !!o.test, at: Date.now(), until: lasts(o.months, Date.now()) };   // o.months is what the buyer was promised
  const key = `own/${eh(o.email)}/${o.season}`;
  const old = await get(key);
  if (!old || (old.test && !rec.test) || (old.order !== o.id && until(rec) > until(old))) await db().setJSON(key, rec);
  const { modified } = await db().setJSON("sale/" + o.id, { ...rec, email: o.email, title: o.title, amount: o.amount, coupon: o.coupon || "", manual: !!o.manual }, { onlyIfNew: true });
  if (modified && !o.manual && !o.test) await db().set(`seat/${o.season}/${o.id}`, "1");
  if (o.coupon) await db().set(`cuse/${o.coupon}/${o.id}`, "1");
  await db().delete(`pend/${eh(o.email)}/${o.id}`);
  return modified;   // true the first time this sale is written
}
// Accept only money Razorpay itself reports as captured for the right order and amount.
async function settle(s, o, p) {
  if (p.order_id !== o.id || p.amount !== o.amount * 100 || p.currency !== "INR") return false;
  if (p.status === "authorized") p = await rzp(s, `/payments/${p.id}/capture`, { amount: p.amount, currency: "INR" });
  if (p.status !== "captured") return false;
  if (await grant(o, p.id)) {
    await sold(o);
    const t = [`Rs ${o.amount} Razorpay lo vachindi (${o.title}).`, `Payment ID: ${p.id}`, `${o.email} ki videos open ayyayi. Meeru emi cheyakkarledu.`];
    try { await sendMail(s, s.gmail, `${o.test ? "Test: " : ""}Rs ${o.amount} vachindi - ${o.title}`.replace(/[\r\n]/g, " "), t.join("\n\n"), letter(t, "Admin open cheyandi", SITE + "/admin")); } catch (e) { console.error("owner mail", e.message); }
  }
  return true;
}
// Someone who paid but closed the page: ask Razorpay when they next sign in.
async function recover(email, s) {
  if (!s.rzpId) return;
  const { blobs } = await db().list({ prefix: `pend/${eh(email)}/` });
  for (const b of blobs.slice(-10)) {
    try {
      const o = await get("order/" + b.key.split("/").pop());
      if (!o || o.test !== isTest(s)) continue;
      const { items = [] } = await rzp(s, `/orders/${o.id}/payments`);
      for (const p of items) if (["captured", "authorized"].includes(p.status) && (await settle(s, o, p))) break;
      if (Date.now() - o.at > 3 * DAY) await db().delete(b.key);
    } catch (e) { console.error("recover", e.message); }
  }
}

/* ---------- videos ---------- */
const EX = "examples";                // free showcase; every other group is a paid season
const list = async (prefix) => {
  const { blobs } = await db().list({ prefix });
  return (await Promise.all(blobs.map((b) => get(b.key)))).filter(Boolean).sort((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
};
const HEXC = /^#[0-9a-f]{6}$/;
const PARTS = ["examples", "seasons", "how", "faq"];   // built-in sections of the home page
// After the offer's last day (Indian time) the season goes back to its original price by itself.
const offerOn = (v) => !v.ends || Date.now() <= Date.parse(v.ends + "T23:59:59+05:30");
// Seats: a real limit the owner sets. Each sale takes one; at zero the offer ends, or sales stop.
const seatsLeft = async (v) => (v.seats ? Math.max(0, v.seats - (await db().list({ prefix: `seat/${v.id}/` })).blobs.length) : null);
const withLeft = async (v) => ({ ...v, left: await seatsLeft(v) });
const full = (v) => v.left === 0 && v.seatStop;
const priceOf = (v) => (offerOn(v) && !(v.left === 0 && !v.seatStop) ? v.price : v.mrp);
async function coupon(code, season) {
  const c = await get("coupon/" + String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20));
  if (!c || !c.on || (c.season && c.season !== season.id) || (c.ends && !offerOn(c)) || (c.max && (await db().list({ prefix: `cuse/${c.code}/` })).blobs.length >= c.max)) throw new Fail(404, "coupon", "ఈ coupon పనిచేయదు.");
  return { code: c.code, pct: c.pct, price: Math.max(1, Math.round((priceOf(season) * (100 - c.pct)) / 100)) };
}
// The first admin visit gets a ready lesson plan. Nothing in it reaches customers until a video is uploaded and the price is saved.
const PLAN = [["Introduction", "ఈ season లో ఏమి నేర్చుకుంటారు, చివరికి మీరు ఏ video చేయగలుగుతారు.", true], ["Example videos", "మేం చేసిన videos చూసి, వాటిలో hook, scene, caption ఎలా ఉన్నాయో గమనించడం.", false], ["అవసరం ఉన్న apps", "Script, 3D, voice, editing కి ఏ apps కావాలి. ఏవి free, ఏవి paid.", false], ["ఆ apps ఎలా వాడాలి", "ఒక్కో app లో account, settings, మొదటి చిన్న practice.", false], ["Videos ఎలా చేశాం", "Topic నుంచి script, 3D scene, camera, voice వరకు ఒక పూర్తి video.", false], ["Editing", "Cuts, captions, music, sound effects, చివరి export settings.", false], ["Upload", "Thumbnail, title, description, hashtags, tags పెట్టి YouTube, Instagram లో upload చేయడం.", false], ["Upload తర్వాత", "Views, retention చూడటం, comments కి జవాబు, తర్వాతి video బాగా చేయడం.", false]];
async function seed() {
  if (await db().get("seeded") || !(await db().set("seeded", "1", { onlyIfNew: true })).modified) return;
  if ((await db().list({ prefix: "season/" })).blobs.length) return;
  const season = rid();
  await db().setJSON("season/" + season, { id: season, title: "Season 1", price: 299, mrp: 999, desc: "", ends: "", cover: "", live: false, pos: 0 });
  for (const [i, [title, desc, free]] of PLAN.entries()) { const id = rid(); await db().setJSON("video/" + id, { id, season, title, desc, live: true, free, file: null, yt: "", ig: "", duration: 0, thumb: "", pos: i }); }
}
const seasons = async () => Promise.all((await list("season/")).map(withLeft)), videos = () => list("video/");
const ready = (v) => v.live && !!(v.file || v.yt || v.ig);
const look = (s) => ({ name: s.name || "LOKI EXPLAINS", logo: s.logo ? `/api/thumb/${s.logo}` : "logo.jpg", links: s.links || [{ label: "YouTube", url: "https://www.youtube.com/@lokiexplains03" }, { label: "Instagram", url: "https://www.instagram.com/loki_explains03" }],
  colors: !s.colors || (s.colors.main === "#1a41dc" && s.colors.btn === "#ffc21a" && s.colors.bg === "#eef2ff") ? { main: "#00664f", btn: "#ff7a45", bg: "#e6f4ec" } : s.colors, banner: { on: false, te: "", en: "", url: "", ...s.banner, img: s.banner?.photo ? `/api/thumb/${s.banner.photo}` : "" }, wa: s.wa || "",
  parts: (s.parts || PARTS.map((id) => ({ id, on: true }))).map((p) => (p.photo ? { ...p, img: `/api/thumb/${p.photo}` } : p)) });
const pub = (v) => ({ id: v.id, title: v.title, desc: v.desc, duration: v.duration, free: !!v.free, yt: v.yt || "", ig: v.ig || "", thumb: v.thumb ? `/api/thumb/${v.thumb}` : null });
const nextPos = (a) => Math.max(-1, ...a.map((x) => x.pos)) + 1;
async function stream(req, id) {
  const [m, s, v] = await Promise.all([me(req), settings(), get("video/" + id)]);
  if (!v || !v.file) return new Response("Not found", { status: 404 });
  const open = v.live && (v.free || v.season === EX || (m && (await owned(m.email, s)).includes(v.season)));
  if (!open && !(await isAdmin(req))) return new Response("Not allowed", { status: 403 });
  const { size, up, mime } = v.file;
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "bytes=0-");
  let start = 0, end = size - 1;
  if (r) {
    if (r[1] === "" && r[2] !== "") start = Math.max(0, size - +r[2]);
    else { start = +(r[1] || 0); if (r[2] !== "") end = Math.min(end, +r[2]); }
  }
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  const n = Math.floor(start / PART);
  end = Math.min(end, (n + 1) * PART - 1);
  const buf = await media().get(`${up}/${n}`, { type: "arrayBuffer" });
  if (!buf) return new Response("Missing part", { status: 500 });
  return new Response(buf.slice(start - n * PART, end - n * PART + 1), {
    status: 206,
    headers: { "content-type": mime, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1), "cache-control": "private, no-store" },
  });
}
/* ---------- files and links of a season: only its buyers get them ---------- */
const resOf = () => list("res/");
const ROOM = 4.6e9;   // the free plan holds 5 GB in all
const room = async () => [...(await videos()), ...(await resOf())].reduce((n, x) => n + (x.file?.size || 0), 0);
const resPub = ({ id, title, desc, url, file }) => ({ id, title, desc, url: url || "", size: file?.size || 0, type: file ? (/\.(\w{1,5})$/.exec(file.name) || [])[1]?.toUpperCase() || "FILE" : "" });
async function sendFile(req, id) {
  const [m, s, v] = await Promise.all([me(req), settings(), get("res/" + id)]);
  if (!v || !v.file) return new Response("Not found", { status: 404 });
  if (!(m && (await owned(m.email, s)).includes(v.season)) && !(await isAdmin(req))) return new Response("Not allowed", { status: 403 });
  const { up, size, name } = v.file, r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || ""), start = r ? +r[1] : 0, end = r && r[2] ? Math.min(+r[2], size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  // One piece at a time, only as fast as the phone takes it.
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
    } catch (e) { await w.abort(e).catch(() => {}); }
  })();
  return new Response(readable, { status: r ? 206 : 200, headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\%]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`,
    "x-content-type-options": "nosniff", "accept-ranges": "bytes", "cache-control": "private, no-store", ...(r ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) } });
}
async function dropMedia(up) {
  const { blobs } = await media().list({ prefix: up + "/" });
  await Promise.all(blobs.map((b) => media().delete(b.key)));
}

/* ---------- UPI: match the UTR a customer types with the bank's own credit SMS ---------- */
const UPI_ID = /^upi_[0-9a-f]{16}$/;
// Numbers nobody's bank gives out: one digit repeated, counting up or down, a short block over and over.
function madeUp(u) {
  const step = [...u].slice(1).map((c, i) => (c - u[i] + 10) % 10);
  return new Set(u).size <= 3 || /(\d)\1{5}/.test(u) || /^(\d{1,4})\1+$/.test(u) || step.every((x) => x < 2) || step.every((x) => x === 0 || x === 9) || step.filter((x) => x === 1).length > 8 || step.filter((x) => x === 9).length > 8;
}
// Reads money received from a bank message. OTPs, debits and everything else are ignored and never stored.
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
// On once the owner has switched it on and the bank's messages have shown that they carry a UTR.
const autoCheck = async (s) => !!(s.bankKey && s.bankOn && (await get("bank-ok")));
const covers = (m, o) => !!m && m.amount >= o.amount && Date.now() - m.at < 3 * DAY;
// Opens the season for a payment that is really in the bank. The UTR's create-once slot stops it being used twice.
async function approve(o, utr, s, url) {
  if (!(await db().set("utr/" + utr, o.id, { onlyIfNew: true })).modified && (await db().get("utr/" + utr)) !== o.id) return false;
  const c = { ...o, state: "ok", utr, paidAt: Date.now() };
  await grant(c, "UPI " + utr);
  await db().setJSON("order/" + o.id, c);
  await Promise.all(["chk/" + utr, o.utr && "chk/" + o.utr, claimKey(o)].filter(Boolean).map((k) => db().delete(k)));
  if (!(await db().set("auto/" + o.id, "1", { onlyIfNew: true })).modified) return true;   // the messages go out once
  await sold(c);
  const post = async (to, m) => { try { await sendMail(s, to, m.subject, m.text, m.html); } catch (e) { console.error("auto mail", e.message); } };
  await post(o.email, await accessMail(c, s, url));
  const t = [`Rs ${o.amount} mee bank ki vachindi (${o.title}).`, `UTR: ${utr}`, `${o.email} ki videos tane open ayyayi. Meeru emi cheyakkarledu.`];
  await post(s.gmail, { subject: `Rs ${o.amount} vachindi - ${o.title}`, text: t.join("\n\n"), html: letter(t, "Admin open cheyandi", url.origin + "/admin") });
  return true;
}
async function bankSms(key, req, url) {
  const s = await settings();
  if (!s.bankKey || !same(key, s.bankKey)) throw new Fail(404, "none", "Not found");
  const raw = (await req.text()).slice(0, 8000);
  let t = raw; try { const j = JSON.parse(raw); t = typeof j === "string" ? j : String(j.text ?? j.message ?? j.body ?? j.msg ?? Object.values(j).filter((x) => typeof x === "string").join(" ")); } catch {}
  const m = readSms(t), at = Date.now();
  if (m.why === "other") return json({ ok: true });
  await db().setJSON("bank-last", { at, amount: m.amount || 0, why: m.why || "" });
  if (!m.utr) return json({ ok: true });
  await db().setJSON("bank/" + m.utr, { amount: m.amount, at }, { onlyIfNew: true });
  if (!(await get("bank-ok"))) await db().setJSON("bank-ok", { at });
  const id = (await db().get("chk/" + m.utr)) || (await db().get("utr/" + m.utr)), o = UPI_ID.test(id || "") && (await get("order/" + id));
  if (s.bankOn && o && (o.state === "chk" || o.state === "wait") && o.utr === m.utr && covers({ ...m, at }, o)) await approve(o, m.utr, s, url);
  return json({ ok: true });
}

/* ---------- routes ---------- */
const HEX = /^[0-9a-f]{16}$/;
const askKey = (email, id) => `ask/${eh(email)}/${id}`;
const askOut = (o) => ({ id: o.id, name: o.name, season: o.season, video: o.video, t: o.t, last: o.last });
// What everyone sees: up to the owner's latest answer, so nothing shows before the owner has read it.
const askPub = (o) => ({ ...askOut(o), msgs: o.msgs.slice(0, o.msgs.findLastIndex((m) => m.by === "o") + 1).map(({ by, text }) => ({ by, text })) });
async function publicPost(path, req, ip) {
  const b = await req.json().catch(() => ({}));
  switch (path) {
    case "order": {
      const s = await settings(), m = await me(req), email = m ? m.email : goodEmail(b.email);
      const v0 = HEX.test(b.season) && (await get("season/" + b.season)), v = v0 && (await withLeft(v0));
      if (!v || !v.live || !(await videos()).some((x) => x.season === v.id && ready(x))) throw new Fail(404, "gone", "ఈ season ఇప్పుడు అమ్మకంలో లేదు.");
      const by = payBy(s);
      if (!by) throw new Fail(503, "soon", "కొనుగోలు త్వరలో మొదలవుతుంది.");
      await limit("order", ip, 40, 3600e3);
      if (by === "rzp") await recover(email, s);
      if ((await owned(email, s)).includes(v.id)) throw new Fail(409, "owned", "ఈ email తో ఈ season ఇప్పటికే కొన్నారు. Login అయి చూడండి.");
      if (full(v)) throw new Fail(409, "full", "Seats అయిపోయాయి.");
      const cp = b.coupon ? await coupon(b.coupon, v) : null, due = cp ? cp.price : priceOf(v);
      if (by === "upi") {
        if ((await claims(email)).some((c) => c.season === v.id)) throw new Fail(409, "upiwait", WAIT);
        const o = { id: "upi_" + rid(), email, season: v.id, title: v.title, amount: due, coupon: cp?.code || "", test: false, months: v.months || 0, state: "new", at: Date.now() };
        await db().setJSON("order/" + o.id, o);
        return json({ upi: { id: s.upiId, name: s.upiName || s.name || "LOKI EXPLAINS" }, order: o.id, season: v.id, amount: due, title: v.title, email });
      }
      const r = await rzp(s, "/orders", { amount: due * 100, currency: "INR", receipt: v.id, notes: { item: v.title.slice(0, 200) } });
      const o = { id: r.id, email, season: v.id, title: v.title, amount: due, coupon: cp?.code || "", test: isTest(s), months: v.months || 0, at: Date.now() };
      await db().setJSON("order/" + o.id, o);
      await db().set(`pend/${eh(email)}/${o.id}`, "1");
      return json({ key: s.rzpId, order: o.id, amount: due * 100, title: v.title, email });
    }
    case "coupon": {
      await limit("coupon", ip, 30, 3600e3);
      const v0 = HEX.test(b.season) && (await get("season/" + b.season)), v = v0 && (await withLeft(v0));
      if (!v || !v.live) throw new Fail(404, "gone", "ఈ season ఇప్పుడు అమ్మకంలో లేదు.");
      return json(await coupon(b.code, v));
    }
    case "upi-paid": {   // the customer says they paid; nothing opens until the bank's SMS or the owner confirms it
      const id = String(b.order || ""), utr = String(b.utr || "").replace(/[\s-]/g, ""), o = /^upi_[0-9a-f]{16}$/.test(id) && (await get("order/" + id));
      if (!o) throw new Fail(404, "bad", "Order దొరకలేదు.");
      if (o.state === "ok") return json({ state: "ok" });
      if (o.state === "wait") return json({ state: "wait" });
      if (!/^\d{12}$/.test(utr)) throw new Fail(400, "utr", "UTR number 12 అంకెలు ఉండాలి.");
      await limit("upi-paid", ip, 20, 3600e3);
      if (madeUp(utr)) throw new Fail(400, "fake", "ఈ UTR number తప్పు. మీ UPI app లో ఆ payment తెరిచి, అక్కడ ఉన్న 12 అంకెల number చూసి రాయండి.");
      const st = await settings(), bank = await get("bank/" + utr);
      if (st.bankKey && st.bankOn && covers(bank, o)) {
        if (await approve(o, utr, st, new URL(req.url))) return json({ state: "ok" });
        throw new Fail(409, "dup", "ఈ UTR number ఇప్పటికే వాడారు. మీ payment లో ఉన్న number చూడండి.");
      }
      if (await autoCheck(st)) {   // not in the bank: say so, tell nobody, and keep it in case the SMS is only late
        if (await db().get("utr/" + utr)) throw new Fail(409, "dup", "ఈ UTR number ఇప్పటికే వాడారు. మీ payment లో ఉన్న number చూడండి.");
        if (o.utr && o.utr !== utr && (await db().get("chk/" + o.utr)) === id) await db().delete("chk/" + o.utr);
        await db().setJSON("order/" + id, { ...o, state: "chk", utr, paidAt: Date.now() });
        await db().set("chk/" + utr, id);
        const late = await get("bank/" + utr);   // the SMS may have landed while this was being saved
        if (covers(late, o) && (await approve({ ...o, utr }, utr, st, new URL(req.url)))) return json({ state: "ok" });
        return json({ state: "chk" });
      }
      if (!(await db().set("utr/" + utr, id, { onlyIfNew: true })).modified) throw new Fail(409, "dup", "ఈ UTR number ఇప్పటికే వాడారు. మీ payment లో ఉన్న number చూడండి.");
      const c = { ...o, state: "wait", utr, paidAt: Date.now() };
      await db().setJSON("order/" + id, c);
      await db().setJSON(claimKey(o), c);
      await tell(`₹${o.amount} payment check cheyandi`, `${o.email} kattanu ani chepparu. UTR ${utr}. Dabbu vachindo chusi admin lo confirm cheyandi.`, "claim-" + id);
      try {
        const s = await settings(), url = new URL(req.url).origin + "/admin";
        await limit("upi-mail", "owner", 60, DAY);
        const t = [`${o.email} Rs ${o.amount} pampanu ani chepparu (${o.title}).`, `UTR: ${utr}`, "Mee bank leda UPI app lo ee dabbu nijanga vachindo chusi, admin lo 'Access ivvandi' nokkandi."];
        await sendMail(s, s.gmail, `Rs ${o.amount} payment check cheyandi`, t.join("\n\n") + "\n\n" + url, letter(t, "Admin open cheyandi", url));
      } catch (e) { console.error("owner mail", e.message); }
      return json({ state: "wait" });
    }
    case "doubt": {   // a buyer's question, or one more message in it; the owner answers in admin
      const m = await me(req); if (!m) throw new Fail(401, "login", "ముందు login అవ్వండి.");
      const st = await settings(), text = String(b.text || "").trim().slice(0, 1000);
      if (text.length < 2) throw new Fail(400, "doubt", "మీ doubt రాయండి.");
      const old = HEX.test(b.id) && (await get(askKey(m.email, b.id)));
      if (b.id && !old) throw new Fail(404, "none", "ఈ doubt దొరకలేదు.");
      if (!(await owned(m.email, st)).includes(old ? old.season : b.season)) throw new Fail(403, "nobuy", "ఈ season కొన్నవాళ్లే doubts అడగగలరు.");
      const name = old ? old.name : String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (!name) throw new Fail(400, "doubt", "మీ పేరు రాయండి.");
      if (old && old.msgs.length >= 60) throw new Fail(409, "long", "కొత్త doubt గా అడగండి.");
      await limit("doubt", m.email, 20, DAY);
      const v = !old && HEX.test(b.video) ? await get("video/" + b.video) : null, now = Date.now();
      const o = old || { id: rid(), email: m.email, name, season: b.season, video: v && v.season === b.season ? v.id : "", t: v ? Math.max(0, Math.min(86400, Math.floor(Number(b.t) || 0))) : 0, msgs: [], at: now, pub: false, unread: false };
      o.msgs.push({ by: "c", text, at: now }); o.open = true; o.last = now;
      await db().setJSON(askKey(m.email, o.id), o);
      try {
        await limit("doubt-mail", "owner", 30, DAY);
        await tell(`${o.name} doubt adigaru`, text.slice(0, 160), "doubt-" + o.id);
        const l = [`${o.name} oka doubt adigaru.`, text, "Admin lo Doubts open chesi answer ivvandi."];
        if (st.gmail) await sendMail(st, st.gmail, `Kotha doubt: ${o.name}`.replace(/[\r\n]/g, " "), l.join("\n\n") + "\n\n" + new URL(req.url).origin + "/admin", letter(l, "Admin open cheyandi", new URL(req.url).origin + "/admin"));
      } catch (e) { console.error("doubt mail", e.message); }
      return json({ ok: true, id: o.id });
    }
    case "doubts": {   // this person's own folder; opening it marks the answers as read
      const m = await me(req); if (!m) throw new Fail(401, "login", "ముందు login అవ్వండి.");
      const all = (await list(`ask/${eh(m.email)}/`)).sort((x, y) => y.last - x.last);
      if (b.read === true) for (const o of all) if (o.unread) await db().setJSON(askKey(m.email, o.id), { ...o, unread: false });
      return json({ doubts: all.map((o) => ({ ...askOut(o), open: o.open, unread: o.unread, msgs: o.msgs })) });
    }
    case "review": {   // only someone who paid for the season; shows after the owner has read it
      const m = await me(req); if (!m) throw new Fail(401, "login", "ముందు login అవ్వండి.");
      const st = await settings(), rec = HEX.test(b.season) && (await bought(m.email, st)).find((r) => r.season === b.season);
      if (!rec || String(rec.order).startsWith("manual_")) throw new Fail(403, "nobuy", "ఈ season కొన్నవాళ్లే అభిప్రాయం రాయగలరు.");
      const stars = Number(b.stars), text = String(b.text || "").trim().slice(0, 400), name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5 || text.length < 5 || !name) throw new Fail(400, "review", "Stars, పేరు, అభిప్రాయం మూడూ రాయండి.");
      await limit("review", m.email, 10, DAY);
      const id = `${b.season}-${eh(m.email)}`;
      await db().setJSON("rev/" + id, { id, season: b.season, email: m.email, stars, text, name, at: Date.now(), ok: false });
      return json({ ok: true });
    }
    case "upi-status": {
      const id = String(b.order || ""), o = /^upi_[0-9a-f]{16}$/.test(id) && (await get("order/" + id));
      return json({ state: o ? o.state : "gone" });
    }
    case "upi-open": {   // the browser that sent the payment opens once by itself after approval, if that email has nothing else to protect
      const id = String(b.order || ""), o = /^upi_[0-9a-f]{16}$/.test(id) && (await get("order/" + id)), s = await settings();
      if (!o || o.state !== "ok" || Date.now() - o.paidAt > 7 * DAY) throw new Fail(400, "link", "OTP తో login అవ్వండి.");
      const { blobs } = await db().list({ prefix: `own/${eh(o.email)}/` }), own = await Promise.all(blobs.map((x) => get(x.key)));
      if (own.length !== 1 || own[0].order !== o.id || (await devices(o.email)).length || !(await db().set("uopen/" + o.id, "1", { onlyIfNew: true })).modified) throw new Fail(400, "link", "OTP తో login అవ్వండి.");
      return await loginOr(o.email, req);
    }
    case "open": {   // the button in the approval email: logs in once without an OTP
      const t = await unsign(b.token, "l"), m = await me(req);
      if (t && m && m.email === t.e) return json({ ok: true });
      if (!t || !(await db().set("link/" + t.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "link", "ఈ link ఒకసారే పనిచేస్తుంది. OTP తో login అవ్వండి.");
      return await loginOr(t.e, req);
    }
    case "verify": {
      const s = await settings(), id = String(b.order || ""), pay = String(b.payment || "");
      if (!/^order_\w{6,40}$/.test(id) || !/^pay_\w{6,40}$/.test(pay)) throw new Fail(400, "bad", "Payment వివరాలు సరిగ్గా లేవు.");
      const good = crypto.createHmac("sha256", s.rzpSecret || rid()).update(id + "|" + pay).digest("hex");
      if (!same(good, b.signature)) throw new Fail(400, "bad", "Payment ని నిర్ధారించలేకపోయాం.");
      const o = await get("order/" + id);
      if (!o) throw new Fail(404, "bad", "Order దొరకలేదు.");
      if (!(await get("sale/" + id)) && !(await settle(s, o, await rzp(s, "/payments/" + pay))))
        throw new Fail(202, "wait", "Payment ఇంకా నిర్ధారణ అవుతోంది. కొన్ని నిమిషాల్లో ఇదే email తో login అవ్వండి.");
      const m = await me(req);
      if (m && m.email === o.email) return json({ next: "watch", email: o.email });
      let mailError = null;
      try { await sendOtp(o.email, ip, new URL(req.url).origin); } catch (e) { mailError = e.message; }
      return json({ next: "otp", email: o.email, mailError });
    }
    case "otp": {
      const email = goodEmail(b.email), s = await settings();
      await limit("otp-ask", ip, 30, 3600e3);
      await recover(email, s);
      if (!(await owned(email, s)).length && (await claims(email)).length) throw new Fail(409, "upiwait", WAIT);
      const had = (await owned(email, s)).length ? [] : await bought(email, s);
      if (had.length) throw new Fail(403, "expired", "మీ validity అయిపోయింది. మళ్లీ చూడాలంటే ఇదే email తో మళ్లీ కొనండి.");
      if (!(await owned(email, s)).length)
        throw new Fail(404, "none", "ఈ email తో ఇంకా కొనలేదు. Payment చేసినప్పుడు ఇచ్చిన email రాయండి.");
      await sendOtp(email, ip, new URL(req.url).origin);
      return json({ ok: true });
    }
    case "otp-check": {
      const email = goodEmail(b.email), k = "otp/" + eh(email), o = await get(k);
      if (!o || o.x < Date.now()) throw new Fail(400, "old", "OTP గడువు అయిపోయింది. కొత్తది పంపమనండి.");
      if (!(await takeSlot(`try/${o.n}`, 5))) throw new Fail(429, "old", "5 సార్లు తప్పు OTP. కొత్తది పంపమనండి.");
      if (!same(o.h, await mac("otp" + o.n + String(b.code || "").trim()))) throw new Fail(400, "otp", "OTP తప్పు. Email లో ఉన్న 6 అంకెలు రాయండి.");
      if (!(await db().set("used/" + o.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "ఈ OTP వాడేశారు. కొత్తది పంపమనండి.");
      await db().delete(k);
      return await loginOr(email, req);
    }
    case "device": {
      const t = await unsign(b.ticket, "t"), slot = Number(b.slot);
      if (!t || ![0, 1].includes(slot) || !(await db().set("ticket/" + t.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "సమయం అయిపోయింది. OTP మళ్లీ తీసుకోండి.");
      await db().delete(devKey(t.e, slot));
      return await loginOr(t.e, req);
    }
    case "logout": { const m = await me(req); if (m) await db().delete(devKey(m.email, m.slot)); return json({ ok: true }, 200, m ? await seat({ d: m.device }) : { "set-cookie": cookie("s", "", 0) }); }
    case "admin/setup": {
      await limit("setup", ip, 10, 3600e3);
      if (!same(sha(String(b.code || "")), SETUP_HASH)) throw new Fail(403, "code", "Setup link tappu.");
      const a = await hashPw(goodPw(b.password));
      if (!(await db().setJSON("admin", a, { onlyIfNew: true })).modified) throw new Fail(409, "done", "Admin password already pettaru. Login avvandi.");
      return json({ ok: true }, 200, await adminSession(a.v));
    }
    case "admin/login": {
      await limit("admin", ip, 10, 900e3);
      const a = await get("admin");
      if (!a) throw new Fail(409, "setup", "Mundu setup link open chesi password pettandi.");
      if (!(await checkPw(a, String(b.password || "").slice(0, 200)))) throw new Fail(401, "wrong", "Password tappu.");
      return json({ ok: true }, 200, await adminSession(a.v));
    }
    // Forgot the admin password: a code goes to the owner's own Gmail from Settings, never to an address typed here.
    case "admin/forgot": {
      await limit("forgot", ip, 10, 3600e3);
      const s = await settings();
      if (!(await get("admin"))) throw new Fail(409, "setup", "Mundu setup link open chesi password pettandi.");
      if (!s.gmail || !s.gmailPass) throw new Fail(503, "mail", "Gmail inka set avvaledu, anduke code raadu. Mee backup code vadandi.");
      await limit("forgot-all", "admin", 6, 3600e3);
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0"), n = rid();
      await db().setJSON("aotp", { h: await mac("aotp" + n + code), n, x: Date.now() + 10 * 60e3 });
      await sendMail(s, s.gmail, `${code} - Admin password code`,
        `Admin password marchadaniki code: ${code}\n\nIdi 10 nimishalu pani chestundi. Evariki cheppakandi.\nMeeru adagakapothe ee email ni vadileyandi, mee password maaradu.`,
        `<div style="font-family:sans-serif;max-width:420px;color:#002119"><p>Admin password marchadaniki code:</p><p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p><p>Idi 10 nimishalu pani chestundi. Evariki cheppakandi.</p><p style="color:#667">Meeru adagakapothe ee email ni vadileyandi, mee password maaradu.</p></div>`);
      return json({ ok: true });
    }
    case "admin/reset": {
      await limit("areset", ip, 10, 900e3);
      const pw = goodAdminPw(b.password), raw = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
      if (!(await get("admin"))) throw new Fail(409, "setup", "Mundu setup link open chesi password pettandi.");
      let backup = false;
      if (/^\d{6}$/.test(raw)) {
        const o = await get("aotp");
        if (!o || o.x < Date.now()) throw new Fail(400, "old", "Code time ayipoyindi. Kotha code teesukondi.");
        if (!(await takeSlot(`try/${o.n}`, 5))) throw new Fail(429, "old", "5 sarlu tappu code. Kotha code teesukondi.");
        if (!same(o.h, await mac("aotp" + o.n + raw))) throw new Fail(400, "otp", "Code tappu. Email lo unna 6 ankelu rayandi.");
        if (!(await db().set("used/" + o.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "Ee code vadesaru. Kotha code teesukondi.");
      } else {
        const k = await get("abackup");
        if (!k || !same(k.h, sha(raw))) throw new Fail(400, "otp", "Code tappu. Malli chusi rayandi.");
        if (!(await db().set("used/" + k.n, "1", { onlyIfNew: true })).modified) throw new Fail(400, "old", "Ee backup code vadesaru.");
        await db().delete("abackup"); backup = true;
      }
      const a = await hashPw(pw);   // a new "v" logs out every other admin device
      await db().setJSON("admin", a); await db().delete("aotp");
      return json({ ok: true, backup }, 200, await adminSession(a.v));
    }
    case "admin/logout": return json({ ok: true }, 200, { "set-cookie": cookie("a", "", 0) });
  }
  throw new Fail(404, "none", "Not found");
}

// The email whose button logs the buyer in once and opens what they bought.
async function accessMail(o, s, url) {
  const link = `${url.origin}/#open=${await sign({ k: "l", e: o.email, s: o.season, n: rid(), x: Date.now() + 7 * DAY })}`;
  const rec = await get(`own/${eh(o.email)}/${o.season}`), last = rec?.until ? ` ${day(rec.until)} వరకు చూడవచ్చు.` : "";
  const t = [`${o.amount ? `మీ ₹${o.amount} payment confirm అయింది. ` : ""}${o.title} videos open అయ్యాయి.${last}`, "కింద button నొక్కితే నేరుగా login అయి videos చూడవచ్చు."], end = "ఈ button ఒకసారే, 7 రోజుల లోపు పనిచేస్తుంది. దీన్ని ఎవరికీ పంపకండి. తర్వాత ఇదే email, OTP తో login అవ్వండి.";
  return { subject: `మీ videos open అయ్యాయి - ${s.name || "LOKI EXPLAINS"}`, text: [...t, link, end].join("\n\n"), html: letter(t, "Videos చూడండి", link, end) };
}
async function adminPost(path, req, url) {
  if (path === "admin/part") {
    const up = url.searchParams.get("up"), n = +url.searchParams.get("n");
    if (!HEX.test(up) || !Number.isInteger(n) || n < 0 || n > 2000) throw new Fail(400, "bad", "Bad part");
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > PART) throw new Fail(400, "bad", "Bad part size");
    await media().set(`${up}/${n}`, buf);
    return json({ ok: true });
  }
  if (path === "admin/thumb") {
    const buf = await req.arrayBuffer(), h = new Uint8Array(buf.slice(0, 3));
    if (buf.byteLength > 2e6 || h[0] !== 0xff || h[1] !== 0xd8) throw new Fail(400, "bad", "Photo JPEG avvali.");
    const id = rid();
    await media().set("thumb-" + id, buf);
    return json({ thumb: id });
  }
  const b = await req.json().catch(() => ({}));
  if (path === "admin/video") {
    const old = b.id ? HEX.test(b.id) && (await get("video/" + b.id)) : null;
    if (b.id && !old) throw new Fail(404, "gone", "Video ledu.");
    const season = b.season || old?.season;
    if (old && season !== old.season && (old.yt || old.ig) && season !== EX) throw new Fail(400, "bad", "YouTube, Instagram links ni season lo pettalemu. Video file upload cheyandi.");
    if (season !== EX && !(HEX.test(season) && (await get("season/" + season)))) throw new Fail(404, "gone", "Season ledu.");
    const title = String(b.title || "").trim().slice(0, 150);
    if (!title) throw new Fail(400, "bad", "Title rayandi.");
    let file = old?.file || null, duration = old?.duration || 0;
    if (b.file) {
      const { up, size, mime } = b.file;
      if (!HEX.test(up) || !Number.isInteger(size) || size < 1 || !/^video\/[\w.+-]+$/.test(mime)) throw new Fail(400, "bad", "Video file sarigga ledu.");
      const { blobs } = await media().list({ prefix: up + "/" });
      if (blobs.length !== Math.ceil(size / PART)) throw new Fail(400, "bad", "Upload purthi kaledu. Malli try cheyandi.");
      if (file && file.up !== up) await dropMedia(file.up);
      file = { up, size, mime }; duration = Math.max(0, Math.round(+b.file.duration || 0));
    }
    if (b.thumb && !HEX.test(b.thumb)) throw new Fail(400, "bad", "Photo sarigga ledu.");
    const v = { id: old?.id || rid(), season, title, desc: String(b.desc || "").trim().slice(0, 3000), live: !!b.live, free: !!b.free, file, yt: old?.yt || "", ig: old?.ig || "", duration, thumb: b.thumb || old?.thumb || "", pos: old ? old.pos : nextPos(await videos()) };
    await db().setJSON("video/" + v.id, v);
    // Uploading a video puts its season on the site by itself, unless the owner chose to hide that season.
    if (b.file && v.live && season !== EX) { const g = await get("season/" + season); if (g && !g.live && !g.hidden) await db().setJSON("season/" + season, { ...g, live: true }); }
    return json({ id: v.id });
  }
  if (path === "admin/res") {
    if (b.del) {
      const v = HEX.test(b.id) && (await get("res/" + b.id)); if (!v) throw new Fail(404, "gone", "Idi ippatike ledu.");
      await db().delete("res/" + v.id); if (v.file) await dropMedia(v.file.up);
      return json({ ok: true });
    }
    const old = b.id ? HEX.test(b.id) && (await get("res/" + b.id)) : null, season = old?.season || b.season;
    if (b.id && !old) throw new Fail(404, "gone", "Idi ippatike ledu.");
    if (!(HEX.test(season) && (await get("season/" + season)))) throw new Fail(404, "gone", "Season ledu.");
    const title = String(b.title || "").trim().slice(0, 150), v = { id: old?.id || rid(), season, title, desc: String(b.desc || "").trim().slice(0, 500), url: "", file: old?.file || null, pos: old ? old.pos : nextPos(await resOf()) };
    if (b.file && !old) {
      const { up, size } = b.file, name = String(b.file.name || "").replace(/[\x00-\x1f\x7f/\\:*?"<>|\u202a-\u202e]/g, "_").slice(-150);
      if (!HEX.test(up) || !Number.isInteger(size) || size < 1 || !name) throw new Fail(400, "bad", "File sarigga ledu.");
      if ((await media().list({ prefix: up + "/" })).blobs.length !== Math.ceil(size / PART)) throw new Fail(400, "bad", "Upload purthi kaledu. Malli try cheyandi.");
      if ((await room()) + size > ROOM) { await dropMedia(up); throw new Fail(400, "room", "Website lo jaaga nindipoyindi. Paatha videos leda files delete chesi malli try cheyandi, leda Google Drive link pettandi."); }
      v.file = { up, size, name };
    } else if (!v.file) {
      let u; try { const t = String(b.url || "").trim(); u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[\w.-]+:\d/.test(t) ? t : "https://" + t); } catch {}
      if (!u || !/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.href.length > 2000) throw new Fail(400, "bad", "Link sarigga ledu. Udaharana: https://example.com");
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
      const o = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + yt), { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      const id = rid();
      await db().setJSON("video/" + id, { id, season: EX, title: String(o.title || "LOKI EXPLAINS").slice(0, 150), desc: "", live: true, free: true, file: null, yt, duration: 0, thumb: "", pos: start + i });
    }));
    const newReels = reels.filter((c) => !have.some((v) => v.ig === c));
    await Promise.all(newReels.map((ig, i) => { const id = rid(); return db().setJSON("video/" + id, { id, season: EX, title: "Instagram Reel", desc: "", live: true, free: true, file: null, yt: "", ig, duration: 0, thumb: "", pos: start + fresh.length + i }); }));
    return json({ added: fresh.length + newReels.length, skipped: ids.length + reels.length - fresh.length - newReels.length });
  }
  if (path === "admin/season") {
    const old = b.id ? HEX.test(b.id) && (await get("season/" + b.id)) : null;
    if (b.id && !old) throw new Fail(404, "gone", "Season ledu.");
    const title = String(b.title || "").trim().slice(0, 100), price = Number(b.price), mrp = Number(b.mrp || b.price);
    if (!title) throw new Fail(400, "bad", "Season peru rayandi.");
    if (!Number.isInteger(price) || price < 1 || price > 100000) throw new Fail(400, "bad", "Offer price ₹1 nunchi undali (paise lekunda).");
    if (!Number.isInteger(mrp) || mrp < price || mrp > 100000) throw new Fail(400, "bad", "Original price, offer price kante takkuva undakudadu.");
    if (b.ends && !/^\d{4}-\d\d-\d\d$/.test(b.ends)) throw new Fail(400, "bad", "Offer date sarigga ledu.");
    if (b.cover && !HEX.test(b.cover)) throw new Fail(400, "bad", "Photo sarigga ledu.");
    const months = b.months === undefined ? old?.months || 0 : Number(b.months || 0);
    if (!Number.isInteger(months) || months < 0 || months > 60) throw new Fail(400, "bad", "Validity 0 nunchi 60 nelalu varaku undali.");
    // Seats are counted from the moment a new number is saved; saving other things leaves the count alone.
    const keep = b.seats === undefined || (old?.seats && b.seats === b.seatsWas), seats = keep ? old?.seats || 0 : Number(b.seats || 0);
    if (!Number.isInteger(seats) || seats < 0 || seats > 100000) throw new Fail(400, "bad", "Seats 1 nunchi undali. Limit vaddante khaaliga vadileyandi.");
    const v = { seats, seatStop: b.seatStop === undefined ? !!old?.seatStop : !!b.seatStop, months, id: old?.id || rid(), ends: b.ends || "", cover: b.cover === "" ? "" : b.cover || old?.cover || "", title, price, mrp, desc: String(b.desc || "").trim().slice(0, 3000), live: !!b.live, hidden: !b.live, pos: old ? old.pos : nextPos(await seasons()) };
    if (!keep) for (const x of (await db().list({ prefix: `seat/${v.id}/` })).blobs) await db().delete(x.key);
    await db().setJSON("season/" + v.id, v);
    return json({ id: v.id });
  }
  if (path === "admin/season-delete") {
    const v = HEX.test(b.id) && (await get("season/" + b.id));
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
    await Promise.all(all.map((v) => { const pos = spots[ids.indexOf(v.id)]; return pos === v.pos ? 0 : db().setJSON(`${kind}/${v.id}`, { ...v, pos }); }));
    return json({ ok: true });
  }
  if (path === "admin/video-clear") {   // takes the video away but keeps the lesson's name and place
    const v = HEX.test(b.id) && (await get("video/" + b.id));
    if (!v || !v.file) throw new Fail(404, "gone", "Video ledu.");
    await db().setJSON("video/" + v.id, { ...v, file: null, duration: 0, thumb: "" });
    await dropMedia(v.file.up);
    return json({ ok: true });
  }
  if (path === "admin/delete") {
    const v = HEX.test(b.id) && (await get("video/" + b.id));
    if (!v) throw new Fail(404, "gone", "Video ledu.");
    await db().delete("video/" + v.id);
    if (v.file) await dropMedia(v.file.up);
    return json({ ok: true });
  }
  if (path === "admin/settings") {
    const s = await settings(), was = s.gmail;
    const set = (k, re, msg) => { if (b[k]) { const x = String(b[k]).replace(/\s/g, ""); if (!re.test(x)) throw new Fail(400, "bad", msg); s[k] = x; } };
    set("rzpId", /^rzp_(test|live)_\w+$/, "Razorpay Key ID 'rzp_live_' leda 'rzp_test_' tho modalavvali.");
    set("rzpSecret", /^\w{10,}$/, "Razorpay Key Secret sarigga ledu.");
    set("gmail", /^[^\s@]+@[^\s@]+\.\w+$/, "Gmail address sarigga ledu.");
    set("gmailPass", /^[a-z]{16}$/i, "Gmail App Password 16 aksharalu untundi.");
    if (b.upiId !== undefined) {
      const x = String(b.upiId).replace(/\s/g, "");
      if (x && !/^[\w.-]{2,200}@[a-z][a-z0-9]{1,60}$/i.test(x)) throw new Fail(400, "bad", "UPI ID sarigga ledu. Udaharana: name@okaxis");
      s.upiId = x;
    }
    if (b.upiName !== undefined) s.upiName = String(b.upiName).trim().replace(/[<>"&]/g, "").slice(0, 60);
    if (b.support !== undefined) s.support = b.support ? goodEmail(b.support) : "";
    for (const k of ["refund", "about", "address"]) if (b[k] !== undefined) s[k] = String(b[k]).trim().slice(0, 3000);
    await db().setJSON("settings", s);
    let mail = "";
    if (s.gmail && s.gmailPass && (b.gmailPass || s.gmail !== was || s.mailBad)) try { await sendMail(s, s.gmail, "LOKI EXPLAINS test email", "OTP email pani chestundi."); mail = "ok"; } catch (e) { mail = e.message; }
    return json({ ok: true, mail });
  }
  if (path === "admin/site") {
    const s = await settings(), name = String(b.name || "").trim().slice(0, 60);
    if (!name) throw new Fail(400, "bad", "Website peru rayandi.");
    if (b.logo && !HEX.test(b.logo)) throw new Fail(400, "bad", "Logo sarigga ledu.");
    const links = (Array.isArray(b.links) ? b.links : []).slice(0, 12).map((l) => ({ label: String(l.label || "").trim().slice(0, 60), url: String(l.url || "").trim().slice(0, 500) })).filter((l) => l.label || l.url);
    for (const l of links) if (!l.label || !/^https:\/\/[^\s"'<>]+$/.test(l.url)) throw new Fail(400, "bad", `Link ki peru, https:// tho address rendu undali: ${l.label || l.url}`);
    const h = b.hero ? HEX.test(b.hero) && (await get("video/" + b.hero)) : null;
    if (b.hero && !(h && h.file && h.season === EX)) throw new Fail(400, "bad", "Paina pettadaniki upload chesina example video enchukondi.");
    await db().setJSON("settings", { ...s, name, logo: b.logo || s.logo || "", links, hero: h ? h.id : "" });
    return json({ ok: true });
  }
  if (path === "admin/design") {
    const s = await settings(), t = (x, n) => String(x || "").trim().slice(0, n), url = (x, what) => { x = t(x, 500); if (x && !/^(https:\/\/[^\s"'<>]+|#[a-z0-9-]+)$/.test(x)) throw new Fail(400, "bad", `${what}: link https:// tho modalavvali.`); return x; };
    if (b.colors) { for (const k of ["main", "btn", "bg"]) if (!HEXC.test(b.colors[k])) throw new Fail(400, "bad", "Rangu sarigga ledu."); s.colors = { main: b.colors.main, btn: b.colors.btn, bg: b.colors.bg }; }
    if (b.banner?.photo && !HEX.test(b.banner.photo)) throw new Fail(400, "bad", "Photo sarigga ledu.");
    if (b.banner) s.banner = { photo: b.banner.photo ?? s.banner?.photo ?? "", on: !!b.banner.on, te: t(b.banner.te, 200), en: t(b.banner.en, 200), url: url(b.banner.url, "Offer line") };
    if (b.wa !== undefined) { const n = String(b.wa).replace(/\D/g, ""); if (n && (n.length < 10 || n.length > 15)) throw new Fail(400, "bad", "WhatsApp number 91 tho kalipi rayandi."); s.wa = n.length === 10 ? "91" + n : n; }
    if (b.parts) {
      if (!Array.isArray(b.parts) || b.parts.length > 30 || !PARTS.every((p) => b.parts.some((x) => x.id === p))) throw new Fail(400, "bad", "Sections sarigga levu.");
      s.parts = b.parts.map((p) => {
        if (PARTS.includes(p.id)) return { id: p.id, on: p.id === "seasons" || !!p.on };
        const yt = p.yt ? /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/|^)([\w-]{11})(?![\w-])/.exec(String(p.yt)) : null;
        if (p.yt && !yt) throw new Fail(400, "bad", "Section lo YouTube link sarigga ledu.");
        const o = { id: HEX.test(p.id) ? p.id : rid(), on: !!p.on, h: t(p.h, 150), hEn: t(p.hEn, 150), p: t(p.p, 3000), pEn: t(p.pEn, 3000), btn: t(p.btn, 80), btnEn: t(p.btnEn, 80), url: url(p.url, "Section button"), yt: yt ? yt[1] : "", photo: HEX.test(p.photo) ? p.photo : "" };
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
    if (b.season && !(HEX.test(b.season) && (await get("season/" + b.season)))) throw new Fail(404, "gone", "Season ledu.");
    if (b.ends && !/^\d{4}-\d\d-\d\d$/.test(b.ends)) throw new Fail(400, "bad", "Date sarigga ledu.");
    const old = await get("coupon/" + code);
    await db().setJSON("coupon/" + code, { code, pct, max, season: b.season || "", ends: b.ends || "", on: b.on !== false, pos: old?.pos ?? Date.now() });
    return json({ ok: true });
  }
  if (path === "admin/coupon-delete") { if (/^[A-Z0-9]{3,20}$/.test(b.code)) await db().delete("coupon/" + b.code); return json({ ok: true }); }
  if (path === "admin/words") {
    const words = {};
    for (const l of ["te", "en"]) { words[l] = {}; for (const [k, v] of Object.entries(b[l] || {}).slice(0, 300)) if (/^\w{1,30}$/.test(k) && typeof v === "string" && v.trim()) words[l][k] = v.trim().replace(/[<>]/g, "").replace(/"/g, "\u201d").slice(0, 5000); }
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
    await limit("apw", "admin", 10, 900e3);
    if (!(await checkPw(await get("admin"), String(b.old || "").slice(0, 200)))) throw new Fail(400, "wrong", "Ippati password tappu.");
    if (path === "admin/password") {
      const a = await hashPw(goodAdminPw(b.password));
      await db().setJSON("admin", a);
      return json({ ok: true }, 200, await adminSession(a.v));
    }
    const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", c = Array.from({ length: 16 }, () => abc[crypto.randomInt(abc.length)]).join("");
    await db().setJSON("abackup", { h: sha(c), n: rid(), at: Date.now() });
    return json({ code: c.match(/.{4}/g).join("-") });
  }
  if (path === "admin/move") {   // customer lost or mistyped the email: their purchases go to the new one
    const from = goodEmail(b.from), to = goodEmail(b.to);
    if (from === to) throw new Fail(400, "bad", "Rendu emails okate unnayi.");
    const own = (await db().list({ prefix: `own/${eh(from)}/` })).blobs, pend = (await db().list({ prefix: `pend/${eh(from)}/` })).blobs;
    if (!own.length && !pend.length) throw new Fail(404, "none", "Paatha email tho emi konaledu. Sales list lo chudandi.");
    for (const x of own) {
      const rec = await get(x.key), k = `own/${eh(to)}/${rec.season}`, have = await get(k);
      if (!have || (have.test && !rec.test) || until(rec) > until(have)) await db().setJSON(k, rec);
      await db().delete(x.key);
    }
    for (const x of pend) {
      const id = x.key.split("/").pop(), o = await get("order/" + id);
      if (o) { await db().setJSON("order/" + id, { ...o, email: to }); await db().set(`pend/${eh(to)}/${id}`, "1"); }
      await db().delete(x.key);
    }
    for (const x of (await db().list({ prefix: "sale/" })).blobs) { const r = await get(x.key); if (r?.email === from) await db().setJSON(x.key, { ...r, email: to }); }
    for (const x of (await db().list({ prefix: `ask/${eh(from)}/` })).blobs) { const r = await get(x.key); await db().setJSON(askKey(to, r.id), { ...r, email: to }); await db().delete(x.key); }
    for (const r of await list("rev/")) if (r.email === from) { const id = `${r.season}-${eh(to)}`; if (!(await get("rev/" + id))) await db().setJSON("rev/" + id, { ...r, id, email: to }); await db().delete("rev/" + r.id); }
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
    const x = /^\w{6,60}$/.test(b.id) && (await get("sale/" + b.id)), s = await settings();
    const own = x && (await get(`own/${eh(x.email)}/${x.season}`));
    if (!own) throw new Fail(404, "gone", "Ee order ki access ledu. Page refresh cheyandi.");
    if (!alive(own)) throw new Fail(400, "bad", "Ee customer validity ayipoyindi. Malli ivvali ante Free access lo ivvandi.");
    const m = await accessMail(x, s, url);
    await sendMail(s, x.email, m.subject, m.text, m.html);
    return json({ email: x.email });
  }
  if (path === "admin/doubt") {
    const k = `ask/${String(b.key || "")}`, o = /^ask\/[0-9a-f]{40}\/[0-9a-f]{16}$/.test(k) && (await get(k));
    if (!o) throw new Fail(404, "gone", "Ee doubt ippudu ledu. Page refresh cheyandi.");
    if (b.del === true) { await db().delete(k); return json({ ok: true }); }
    if (typeof b.pub === "boolean" && b.text === undefined) { await db().setJSON(k, { ...o, pub: b.pub }); return json({ ok: true }); }
    const text = String(b.text || "").trim().slice(0, 3000);
    if (!text) throw new Fail(400, "text", "Answer rayandi.");
    if (b.last !== o.last) throw new Fail(409, "changed", "Customer ippude inko message pampincharu. Page refresh chesi chudandi.");
    const now = Date.now();
    await db().setJSON(k, { ...o, msgs: [...o.msgs, { by: "o", text, at: now }], open: false, unread: true, pub: b.pub !== false, last: now });
    let mailed = true;
    try {
      const st = await settings(), u = new URL(req.url).origin + "/#doubts", l = ["మీ doubt కి answer వచ్చింది.", text];
      await sendMail(st, o.email, "మీ doubt కి answer వచ్చింది", l.join("\n\n") + "\n\n" + u, letter(l, "Doubts చూడండి", u));
    } catch (e) { console.error("answer mail", e.message); mailed = false; }
    return json({ ok: true, mailed });
  }
  if (path === "admin/review") {
    const r = /^[0-9a-f]{16}-[0-9a-f]{40}$/.test(b.id) && (await get("rev/" + b.id));
    if (!r) throw new Fail(404, "gone", "Ee review ippudu ledu. Page refresh cheyandi.");
    if (b.del === true) await db().delete("rev/" + r.id);
    else if (b.ok === true && b.at !== r.at) throw new Fail(409, "changed", "Customer ee review ni ippude marcharu. Page refresh chesi malli chadavandi.");
    else await db().setJSON("rev/" + r.id, { ...r, ok: b.ok === true });
    return json({ ok: true });
  }
  if (path === "admin/claim") {   // the owner checked the bank: open the season and email a login button, or turn it down
    const o = UPI_ID.test(b.id) && (await get("order/" + b.id)), chk = o && o.state === "chk", c = o && (chk ? o : await get(claimKey(o)));
    if (!c) throw new Fail(404, "gone", "Idi ippatike ayipoyindi. Page refresh cheyandi.");
    const s = await settings(), brand = s.name || "LOKI EXPLAINS";
    if (chk && b.ok !== true) {   // a UTR the bank never had: drop it without writing to anyone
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
      const t = [`మీరు పంపిన UTR ${c.utr} తో ₹${o.amount} payment మాకు కనిపించలేదు.`, "UTR number సరిచూసుకుని website లో మళ్లీ పంపండి. డబ్బు కట్ అయి ఉంటే మళ్లీ కట్టకండి, ఈ email కి payment screenshot తో reply ఇవ్వండి."];
      subject = `మీ payment కనిపించలేదు - ${brand}`; text = [...t, url.origin].join("\n\n"); html = letter(t, "Website తెరవండి", url.origin);
    }
    await db().delete(claimKey(o));
    try { await sendMail(s, o.email, subject, text, html); } catch { mailed = false; }
    return json({ ok: true, mailed, email: o.email });
  }
  if (path === "admin/push") {   // this phone's own address for notifications
    if (b.off) { await db().delete("push/" + sha(b.off).slice(0, 24)); return json({ ok: true }); }
    let u; try { u = new URL(b.endpoint); } catch {}
    const okHost = u && ((u.protocol === "https:" && PUSH_HOST.test(u.hostname)) || (env("TEST_PUSH") && u.hostname === "localhost"));
    if (!okHost || u.href.length > 1000 || !/^[\w-]{86,88}$/.test(b.p256dh) || !/^[\w-]{22,24}$/.test(b.auth)) throw new Fail(400, "bad", "Ee browser notifications ki saripovatledu. Chrome lo open cheyandi.");
    const id = sha(b.endpoint).slice(0, 24), isNew = !(await get("push/" + id));
    if (isNew && (await list("push/")).length >= 8) throw new Fail(409, "many", "Ippatike 8 phones lo ON undi. Oka daanilo OFF cheyandi.");
    if (isNew) await db().setJSON("push/" + id, { id, endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth, at: Date.now() });
    if ((isNew || b.test) && !(await tell("Notifications ON ayyayi", "Evaraina konagane ikkada ilaa vastundi.", "test", id))) { if (isNew) await db().delete("push/" + id); throw new Fail(502, "push", "Notification vellaledu. Konchem sepu aagi malli try cheyandi."); }
    return json({ ok: true });
  }
  if (path === "admin/bank") {
    const s = await settings();
    if (b.act === "new") { s.bankKey = crypto.randomBytes(16).toString("hex"); s.bankOn = true; await db().delete("bank-last"); await db().delete("bank-ok"); }
    else if (b.act === "on" || b.act === "off") s.bankOn = b.act === "on";
    else if (b.act === "test") return json(readSms(b.text));
    else throw new Fail(400, "bad", "Malli try cheyandi.");
    await db().setJSON("settings", s);
    return json({ ok: true });
  }
  if (path === "admin/grant") {
    const email = goodEmail(b.email), v = HEX.test(b.season) && (await get("season/" + b.season));
    if (!v) throw new Fail(404, "gone", "Season enchukondi.");
    await grant({ id: "manual_" + rid(), email, season: v.id, title: v.title, amount: 0, manual: true, months: v.months || 0 }, "");
    return json({ ok: true });
  }
  throw new Fail(404, "none", "Not found");
}

export default async (req, context) => {
  const url = new URL(req.url), path = url.pathname.replace(/^\/api\//, ""), ip = context?.ip || "0"; SITE = url.origin;
  try {
    if (req.method === "GET") {
      let m;
      if ((m = /^stream\/([0-9a-f]{16})$/.exec(path))) return await stream(req, m[1]);
      if ((m = /^file\/([0-9a-f]{16})$/.exec(path))) return await sendFile(req, m[1]);
      if ((m = /^thumb\/([0-9a-f]{16})$/.exec(path))) {
        const t = await media().get("thumb-" + m[1], { type: "arrayBuffer" });
        return t ? new Response(t, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } }) : new Response("Not found", { status: 404 });
      }
      if (path === "catalog") {
        const [all, groups, s, who, words, cps, revs, asks] = await Promise.all([videos(), seasons(), settings(), me(req), get("words"), list("coupon/"), list("rev/"), list("ask/")]);
        const res = who ? await resOf() : [], mine = who ? await bought(who.email, s) : [], own = mine.filter(alive).map((r) => r.season), end = (id) => mine.find((r) => r.season === id)?.until || 0, shown = all.filter(ready);
        const hero = shown.find((v) => v.id === s.hero && v.file && v.season === EX);
        return json({
          site: { ...look(s), hero: hero ? pub(hero) : null, words: words || {} },
          examples: shown.filter((v) => v.season === EX).map(pub),
          seasons: groups.map((g) => ({ id: g.id, title: g.title, desc: g.desc, mrp: g.mrp, price: priceOf(g), ends: g.ends && offerOn(g) && priceOf(g) < g.mrp ? g.ends : "", left: g.left === null || (!g.seatStop && priceOf(g) >= g.mrp) ? null : g.left, stop: !!g.seatStop, full: !!full(g), cover: g.cover ? `/api/thumb/${g.cover}` : "", live: g.live, owned: own.includes(g.id), months: g.months || 0, until: end(g.id), lessons: shown.filter((v) => v.season === g.id).map(pub), files: own.includes(g.id) ? res.filter((x) => x.season === g.id).map(resPub) : [] })).filter((g) => g.lessons.length && (g.live || g.owned)),
          coupons: cps.some((c) => c.on && (!c.ends || offerOn(c))), qa: asks.filter((o) => o.pub).sort((x, y) => y.last - x.last).slice(0, 60).map(askPub), answers: who ? asks.filter((o) => o.email === who.email && o.unread).length : 0,
          reviews: revs.filter((r) => r.ok).sort((x, y) => y.at - x.at).slice(0, 30).map(({ season, stars, text, name }) => ({ season, stars, text, name })),
          mine: who ? Object.fromEntries(revs.filter((r) => r.email === who.email).map(({ season, stars, text, name }) => [season, { stars, text, name }])) : {}, me: who && { email: who.email }, ready: !!payBy(s), upi: payBy(s) === "upi", test: isTest(s) && payBy(s) !== "upi", support: s.support || "", refund: s.refund || "", about: s.about || "", address: s.address || "",
        });
      }
      if (path === "admin/data") {
        if (!(await isAdmin(req))) return json({ admin: false, setup: !(await get("admin")) });
        await seed();
        const s = await settings(), { blobs } = await db().list({ prefix: "sale/" });
        const sales = (await Promise.all(blobs.map((b) => get(b.key)))).filter(Boolean).sort((a, b) => b.at - a.at);
        return json({
          admin: true, site: { ...look(s), hero: s.hero || "" }, words: (await get("words")) || {}, seasons: (await seasons()).map((x) => ({ ...x, img: x.cover ? `/api/thumb/${x.cover}` : "", over: !offerOn(x) })), coupons: await Promise.all((await list("coupon/")).map(async (c) => ({ ...c, used: (await db().list({ prefix: `cuse/${c.code}/` })).blobs.length }))), videos: (await videos()).map((v) => ({ ...pub(v), season: v.season, ready: ready(v), live: v.live, size: v.file?.size || 0, thumbId: v.thumb })), partSize: PART,
          settings: { upiId: s.upiId || "", upiName: s.upiName || "", payBy: payBy(s), mailBad: !!s.mailBad, rzpId: s.rzpId || "", hasRzpSecret: !!s.rzpSecret, gmail: s.gmail || "", hasGmailPass: !!s.gmailPass, support: s.support || "", refund: s.refund || "", about: s.about || "", address: s.address || "", test: isTest(s), backup: !!(await get("abackup")) },
          res: (await resOf()).map((x) => ({ ...resPub(x), season: x.season })), room: ROOM - (await room()),
          push: (await pushKeys()).pub, pushIds: (await list("push/")).map((x) => x.id),
          asks: (await list("ask/")).sort((x, y) => y.open - x.open || (x.open ? x.last - y.last : y.last - x.last)).slice(0, 300).map((o) => ({ ...o, key: `${eh(o.email)}/${o.id}` })),
          reviews: (await list("rev/")).sort((x, y) => x.ok - y.ok || y.at - x.at).slice(0, 200),
          total: sales.filter((x) => !x.test).reduce((a, x) => a + x.amount, 0), count: sales.filter((x) => !x.test && !x.manual).length,
          bank: { url: s.bankKey ? `${url.origin}/api/bank-sms/${s.bankKey}` : "", on: !!s.bankOn, ok: !!(await get("bank-ok")), last: await get("bank-last") },
          checks: (await Promise.all((await db().list({ prefix: "chk/" })).blobs.slice(-200).map(async (x) => get("order/" + (await db().get(x.key)))))).filter((o) => o && o.state === "chk").sort((x, y) => y.paidAt - x.paidAt).slice(0, 50).map(({ id, email, amount, utr, paidAt }) => ({ id, email, amount, utr, at: paidAt })),
          claims: (await claims()).sort((a, b) => a.paidAt - b.paidAt).map(({ id, email, title, amount, coupon, utr, paidAt }) => ({ id, email, title, amount, coupon, utr, at: paidAt })),
          sales: sales.slice(0, 200).map(({ order, email, title, amount, at, test, manual, coupon, payment, until }) => ({ id: order, email, title, amount, at, until, test, manual, coupon, payment })),
        });
      }
    }
    if (req.method === "POST") {
      const bk = /^bank-sms\/([0-9a-f]{32})$/.exec(path);
      if (bk) return await bankSms(bk[1], req, url);   // called by the SMS app on the owner's phone
      if (req.headers.get("x-app") !== "loki") throw new Fail(403, "csrf", "Blocked");
      if (path.startsWith("admin/") && !["admin/login", "admin/setup", "admin/logout", "admin/forgot", "admin/reset"].includes(path)) {
        if (!(await isAdmin(req))) throw new Fail(401, "admin", "Admin login avvandi.");
        return await adminPost(path, req, url);
      }
      return await publicPost(path, req, ip);
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message, code: e.code }, e.status);
    console.error(e);
    return json({ error: "ఏదో తప్పు జరిగింది. మళ్లీ ప్రయత్నించండి.", code: "server" }, 500);
  }
};

