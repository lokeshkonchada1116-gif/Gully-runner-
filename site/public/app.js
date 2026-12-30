const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rs = (n) => "₹" + Number(n).toLocaleString("en-IN");
const time = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, z = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${z}` : `${m}:${z}`; };
let C = { examples: [], seasons: [], me: null }, L = "te", T;
let fresh = false;   // true once the server has answered; until then the page shows what this phone saw last time
try { const c = JSON.parse(localStorage.cat); if (c.site && c.seasons && c.examples) C = c; } catch {}
try { if (localStorage.lang === "en") L = "en"; } catch {}
const sheet = $("#sheet"), play = $("#play");
let canInstall = null;   // the browser's own "add to phone" question, once it offers one
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); canInstall = e; if (T) $("#inst").hidden = !T.inst; });
addEventListener("appinstalled", () => { canInstall = null; $("#inst").hidden = true; });
$("#inst").onclick = async () => { const e = canInstall; if (!e) return; canInstall = null; $("#inst").hidden = true; e.prompt(); };
// The five steps of making a video.
function stage(n) { $(".short").dataset.stage = n; $(".stages").style.setProperty("--at", n); $$("[data-s]").forEach((x) => x.setAttribute("aria-pressed", +x.dataset.s === n)); $("#say").textContent = T["m" + n]; window.SCENE?.set(n); }
function words() {
  const mine = C.site?.words?.[L] || {}, all = { ...window.TEXT[L], ...mine };
  if (C.upi) for (const k of ["w1p", "w2", "w2p", "a3", "emailHint", "helpP", "terms", "privacy"]) if (!mine[k]) all[k] = all[k + "U"];   // paying by UPI works differently
  T = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, (window.TEXT[L][k] || "").includes("{0}") ? (x) => (v === "-" ? "" : v.replaceAll("{0}", x)) : v === "-" ? "" : v]));   // {0} becomes the price, email or number
  document.documentElement.lang = L;
  $$("[data-t]").forEach((e) => { const v = T[e.dataset.t], off = !v; e.textContent = v; if (e.id !== "testbar") (e.tagName === "SUMMARY" ? e.parentElement : e).hidden = off; });
  $$("[data-dir2]").forEach((b) => b.setAttribute("aria-label", b.dataset.dir2 > 0 ? T.next : T.prev));
  stage(+$(".short").dataset.stage);
  $("#inst").hidden = !canInstall;
  $$("[data-dir]").forEach((b) => b.setAttribute("aria-label", b.dataset.dir > 0 ? T.next : T.prev));
}
$("#lang").onclick = () => { L = L === "te" ? "en" : "te"; try { localStorage.lang = L; } catch {} words(); draw(); };

async function api(path, body) {
  let r, o;
  try {
    r = await fetch("/api/" + path, { ...(body ? { method: "POST", headers: { "content-type": "application/json", "x-app": "loki" }, body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout?.(body ? 60000 : 15000) });
    o = await r.json();
  } catch { throw new Error(T.net); }
  if (o.error) throw Object.assign(new Error(T["err_" + o.code] || o.error), { code: o.code });
  return o;
}
const nap = (ms) => new Promise((k) => setTimeout(k, ms));
// The strip that says the internet is gone; everything picks up again without a reload.
const net = (bad) => { $("#net").hidden = !bad; $("#net").textContent = bad ? T.offline : ""; };
let again = 0, misses = 0;
async function load() {
  clearTimeout(again); let e;
  for (let i = 0; i < 3; i++) {
    try { C = await api("catalog"); e = null; break; } catch (x) { e = x; if (i < 2) await nap(600 * (i + 1)); }
  }
  if (e) {
    net(true); again = setTimeout(load, Math.min(60000, 4000 * 2 ** misses++));
    if (!C.site) { $("#deal").innerHTML = ""; $("#ring").hidden = true; $("#se").innerHTML = `<p class="err">${esc(e.message)}</p><button class="lnk">${T.again}</button>`; $("#se button").onclick = load; }
    return;
  }
  fresh = true; misses = 0; net(!navigator.onLine); again = 0;
  try { localStorage.cat = JSON.stringify(C); localStorage.removeItem("site"); } catch {}
  words(); draw();
}
addEventListener("online", () => { net(false); misses = 0; if (!fresh || again) load(); });
addEventListener("offline", () => net(true));
const off = (v) => Math.floor((1 - v.price / v.mrp) * 100) || 1;
const seats = (v) => (v.left === null || v.left === undefined || v.full ? "" : `<p class="seats">${esc((v.stop ? T.seatN : T.seatP)(v.left).replace(/\b1 seats/, "1 seat"))}</p>`);
const till = (v) => (v.ends && !v.full ? `<p class="till">${esc(T.ends(new Date(v.ends + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })))}</p>` : "");
const dayOf = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
// Before buying, the length is stated once, in the payment sheet; afterwards the end date shows everywhere.
const valid = (s, paying) => (s.owned ? (s.until ? `<p>${esc(T.until(dayOf(s.until)))}</p>` : "") : `${s.until ? `<p class="err">${esc(T.ran(dayOf(s.until)))}</p>` : ""}${paying && s.months ? `<p>${esc(T.valid(s.months))}</p>` : ""}`);
const price = (v) => `<div class="price"><span class="now">${rs(v.price)}</span>${v.mrp > v.price ? `<s class="was" aria-label="${T.was(rs(v.mrp))}">${rs(v.mrp)}</s><span class="off">${T.off(off(v))}</span>` : ""}</div>`;
const buyBtn = (s) => `<button class="go" data-buy="${s.id}" ${s.owned || (C.ready && !s.full) ? "" : "disabled"}>${s.owned ? T.see : s.full ? T.seatNo : C.ready ? T.buy(rs(s.price)) : T.soon}</button>`;
const cover = (v) => (v.yt && !v.thumb ? `<img src="https://i.ytimg.com/vi/${esc(v.yt)}/oardefault.jpg" data-alt="https://i.ytimg.com/vi/${esc(v.yt)}/hqdefault.jpg" alt="" loading="lazy">` : v.thumb ? `<img src="${esc(v.thumb)}" alt="" loading="lazy">` : "");
// Tall thumbnails stand whole in a wide frame, over a blurred copy of themselves.
const art = (v) => (v.thumb && !v.yt ? `<img class="bk" src="${esc(v.thumb)}" alt="" loading="lazy">` : "") + cover(v);
document.addEventListener("error", (e) => { const i = e.target; if (i.dataset?.alt) { i.src = i.dataset.alt; delete i.dataset.alt; } }, true);
// How far this phone has played a lesson, 0 to 1; 0 when barely begun or finished.
const seenTo = (v) => { try { const t = +localStorage["at-" + v.id]; return t > 15 && t < v.duration - 15 ? t / v.duration : 0; } catch { return 0; } };
const doneV = (v) => { try { return !!localStorage["done-" + v.id]; } catch { return false; } };
const shown = new Set();
const mins = (s) => T.mins(Math.max(1, Math.round(s.lessons.reduce((n, v) => n + (v.duration || 0), 0) / 60)));
const star = (n) => `<span class="stars" role="img" aria-label="${esc(T.starsN(n))}">${"★".repeat(n)}<i>${"★".repeat(5 - n)}</i></span>`;
// What a buyer should open next: the lesson they stopped in, else the first one not finished.
function nextUp(s) {
  let l; try { l = localStorage.lastv; } catch {}
  return s.lessons.find((v) => v.id === l && !doneV(v)) || s.lessons.find((v) => !doneV(v));
}
const mb = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + " KB" : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + " MB" : (n / 1e9).toFixed(2) + " GB");
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
// The server sends these only to someone who has bought the season.
const files = (s) => (s.owned && s.files?.length ? `<div class="files" id="f-${s.id}" tabindex="-1"><h4>${T.flH}</h4>${s.files.map((x) => `<a ${x.url ? `href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"` : `href="/api/file/${x.id}" download`}><span><b>${esc(x.title)}</b>${x.desc ? `<small>${esc(x.desc)}</small>` : ""}<small>${x.url ? esc(host(x.url)) : `${esc(x.type)}, ${mb(x.size)}`}</small></span><em>${x.url ? T.flOpen : T.flGet}</em></a>`).join("")}${s.files.some((x) => !x.url) && /Instagram|FBAN|FBAV/.test(navigator.userAgent) ? `<p>${T.flApp}</p>` : ""}</div>` : "");
function mine(s) {
  const v = nextUp(s), n = s.lessons.filter(doneV).length;
  return `<p class="for">${esc(s.title)}</p><div class="bar2" style="--at:${s.lessons.length ? (n / s.lessons.length) * 100 : 0}%"></div><p>${v ? esc(T.prog(`${n}/${s.lessons.length}`)) : T.allDone}</p>${v ? `<button class="upn" data-v="${v.id}"><span class="tn">${art(v)}</span><span><small>${T.contH}</small><b>${esc(v.title)}</b></span></button>` : buyBtn(s)}${valid(s)}${s.files?.length ? `<button class="lnk" data-fl="${s.id}">${esc(T.flH)} (${s.files.length})</button>` : ""}<button class="lnk" data-db="mine">${T.dbMine}${C.answers ? `<em class="dot">${esc(T.dbNew(C.answers))}</em>` : ""}</button>`;
}
function draw() {
  $("#acct").textContent = C.me ? T.account : T.login;
  $("#testbar").hidden = !C.test;
  const w = C.site; $("#name").textContent = w.name; if ($("#logo").getAttribute("src") !== w.logo) $("#logo").src = w.logo;
  $("#links").innerHTML = $("#flinks").innerHTML = w.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("");
  if (T.share) $("#links").insertAdjacentHTML("beforeend", `<button class="lnk" data-share>${T.share}</button>`);
  window.THEME(w.colors);
  const b = w.banner, bt = (L === "en" && b.en) || b.te || b.en;
  const own = b.url && b.url.replace(/\/$/, "") === location.origin;   // the site's own address: open the season on sale instead of reloading
  $("#offer").innerHTML = b.on && bt ? (own ? `<a class="offer" href="#seasons">${esc(bt)}</a>` : b.url ? `<a class="offer" href="${esc(b.url)}"${b.url[0] === "#" ? "" : ' target="_blank" rel="noopener"'}>${esc(bt)}</a>` : `<p class="offer">${esc(bt)}</p>`) : "";
  $("#wa").innerHTML = w.wa && T.wa ? `<a class="wa" href="https://wa.me/${esc(w.wa)}" target="_blank" rel="noopener">${esc(T.wa)}</a>` : "";
  $$(".own-s").forEach((e) => e.remove());
  for (const p of w.parts) {
    let e = document.getElementById(p.id);
    if (!e) {
      const t = (k) => (L === "en" && p[k + "En"]) || p[k];
      e = document.createElement("section"); e.id = p.id; e.className = "wrap own-s" + (p.img || p.yt ? " has" : "");
      e.innerHTML = `${t("h") ? `<h2>${esc(t("h"))}</h2>` : ""}${p.yt ? `<iframe class="ytf media" src="https://www.youtube-nocookie.com/embed/${esc(p.yt)}?rel=0&playsinline=1" title="YouTube" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>` : p.img ? `<img class="media" src="${esc(p.img)}" alt="" loading="lazy">` : ""}${t("p") ? `<p class="pre">${esc(t("p"))}</p>` : ""}${p.url && t("btn") ? `<a class="go" href="${esc(p.url)}"${p.url[0] === "#" ? "" : ' target="_blank" rel="noopener"'}>${esc(t("btn"))}</a>` : ""}`;
    }
    e.hidden = !p.on; $("#main").append(e);
  }
  const ring = w.hero ? [{ ...w.hero, live: true }, ...C.examples.filter((v) => v.id !== w.hero.id)] : C.examples;
  $("#ring").hidden = !ring.length; $("#tip").hidden = !ring.length || !T.drag;
  window.RING(ring.slice(0, 12), (v) => (v.live && !v.yt && !v.ig ? `<video src="/api/stream/${v.id}" ${v.thumb ? `poster="${esc(v.thumb)}"` : ""} autoplay muted loop playsinline></video>` : cover(v)), esc);
  const first = C.seasons.find((s) => !s.owned) || C.seasons[0];
  // Offer photo: opens its link, or the season on sale when it has none.
  if ($("#offimg")) $("#offimg").innerHTML = b.on && b.img ? ((i) => b.url && !own ? `<a class="offimg" href="${esc(b.url)}"${b.url[0] === "#" ? "" : ' target="_blank" rel="noopener"'}>${i}</a>` : first ? `<button class="offimg" data-buy="${first.id}">${i}</button>` : `<div class="offimg">${i}</div>`)(`<img src="${esc(b.img)}" alt="${esc(bt || first?.title || w.name)}">`) : "";
  $("#deal").innerHTML = first ? `${first.owned ? mine(first) : `<p class="for">${esc(first.title)}</p>${price(first)}${seats(first)}${buyBtn(first)}<p>${T.once}</p>${valid(first)}${till(first)}`}${C.seasons.length > 1 ? `<a class="lnk" href="#seasons">${T.all}</a>` : ""}` : `<p class="for">${T.none}</p><p>${T.noneP}</p><a class="go" href="#examples">${T.exBtn}</a>`;
  $("#dock").innerHTML = first && !first.owned ? `<b>${esc(first.title)}</b>${buyBtn(first).replace(/>[^<]*</, `>${first.full ? T.seatNo : C.ready ? T.pay(rs(first.price)) : T.soon}<`)}` : ""; $("#dock").hidden = !first || first.owned;
  $("#nav").hidden = C.examples.length < 3;
  $("#ex").innerHTML = C.examples.length ? `<div class="reel">${C.examples.map((v) => `<button data-v="${v.id}">${cover(v)}<span>${esc(v.title)}</span></button>`).join("")}</div>` : `<button class="pic" id="ytb"><span>${T.exBtn}</span></button>`;
  if ($("#ytb")) $("#ytb").onclick = (e) => { const f = document.createElement("iframe"); f.className = "ytf"; f.src = "https://www.youtube-nocookie.com/embed/videoseries?list=UUEnB8L003Sic4BbcTqh4IbA&playsinline=1"; f.title = "YouTube"; f.allow = "encrypted-media; picture-in-picture"; f.allowFullscreen = true; e.currentTarget.replaceWith(f); };
  $("#sep").hidden = !C.seasons.length;
  if (first && !shown.size) shown.add(first.id);
  $("#se").innerHTML = C.seasons.map((s) => `<article class="season" id="s-${s.id}"><div class="side">${s.cover ? `<img class="cover" src="${esc(s.cover)}" alt="" loading="lazy">` : ""}<h3>${esc(s.title)}</h3>${s.owned ? `<p class="have">${T.have}</p>` : price(s) + seats(s) + till(s)}${valid(s)}${s.desc ? `<p class="pre">${esc(s.desc)}</p>` : ""}${s.owned ? `<button class="lnk" data-rv="${s.id}">${C.mine?.[s.id] ? T.rvEdit : T.rvAdd}</button>` : buyBtn(s)}${files(s)}</div>
    <details ${s.owned || shown.has(s.id) ? "open" : ""} data-id="${s.id}"><summary><span>${T.count(s.lessons.length)}, ${esc(T.totalT(mins(s)))}</span>${((n) => (n ? `<span class="ok"> ${esc(T.seenN(n))}</span>` : ""))(s.lessons.filter((v) => (s.owned || v.free) && doneV(v)).length)}</summary><ol class="less">${s.lessons.map((v, i) => {
      const can = s.owned || v.free, at = can ? seenTo(v) : 0;
      const t = `<span class="tn">${art(v) || i + 1}${at ? `<u style="--at:${Math.round(at * 100)}%"></u>` : ""}</span><span class="tx"><b>${i + 1}. ${esc(v.title)}</b>${v.desc ? `<small>${esc(v.desc)}</small>` : ""}<span class="mt"><em class="${can ? "play" : ""}">${at ? T.cont : s.owned ? T.watch : v.free ? T.free : T.locked}</em>${v.duration ? `<span>${time(v.duration)}</span>` : ""}${can && !at && doneV(v) ? `<span class="ok">✓ ${T.seen}</span>` : ""}</span></span>`;
      return `<li><button data-${can ? "v" : "buy"}="${can ? v.id : s.id}">${t}</button></li>`;
    }).join("")}</ol></details></article>`).join("") || `<p class="big">${T.none}</p>`;
  const rv = C.reviews || [];
  $("#revs").innerHTML = rv.length ? `<h3>${T.rvH}</h3><div class="rv">${rv.map((r) => `<figure>${star(r.stars)}<blockquote class="pre">${esc(r.text)}</blockquote><figcaption>${esc(r.name)}<small>${esc(season(r.season)?.title || "")}</small></figcaption></figure>`).join("")}</div>` : "";
  const qa = C.qa || [];
  $("#qa").innerHTML = T.dbH && (qa.length || C.seasons.some((s) => s.owned)) ? `<h3>${T.dbH}</h3><p>${T.dbP}</p><div class="chats">${qa.slice(0, 3).map(chat).join("")}</div><div class="out">${qa.length > 3 ? `<button class="lnk" data-db="all">${T.dbAll}</button>` : ""}<button class="lnk" data-db="mine">${T.dbMine}${C.answers ? `<em class="dot">${esc(T.dbNew(C.answers))}</em>` : ""}</button><button class="lnk" data-db="new">${T.doubt}</button></div>` : "";
  $$("#se details").forEach((d) => (d.ontoggle = () => shown[d.open ? "add" : "delete"](d.dataset.id)));
}
// Walks through the steps once, the first time they come into view; a tap takes over.
let tour = matchMedia("(prefers-reduced-motion:reduce)").matches ? 9 : 0;
const showSteps = new IntersectionObserver(([e], me) => {
  if (!e.isIntersecting) return; me.disconnect();
  const next = () => { if (tour > 4) return; stage(tour++); setTimeout(next, 1900); }; next();
}, { threshold: 0.6 });
const season = (id) => C.seasons.find((s) => s.id === id);
const goTo = (id) => { shown.add(id); const e = document.getElementById("s-" + id); if (e) { $("details", e).open = true; e.scrollIntoView(); } };
document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-v]"), b = e.target.closest("[data-buy]"), s = e.target.closest("[data-s]"), d = e.target.closest("[data-dir]");
  if (v) watch([...C.examples, ...C.seasons.flatMap((x) => x.lessons)].find((x) => x.id === v.dataset.v));
  if (b) season(b.dataset.buy).owned ? goTo(b.dataset.buy) : offer(b.dataset.buy);
  const fl = e.target.closest("[data-fl]"); if (fl) { const x = $("#f-" + fl.dataset.fl); x.scrollIntoView({ block: "center" }); x.focus({ preventScroll: true }); }
  const db = e.target.closest("[data-db]"); if (db) db.dataset.db === "all" ? allDoubts() : db.dataset.db === "new" ? askNew(C.seasons.find((x) => x.owned)) : doubts();
  const rv = e.target.closest("[data-rv]"); if (rv) review(rv.dataset.rv);
  if (s) { tour = 9; stage(+s.dataset.s); }
  if (d) { const r = $(".reel"); r.scrollBy({ left: d.dataset.dir * r.clientWidth * 0.8, behavior: "smooth" }); }
  if (e.target.closest("[data-share]")) {
    const text = T.shareT, url = location.origin + "/";
    if (navigator.share) navigator.share({ title: C.site.name, text, url }).catch(() => {}); else open("https://wa.me/?text=" + encodeURIComponent(text + "\n" + url), "_blank", "noopener");
  }
  if (e.target.closest(".x")) e.target.closest("dialog").close();
  if (e.target === sheet) sheet.close();
});
new IntersectionObserver(([e]) => { const past = !e.isIntersecting && e.boundingClientRect.top < 0; $("#dock").classList.toggle("up", past); document.body.classList.toggle("past", past); }).observe($("#deal"));

/* ---------- sheet ---------- */
function show(html) {
  sheet.innerHTML = `<button class="x" aria-label="${T.close}">&times;</button><div class="in">${html}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
const PAGES = ["about", "terms", "privacy", "refund", "contact"];
sheet.addEventListener("close", () => { if (sheet.open) return; wantDb = false; const w = waiting(); if (w && !w.sent) waiting(null); sheet.innerHTML = ""; if (PAGES.includes(location.hash.slice(1))) history.replaceState(null, "", location.pathname); });
// Runs a form's action once at a time, shows its error in place.
function onForm(fn) {
  const f = $("form", sheet), b = $(".go", f), er = $(".err", f);
  f.onsubmit = async (e) => {
    e.preventDefault(); if (b.disabled) return;
    const t = b.textContent; b.disabled = true; b.textContent = T.busy; er.textContent = "";
    try { await fn(Object.fromEntries(new FormData(f)), er); } catch (x) { er.textContent = x.message; }
    if (b.isConnected) { b.disabled = false; b.textContent = b.dataset.t || t; }
  };
}
// Common slips in the part after the @.
const SLIPS = { "gmail.com": "gmial.com gmai.com gmal.com gmil.com gamil.com gnail.com gmaill.com gmeil.com gimail.com gmail.co gmail.con gmail.cm gmail.om gmail.comm gmail.cim gmail.vom gmail.in gmaol.com", "yahoo.com": "yaho.com yahooo.com yahoo.con yahoo.co" };
const better = (m) => { const [u, d] = m.split("@"), to = Object.keys(SLIPS).find((k) => SLIPS[k].split(" ").includes(d)); return to ? `${u}@${to}` : ""; };
const ERR = `<p class="err" role="alert"></p>`;
const mailBox = (v = "") => `<label>${T.email}<small>${T.emailHint}</small><input name="email" type="email" autocomplete="email" inputmode="email" required value="${esc(v)}"></label>`;
function offer(id) {
  const w = waiting(); if (w?.season === id && w.sent && C.upi) return upiWait(w);
  const s = season(id); let code = "";
  show(`<h2 id="sheetT">${esc(s.title)}</h2><div id="ofp">${price(s)}${seats(s)}${till(s)}</div><p>${T.once}</p>${valid(s, true)}${s.full ? `<p><b>${T.seatNo}</b></p>` : C.ready ? `<form>${C.me ? `<p class="hint">${esc(T.to(C.me.email))}</p>` : mailBox()}${C.coupons ? `<button class="lnk" type="button" id="cp">${T.cpHave}</button>` : ""}${ERR}<button class="go" id="pay">${T.pay(rs(s.price))}</button></form>${C.me ? "" : `<button class="lnk" id="had">${T.had}</button>`}` : `<p><b>${T.soon}</b></p>`}`);
  if ($("#had")) $("#had").onclick = () => login();
  if (!C.ready || s.full) return;
  // A wrong address gets neither the link nor the OTP, so it is read back once before paying.
  let sure = null; const em = $("[name=email]", sheet), go = $("#pay");
  if (em) em.oninput = () => { sure = null; $("#cf")?.remove(); if (go.dataset.t) { delete go.dataset.t; go.textContent = go.dataset.p; } };
  onForm((d) => {
    const mail = (d.email || "").trim().toLowerCase();
    if (!em || sure === mail) return buy(id, d.email, code);
    sure = mail; $("#cf")?.remove();
    const fix = better(mail);
    em.closest("label").insertAdjacentHTML("afterend", `<div id="cf" class="cf" role="status"><p>${T.emAsk}</p><b>${esc(mail)}</b>${fix ? `<button class="lnk" type="button" id="fx">${esc(T.emFix(fix))}</button>` : ""}<button class="lnk" type="button" id="ce">${T.emEdit}</button></div>`);
    go.dataset.p = T.pay($("#ofp .now").textContent); go.dataset.t = T.emYes;
    $("#ce").onclick = () => { em.oninput(); em.focus(); };
    if (fix) $("#fx").onclick = () => { em.value = fix; em.oninput(); };
  });
  if ($("#cp")) $("#cp").onclick = () => {
    $("#cp").outerHTML = `<div class="cp"><label>${T.cpBox}<input id="cpi" autocomplete="off" autocapitalize="characters" maxlength="20"></label><button class="go" type="button" id="cpg">${T.cpGo}</button></div><p class="good" id="cpm" role="status"></p>`;
    const run = async () => {
      const m = $("#cpm"), g = $("#cpg"); if (!$("#cpi").value.trim()) return; g.disabled = true; m.textContent = "";
      try { const r = await api("coupon", { season: id, code: $("#cpi").value }); code = r.code; m.className = "good"; m.textContent = T.cpOk(rs(s.price - r.price)); $("#ofp").innerHTML = price({ mrp: s.mrp, price: r.price }); $("#pay").textContent = T.pay(rs(r.price)); }
      catch (e) { code = ""; m.className = "err"; m.textContent = e.message; $("#ofp").innerHTML = price(s) + seats(s) + till(s); $("#pay").textContent = T.pay(rs(s.price)); }
      g.disabled = false;
    };
    $("#cpg").onclick = run; $("#cpi").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); run(); } }; $("#cpi").focus();
  };
}
/* ---------- doubts: a chat with the owner, kept in the buyer's folder; answered ones show to everyone ---------- */
const about = (o) => { const s = season(o.season), v = s?.lessons.find((x) => x.id === o.video); return [s?.title, v && v.title, v && o.t > 5 && time(o.t)].filter(Boolean).join(", "); };
const chat = (o) => `<div class="chat"><small>${esc(about(o))}</small>${o.msgs.map((m) => `<div class="say2 ${m.by === "o" ? "ad" : ""}"><b>${esc(m.by === "o" ? T.dbAdmin : o.name)}</b><p class="pre">${esc(m.text)}</p></div>`).join("")}</div>`;
const allDoubts = () => show(`<h2 id="sheetT">${T.dbH}</h2><p>${T.dbP}</p><div class="chats">${(C.qa || []).map(chat).join("")}</div>`);
const myName = (n) => { try { if (n) localStorage.myname = n; return localStorage.myname || ""; } catch { return ""; } };
let wantDb = false;
function askNew(s, v, t = 0) {
  if (!C.me || !s?.owned) { wantDb = true; return login("", T.dbWho); }
  const own = C.seasons.filter((x) => x.owned);
  show(`<h2 id="sheetT">${T.doubt}</h2>${v ? `<p>${esc(about({ season: s.id, video: v.id, t }))}</p>` : ""}<form>${!v && own.length > 1 ? `<label>Season<select name="season">${own.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join("")}</select></label>` : ""}<label>${T.dbName}<input name="name" maxlength="40" autocomplete="name" required value="${esc(myName())}"></label><label>${T.dbText}<textarea name="text" rows="4" minlength="2" maxlength="1000" required></textarea></label><p class="hint">${T.dbNote}</p>${ERR}<button class="go">${T.dbSend}</button></form><button class="lnk" data-db="mine">${T.dbMine}</button>`);
  onForm(async (d) => { myName(d.name); const r = await api("doubt", { season: s.id, ...d, video: v?.id, t }); await doubts(r.id); });
}
async function doubts(id) {
  if (!C.me) { wantDb = true; return login("", T.dbWho); }
  if (!id) show(`<h2 id="sheetT">${T.dbMine}</h2><p>${T.busy}</p>`);
  let r; try { r = (await api("doubts", { read: true })).doubts; } catch (e) { return show(`<h2 id="sheetT">${T.dbMine}</h2><p class="err">${esc(e.message)}</p><button class="lnk" data-db="mine">${T.again}</button>`); }
  if (C.answers) { C.answers = 0; draw(); }
  const one = id && r.find((o) => o.id === id);
  if (one) {
    show(`<h2 id="sheetT">${T.doubt}</h2>${chat(one)}${one.open ? `<p class="hint">${T.dbWait}</p>` : ""}${season(one.season)?.owned ? `<form><label>${T.dbMore}<textarea name="text" rows="2" minlength="2" maxlength="1000" required></textarea></label>${ERR}<button class="go">${T.dbSend}</button></form>` : ""}<button class="lnk" data-db="mine">${T.dbMine}</button>`);
    if ($("form", sheet)) onForm(async (d) => { await api("doubt", { id, text: d.text }); await doubts(id); });
    $(".chat", sheet).lastElementChild.scrollIntoView({ block: "center" }); return;
  }
  const own = C.seasons.find((s) => s.owned);
  show(`<h2 id="sheetT">${T.dbMine}</h2>${r.length ? r.map((o) => `<button class="thr" data-th="${o.id}"><small>${esc(about(o))}</small><b>${esc(o.msgs.findLast((m) => m.by === "c").text)}</b><span class="${o.open ? "hint" : "good"}">${o.open ? T.dbWait : `${T.dbAdmin}: ${esc(o.msgs.at(-1).text)}`}</span></button>`).join("") : `<p>${T.dbNone}</p>`}${own ? `<button class="go" data-db="new">${T.doubt}</button>` : ""}`);
  $$("[data-th]", sheet).forEach((b) => (b.onclick = () => doubts(b.dataset.th)));
}
function review(id) {
  const r = C.mine?.[id] || {};
  show(`<h2 id="sheetT">${r.stars ? T.rvEdit : T.rvAdd}</h2><p>${esc(season(id).title)}</p><form><fieldset class="pick"><legend>${T.rvStars}</legend><div>${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="stars" id="st${n}" value="${n}" ${r.stars === n ? "checked" : ""} required><label for="st${n}" aria-label="${esc(T.starsN(n))}">★</label>`).join("")}</div></fieldset><label>${T.rvName}<input name="name" maxlength="40" autocomplete="name" required value="${esc(r.name)}"></label><label>${T.rvText}<textarea name="text" rows="4" minlength="5" maxlength="400" required>${esc(r.text)}</textarea></label>${ERR}<button class="go">${T.rvSend}</button></form>`);
  onForm(async (d) => { await api("review", { season: id, ...d, stars: +d.stars }); show(`<h2 id="sheetT">${star(+d.stars)}</h2><p class="good">${T.rvOk}</p>`); load(); });
}
let rzpJs;
const loadRzp = () => (rzpJs ||= new Promise((ok, no) => {
  const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = ok;
  s.onerror = () => { rzpJs = null; s.remove(); no(new Error(T.payLoad)); };
  document.head.append(s);
}));
async function buy(id, email, code) {
  let o;
  if (C.upi) {
    try { o = await api("order", { season: id, email, coupon: code }); }
    catch (e) { if (e.code === "owned") { login(email, e.message); return; } throw e; }
    if (o.upi) return upiPay(o);
    throw new Error(T.err_server);
  }
  try { [o] = await Promise.all([api("order", { season: id, email, coupon: code }), window.Razorpay ? 0 : loadRzp()]); }
  catch (e) { if (e.code === "owned") { login(email, e.message); return; } throw e; }
  // Razorpay draws over the page, so the sheet (top layer) has to close first.
  sheet.close();
  const pay = new window.Razorpay({
    key: o.key, order_id: o.order, amount: o.amount, currency: "INR", name: C.site.name, description: o.title.slice(0, 200), image: new URL(C.site.logo, location.href).href,
    prefill: { email: o.email }, theme: { color: C.site.colors.main },
    modal: { ondismiss: () => { offer(id); const e = $(".err", sheet); if (e) e.textContent = T.payStop; } },
    handler: (r) => paid(id, o.email, { order: r.razorpay_order_id, payment: r.razorpay_payment_id, signature: r.razorpay_signature }),
  });
  pay.open();
}
/* ---------- UPI: pay the owner directly, send the UTR, wait for approval ---------- */
const waiting = (o) => { try { if (o === null) localStorage.removeItem("upi"); else if (o) localStorage.upi = JSON.stringify(o); return JSON.parse(localStorage.upi || "null"); } catch { return null; } };
let qrJs;
const loadQr = () => (qrJs ||= new Promise((ok) => { const s = document.createElement("script"); s.src = "qr.js"; s.onload = () => ok(true); s.onerror = () => { qrJs = null; s.remove(); ok(false); }; document.head.append(s); }));
const UPI = [["PhonePe", "phonepe", "com.phonepe.app"], ["Google Pay", "tez", "com.google.android.apps.nbu.paisa.user"], ["Paytm", "paytmmp", "net.one97.paytm"], ["BHIM", "bhim", "in.org.npci.upiapp"]];
async function upiPay(o) {
  // Phones often drop this page while the UPI app is open; what is needed to come back to it stays on the phone.
  o = { at: Date.now(), ...o, sent: false }; waiting(o);
  const url = `upi://pay?pa=${encodeURIComponent(o.upi.id).replace("%40", "@")}&pn=${encodeURIComponent(o.upi.name)}&am=${o.amount}.00&cu=INR&tn=${encodeURIComponent(o.title.replace(/[^\w ]/g, "").trim().slice(0, 40) || "Season")}`;
  // No upi:// button here: UPI apps decline links from web pages to a personal UPI ID. Copying the ID or scanning works.
  // The QR carries the amount, a copied UPI ID cannot; saved as a photo it also works for someone with only this phone.
  await Promise.all([loadQr(), document.fonts?.load("800 60px Anek", "₹49 A").catch(() => {})]); let qr = ""; const phone = /Android|iPhone|iPad/i.test(navigator.userAgent);
  try {
    const q = window.qrcode(0, "M"); q.addData(url); q.make();
    const n = q.getModuleCount(), k = Math.floor(600 / n), w = n * k, c = document.createElement("canvas"), x = c.getContext("2d"), m = k * 4;
    c.width = w + m * 2; c.height = w + m * 2 + 150; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000";
    for (let i = 0; i < n; i++) for (let y = 0; y < n; y++) if (q.isDark(i, y)) x.fillRect(m + y * k, 130 + m + i * k, k, k);
    x.textAlign = "center"; x.font = "800 64px Anek, sans-serif"; x.fillText(rs(o.amount), c.width / 2, 88); x.font = "700 32px Anek, sans-serif"; x.fillText(o.upi.name, c.width / 2, 138, c.width - 40);
    qr = c.toDataURL("image/png");
  } catch {}
  show(`<h2 id="sheetT">${esc(T.uH(rs(o.amount)))}</h2>${qr ? `<p class="pre">${esc((phone ? T.uStepsA : T.uSteps)(rs(o.amount)))}</p>${phone ? `<b>${T.uApps}</b><div class="apps">${UPI.map((x, n) => `<button class="go" type="button" data-app="${n}">${x[0]}</button>`).join("")}</div><p class="good" id="ug" role="status" hidden></p>` : ""}<img class="qr" id="qr" src="${qr}" alt="UPI QR ${rs(o.amount)}"><a class="${phone ? "lnk" : "go"}" id="qs" href="${qr}" download="LOKI-EXPLAINS-${o.amount}.png">${T.uSave}</a><p class="hint">${T.uQr}</p>` : ""}
    <div class="cf"><p><b>${T.uAlt}</b></p><p>${esc(T.uAltP(rs(o.amount)))}</p><b id="ui" style="user-select:all">${esc(o.upi.id)}</b><small>${esc(o.upi.name)}</small><button class="lnk" id="uc" type="button">${T.uCopy}</button></div>
    <form><h3>${T.uDone}</h3><label>${T.uUtr}<small>${T.uUtrP}</small><input name="utr" inputmode="numeric" autocomplete="off" maxlength="16" required value="${esc(o.typed)}"></label><p class="hint">${esc(T.uTo(o.email))}</p>${ERR}<button class="go">${T.uSend}</button></form>`);
  $$("[data-app]", sheet).forEach((b) => (b.onclick = () => {
    const [name, scheme, pack] = UPI[b.dataset.app], g = $("#ug"); $("#qs").click(); g.hidden = false; g.textContent = T.uGo(name);
    const tap = (UPI.tap = {}); let left = false; document.addEventListener("visibilitychange", () => { left = true; }, { once: true });
    // Opens the app itself with nothing to pay in the link: apps refuse a payment that a web page starts to a personal UPI ID.
    setTimeout(() => { location.href = /Android/i.test(navigator.userAgent) ? `intent://open#Intent;scheme=${scheme};package=${pack};end` : `${scheme}://`; }, 900);
    setTimeout(() => { if (!left && UPI.tap === tap && g.isConnected) g.textContent = T.uNoApp; }, 4500);
  }));
  if ($("#qs")) $("#qs").addEventListener("click", (e) => { const l = e.currentTarget; setTimeout(() => (l.textContent = T.uSaved), 400); });
  $("#uc").onclick = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(o.upi.id); b.textContent = T.uCopied; } catch { getSelection().selectAllChildren($("#ui")); } };
  $("[name=utr]", sheet).oninput = (e) => waiting({ ...o, typed: e.target.value });
  let seen = 0;
  onForm(async (d) => {
    if (!/^\d{12}$/.test(d.utr.replace(/[\s-]/g, ""))) throw new Error(T.err_utr);
    const r = await api("upi-paid", { order: o.order, utr: d.utr }), w = { ...o, sent: true };
    if (r.state === "chk") {   // the bank has no such payment yet: say so here, and open by itself if its message is only late
      const n = ++seen, box = $("[name=utr]", sheet), look = async () => {
        if (n !== seen || !box.isConnected) return;
        let x; if (!document.hidden) try { x = await api("upi-status", { order: o.order }); } catch {}
        if (x?.state === "ok" && n === seen && box.isConnected) return upiOk(w);
        setTimeout(look, 6000);
      };
      setTimeout(look, 4000);
      if (!$("#ask", sheet) && (C.site?.wa || C.support)) $("form", sheet).insertAdjacentHTML("afterend", `<a class="lnk" id="ask" href="${C.site.wa ? `https://wa.me/${esc(C.site.wa)}` : `mailto:${esc(C.support)}?subject=${encodeURIComponent("UTR " + d.utr)}`}" target="_blank" rel="noopener">${T.payHelp}</a>`);
      throw new Error(T.err_nopay);
    }
    waiting(w); r.state === "ok" ? upiOk(w) : upiWait(w);
  });
}
function upiWait(w) {
  show(`<h2 id="sheetT">${T.uWaitH}</h2><p class="good">${T.uWaitP}</p><p>${esc(T.uWaitM(w.email))}</p><p id="uw" class="hint">${T.uWaitN}</p>`);
  const me = $("#uw");
  const look = async () => { if (!me.isConnected) return; if (!document.hidden && (await upiCheck(w))) return; setTimeout(look, 8000); };
  look();
}
// Shows the result once the owner has decided. Returns false while there is none yet.
async function upiCheck(w) {
  let r; try { r = await api("upi-status", { order: w.order }); } catch { return false; }
  if (r.state === "wait") return false;
  waiting(null);
  if (r.state === "ok") upiOk(w);
  else if (r.state === "no") { show(`<h2 id="sheetT">${T.uNoH}</h2><p>${T.uNoP}</p>${C.site?.wa ? `<a class="go" href="https://wa.me/${esc(C.site.wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}<button class="${C.site?.wa ? "lnk" : "go"}" id="ua">${T.uNoB}</button>`); $("#ua").onclick = () => upiPay(w); }
  else if (sheet.open) sheet.close();
  return true;
}
async function upiOk(w) {
  want = w.season; waiting(null);
  if (C.me?.email === w.email) return done();
  try { return await after(await api("upi-open", { order: w.order })); } catch {}
  show(`<h2 id="sheetT">${T.uOkH}</h2><p class="good">${esc(T.uOkP(w.email))}</p><button class="go" id="lg">${T.uOkB}</button><p class="err" role="alert"></p>`);
  $("#lg").onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { await api("otp", { email: w.email }); otp(w.email); } catch (x) { $(".err", sheet).textContent = x.message; b.disabled = false; } };
}
// The button in the approval email lands here.
async function opened() {
  const token = (/^#open=([\w.-]+)$/.exec(location.hash) || [])[1]; if (!token) return false;
  history.replaceState(null, "", location.pathname);
  let t = {}; try { t = JSON.parse(atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))); } catch {}
  want = t.s || null; waiting(null);
  show(`<h2 id="sheetT">${T.busy}</h2>`);
  try { await after(await api("open", { token })); } catch (e) { login(t.e || "", e.message); }
  return true;
}
async function paid(id, email, proof) {
  want = id;
  show(`<h2 id="sheetT">${T.chk}</h2><p>${T.chkP}</p>`);
  let r;
  for (let i = 0; ; i++) {
    try { r = await api("verify", proof); break; }
    catch (e) {
      if (i < 3 && e.code !== "bad") { await new Promise((k) => setTimeout(k, 2500)); continue; }
      show(`<h2 id="sheetT">${T.pend}</h2><p>${esc(e.message)}</p><p>${esc(T.pendP(email))}</p><p class="hint">Payment ID: ${esc(proof.payment)}</p><button class="go" id="lg">${T.login}</button>`);
      $("#lg").onclick = () => login(email); return;
    }
  }
  if (r.next === "watch") return done();
  otp(email, T.paid, r.mailError);
}

/* ---------- login: OTP only, two devices ---------- */
let want = null;
async function done() {
  const db = wantDb; await load(); sheet.close(); if (db) { wantDb = false; want = null; return doubts(); }
  const id = season(want)?.owned ? want : C.seasons.find((s) => s.owned)?.id; want = null;
  if (id) goTo(id); else account();
}
function login(email = "", note = "") {
  show(`<h2 id="sheetT">${T.logH}</h2><p class="${note ? "good" : ""}">${esc(note || T.logP)}</p><form><label>Email<input name="email" type="email" autocomplete="email" required value="${esc(email)}"></label>${ERR}<button class="go">${T.send}</button></form><button class="lnk" id="hl">${T.helpL}</button>`);
  $("#hl").onclick = () => help($("[name=email]", sheet).value);
  onForm(async (d) => { await api("otp", d); otp(d.email); });
}
function help(email) {
  const wa = C.site?.wa;
  show(`<h2 id="sheetT">${T.helpH}</h2><p class="pre">${esc(T.helpP)}</p><button class="go" id="lg">${T.login}</button>${wa ? `<a class="go" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}${C.support ? `<p>${T.pContact}: <a href="mailto:${esc(C.support)}">${esc(C.support)}</a></p>` : ""}`);
  $("#lg").onclick = () => login(email);
}
function otp(email, note = "", mailError = "") {
  show(`<h2 id="sheetT">${T.otpH}</h2>${note ? `<p class="good">${esc(note)}</p>` : ""}${mailError ? "" : `<p>${esc(T.otpP(email))}</p>`}<form><label>OTP<input class="otp" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>${ERR}<button class="go">${T.otpGo}</button></form><button class="lnk" id="rs"></button><br><button class="lnk" id="hl">${T.helpL}</button>`);
  $("#hl").onclick = () => help(email);
  $(".err", sheet).textContent = mailError || "";
  const b = $("#rs"); let n = mailError ? 0 : 45;
  const tick = () => { if (!b.isConnected) return; b.disabled = n > 0; b.textContent = n > 0 ? T.wait(n) : T.re; if (n-- > 0) setTimeout(tick, 1000); };
  tick();
  b.onclick = async () => { b.disabled = true; try { await api("otp", { email }); otp(email, T.sent); } catch (e) { $(".err", sheet).textContent = e.message; b.disabled = false; } };
  onForm(async (d) => after(await api("otp-check", { email, code: d.code })));
}
const after = (r) => (r.full ? full(r) : done());
function full(r) {
  show(`<h2 id="sheetT">${T.devH}</h2><p>${T.devP}</p>${r.devices.map((d) => `<div class="dev"><b>${esc(d.name)}</b><small>${esc(T.since(new Date(d.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })))}</small><button class="go" data-slot="${d.slot}">${T.devOut}</button></div>`).join("")}${ERR}`);
  $$("[data-slot]", sheet).forEach((b) => (b.onclick = async () => { $$("[data-slot]", sheet).forEach((x) => (x.disabled = true)); try { await after(await api("device", { ticket: r.ticket, slot: +b.dataset.slot })); } catch (e) { $(".err", sheet).textContent = e.message; } }));
}
function account() {
  const own = C.seasons.filter((s) => s.owned);
  show(`<h2 id="sheetT">${T.account}</h2><p><b>${esc(C.me?.email)}</b><br>${T.acP}</p>${own.length ? `<p>${T.acHave}</p>${own.map((s) => `<button class="go" data-own="${s.id}">${esc(s.title)}</button>${s.until ? `<p class="hint">${esc(T.until(dayOf(s.until)))}</p>` : ""}`).join("")}` : `<p>${T.acNone}</p>`}<button class="lnk" data-db="mine">${T.dbMine}${C.answers ? `<em class="dot">${esc(T.dbNew(C.answers))}</em>` : ""}</button><button class="lnk" id="out">${T.out}</button>`);
  $$("[data-own]", sheet).forEach((b) => (b.onclick = () => { sheet.close(); goTo(b.dataset.own); }));
  $("#out").onclick = async () => { try { await api("logout", {}); } catch {} await load(); sheet.close(); };
}
$("#acct").onclick = () => (C.me ? account() : login());

/* ---------- player ---------- */
function watch(v) {
  if (sheet.open) sheet.close();
  const list = C.seasons.find((x) => x.lessons.some((y) => y.id === v.id)), nx = list?.lessons[list.lessons.findIndex((y) => y.id === v.id) + 1];
  const src = "/api/stream/" + v.id, ask = list?.owned && T.doubt;
  play.innerHTML = `<div class="stage"><button class="x" aria-label="${T.close}">&times;</button>${v.yt || v.ig ? `<iframe src="${v.ig ? `https://www.instagram.com/reel/${esc(v.ig)}/embed/` : `https://www.youtube-nocookie.com/embed/${esc(v.yt)}?autoplay=1&rel=0&playsinline=1`}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>` : `<video controls autoplay playsinline controlslist="nodownload" disablepictureinpicture src="${src}" ${v.thumb ? `poster="${esc(v.thumb)}"` : ""}></video><span class="mark">${esc(C.me?.email)}</span><div class="tools"><button data-j="-10" aria-label="${T.back10}">-10</button><button data-j="10" aria-label="${T.fwd10}">+10</button><button id="rate"></button>${ask ? `<button id="ask2">${T.doubt}</button>` : ""}</div><p class="note" role="status" hidden></p><p class="err" role="alert"></p>`}</div>`;
  if (!play.open) play.showModal();
  const el = $("video", play), m = $(".mark", play), key = "at-" + v.id, note = $(".note", play), box = $(".stage", play);
  if (!el) return;
  el.oncontextmenu = (e) => e.preventDefault();
  if (list) try { localStorage.lastv = v.id; } catch {}
  // Speed, jumps and questions sit on top while the picture is being touched.
  let idle; const wake = () => { box.classList.remove("idle"); clearTimeout(idle); idle = setTimeout(() => !el.paused && box.classList.add("idle"), 3200); };
  for (const k of ["pointermove", "pointerdown", "keydown"]) box.addEventListener(k, wake); el.addEventListener("pause", wake); el.addEventListener("play", wake);
  const RATES = [1, 1.25, 1.5, 2, 0.75], rb = $("#rate"); let rate = 1; try { rate = RATES.find((x) => x === +localStorage.rate) || 1; } catch {}
  const pace = () => { el.playbackRate = el.defaultPlaybackRate = rate; rb.textContent = rate + "x"; rb.setAttribute("aria-label", `${T.speed} ${rate}x`); }; pace();
  rb.onclick = () => { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; pace(); try { localStorage.rate = rate; } catch {} };
  $$("[data-j]", play).forEach((b) => (b.onclick = () => { el.currentTime = Math.max(0, Math.min((el.duration || 1e9) - 1, el.currentTime + +b.dataset.j)); }));
  if (ask) $("#ask2").onclick = () => { el.pause(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); askNew(list, v, el.currentTime); };
  // at = the place to be in the video, kept through every reconnection.
  let at = 0, saved = 0, last = -1; try { at = +localStorage[key] || 0; if (at <= 5) at = 0; } catch {}
  el.addEventListener("loadedmetadata", () => { if (at && at < el.duration - 10) el.currentTime = at; });
  const spot = () => {
    const now = el.currentTime, k = Math.floor(now / 20) % 4;
    if (now > 0) at = now;
    if (Math.abs(now - saved) >= 5) { saved = now; try { localStorage[key] = now; } catch {} }
    if (k !== last) { last = k; m.style.cssText = ["left:16px;top:84px", "right:16px;top:84px", "left:16px;bottom:110px", "right:16px;bottom:130px"][k]; }
  };
  spot(); el.ontimeupdate = spot;
  // A dropped connection or a silent one: reconnect at the same second, waiting a little longer each time.
  let tries = 0, trying = false, heard = Date.now();
  const say = (t) => { note.hidden = !t; note.textContent = t || ""; };
  const redo = async () => {
    if (trying || !el.isConnected) return; trying = true; say(navigator.onLine ? T.slowNet : T.offline);
    await nap(Math.min(12000, 500 * 2 ** tries++));
    let s = 0; if (el.isConnected) try { const r = await fetch(src, { headers: { range: "bytes=0-0" }, signal: AbortSignal.timeout?.(15000) }); s = r.status; } catch {}
    trying = false; if (!el.isConnected) return;
    if (s === 403 || s === 404) { say(""); $(".err", play).textContent = T.fail; load(); return; }   // logged out on this phone, or the lesson was taken down
    if (s !== 206 || tries > 40) return tries > 40 ? (say(""), ($(".err", play).textContent = T.fail)) : redo();
    heard = Date.now(); el.src = src; pace(); el.play().catch(() => {});
  };
  el.onerror = () => { if (el.getAttribute("src")) redo(); };
  el.addEventListener("progress", () => { heard = Date.now(); });
  el.addEventListener("playing", () => { heard = Date.now(); tries = 0; say(""); $(".err", play).textContent = ""; });
  const guard = setInterval(() => {
    if (!el.isConnected) return clearInterval(guard);
    if (!el.paused && !el.ended && el.readyState < 3 && Date.now() - heard > 20000) redo();
  }, 4000);
  el.addEventListener("ended", () => {
    if (!list) return;
    try { localStorage["done-" + v.id] = "1"; } catch {}
    if (!nx || $(".nx", play)) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    box.insertAdjacentHTML("beforeend", `<div class="nx"><p>${T.nextV}</p><b>${esc(nx.title)}</b><button class="go">${list.owned || nx.free ? T.watch : list.full ? T.seatNo : T.buy(rs(list.price))}</button></div>`);
    $(".nx button", play).onclick = () => { if (list.owned || nx.free) return watch(nx); play.close(); offer(list.id); };
  });
  el.addEventListener("play", () => $(".nx", play)?.remove());
}
play.addEventListener("close", () => { if (play.open) return; const v = $("video", play); if (v) { v.pause(); v.removeAttribute("src"); v.load(); draw(); } play.innerHTML = ""; });

/* ---------- policy pages: each has its own address, such as /#terms ---------- */
function page() {
  const k = location.hash.slice(1); if (!PAGES.includes(k)) return;
  const text = { about: C.about || T.about, terms: T.terms, privacy: T.privacy, refund: C.refund || T.empty, contact: [C.support, C.address].filter(Boolean).join("\n\n") || T.empty }[k];
  const rules = k === "terms" ? C.seasons.filter((s) => s.months).map((s) => `\n\n${s.title}: ${T.valid(s.months)}`).join("") : "";
  show(`<h2 id="sheetT">${T["p" + k[0].toUpperCase() + k.slice(1)]}</h2><p class="pre">${esc(text + rules)}</p>${k === "contact" && C.support ? `<a class="go" href="mailto:${esc(C.support)}">${esc(C.support)}</a>` : ""}`);
}
const folder = () => { if (location.hash !== "#doubts") return false; history.replaceState(null, "", location.pathname); doubts(); return true; };
addEventListener("hashchange", () => { opened(); page(); folder(); });
words(); if (C.site) try { draw(); } catch { C = { examples: [], seasons: [], me: null }; } load().then(async () => { showSteps.observe($(".view")); if (await opened() || folder()) return; page(); const w = waiting(); if (!w || sheet.open) return;
  if (w.sent) return upiCheck(w);
  if (Date.now() - w.at > 6 * 3600e3 || C.me && C.seasons.find((s) => s.id === w.season)?.owned) return waiting(null);
  let r; try { r = await api("upi-status", { order: w.order }); } catch {}
  if (sheet.open || play.open) return;
  r?.state === "ok" ? upiOk(w) : r?.state === "gone" ? waiting(null) : upiPay(w); });
if (navigator.serviceWorker) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
