const $ = (q, r = document) => r.querySelector(q);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rs = (n) => "₹" + Number(n).toLocaleString("en-IN");
let D, busy = false, where = null;
async function api(path, body, raw) {
  let o;
  try { const r = await fetch("/api/" + path, body ? { method: "POST", headers: { "x-app": "loki", "content-type": raw ? "application/octet-stream" : "application/json" }, body: raw ? body : JSON.stringify(body) } : {}); o = await r.json(); }
  catch { throw Object.assign(new Error("Internet problem. Malli try cheyandi."), { net: true }); }
  if (o.error) throw new Error(o.error);
  return o;
}
function form(f, fn) {
  const b = $("button.go", f), m = $(".msg", f);
  f.onsubmit = async (e) => {
    e.preventDefault(); if (b.disabled) return;
    b.disabled = true; m.className = "msg"; m.textContent = "";
    try { const t = await fn(new FormData(f), m); if (m.isConnected && t) { m.className = "msg good"; m.textContent = t; } } catch (x) { m.className = "msg err"; m.textContent = x.message; }
    b.disabled = false;
  };
}
const MSG = `<p class="msg" role="status"></p>`;
async function start() {
  const code = (/^#setup=([\w-]+)$/.exec(location.hash) || [])[1];
  try { D = await api("admin/data"); } catch (e) { $("#app").innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  $("#out").hidden = !D.admin;
  if (D.admin) return where === "asks" ? asks() : resSeason() ? resources(resSeason()) : where && D.seasons.concat({ id: "examples" }).some((s) => s.id === where) ? group(where) : home();
  const first = D.setup;
  $("#app").innerHTML = `<div class="box"><h2>${first ? "Admin password pettandi" : "Admin login"}</h2>${first && !code ? `<p>Chat lo vachina setup link open cheyandi.</p>` : `<form><label>Password${first ? "<small>Kaneesam 8 aksharalu. Evariki cheppakandi.</small>" : ""}<input type="password" name="password" minlength="8" required autocomplete="${first ? "new" : "current"}-password"></label>${MSG}<button class="go">${first ? "Password save cheyandi" : "Login"}</button></form>${first ? "" : `<button class="lnk" id="fp">Password marchipoyara?</button>`}`}</div>`;
  if ($("#fp")) $("#fp").onclick = forgot;
  if ($("form")) form($("form"), async (d) => { await api(first ? "admin/setup" : "admin/login", { code, password: d.get("password") }); history.replaceState(null, "", location.pathname); await start(); });
}
function forgot() {
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Password marchipoyara?</h2><p>Settings lo pettina Gmail ki 6 ankela code pampistam.</p><form id="f1">${MSG}<button class="go">Email ki code pampandi</button></form><button class="lnk" id="hv">Naa daggara code leda backup code undi</button></div>`;
  $("#bk").onclick = start; $("#hv").onclick = () => reset("");
  form($("#f1"), async () => { await api("admin/forgot", {}); reset("Code pampam. Mee Gmail lo chudandi. Kanipinchakapothe Spam lo chudandi."); });
}
function reset(note) {
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Kotha password</h2>${note ? `<p class="good">${note}</p>` : ""}<form><label>Code<small>Email lo vachina 6 ankelu, leda meeru daachukunna backup code.</small><input name="code" required maxlength="40" autocomplete="one-time-code" autocapitalize="characters"></label><label>Kotha password<small>Kaneesam 8 aksharalu. Evariki cheppakandi.</small><input type="password" name="password" minlength="8" required autocomplete="new-password"></label><label class="chk"><input type="checkbox" id="sp">Password chupinchandi</label>${MSG}<button class="go">Password marchandi</button></form></div>`;
  $("#bk").onclick = forgot; $("#sp").onchange = (e) => { $("[name=password]").type = e.target.checked ? "text" : "password"; };
  form($("form"), async (d) => { const r = await api("admin/reset", Object.fromEntries(d)); await start(); alert(r.backup ? "Password maarindi. Aa backup code inka pani cheyadu, 'Password, backup code' lo kothadi teesukondi." : "Password maarindi. Migatha devices lo admin logout ayyindi."); });
}
const inGroup = (id) => D.videos.filter((v) => v.season === id);
const pct = (v) => Math.floor((1 - v.price / v.mrp) * 100) || 1;
const tag = (v) => `<span class="now">${rs(v.price)}</span>${v.mrp > v.price ? `<s class="was">${rs(v.mrp)}</s><span class="off">${pct(v)}% off</span>` : ""}`;
const act = (q, fn) => document.querySelectorAll(q).forEach((b) => (b.onclick = async () => { const m = $("#lm"); try { await fn(b); } catch (e) { m.className = "msg err"; m.textContent = e.message; m.scrollIntoView({ block: "center" }); } }));
const swap = (a, i) => { const ids = a.map((v) => v.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; return ids; };
const resSeason = () => where?.startsWith("r:") && D.seasons.find((s) => s.id === where.slice(2));
function open(id) { where = id; id === "asks" ? asks() : resSeason() ? resources(resSeason()) : id ? group(id) : home(); scrollTo(0, 0); }

function home() {
  where = null;
  const s = D.settings, pay = s.upiId || (s.rzpId && s.hasRzpSecret), mail = s.gmail && s.hasGmailPass && !s.mailBad, live = D.seasons.some((x) => x.live && inGroup(x.id).some((v) => v.ready));
  const todo = [[inGroup("examples").length, "Example videos pettandi", "examples"], [D.seasons.some((x) => x.live), "Season 1 dhara pettandi, website lo chupinchandi", D.seasons[0] ? "es" : "new"], [live, "Season lo videos upload cheyandi", D.seasons[0]?.id || "new"], [pay, "UPI ID leda Razorpay keys pettandi (dabbu mee bank ki ravadaniki)", "set"], [mail, "Gmail App Password pettandi (OTP velladaniki)", "set"], [s.refund && s.support, "Refund rules, help email rayandi", "set"], [s.backup, "Backup code teesukondi (password marchipothe pani kostundi)", "sec"]];
  $("#tb").textContent = s.mailBad ? "Email lu vellatledu: Gmail mee App Password ni oppukoledu. Settings lo sari cheyandi." : s.test ? "Test mode: customers nijamaina dabbu kattaru. Ready ayyaka live keys pettandi." : "";
  const low = D.seasons.filter((x) => x.live && !x.over && x.price < 10);
  $("#app").innerHTML = `${low.map((x) => `<p class="warn">${esc(x.title)} dhara ippudu <b>${rs(x.price)}</b> matrame. Test ayipothe marchandi. <button class="lnk" data-es="${x.id}">Dhara marchandi</button></p>`).join("")}${todo.every((t) => t[0]) ? "" : `<div class="box"><h2>Meeru cheyalsinavi</h2><ol class="todo">${todo.map(([ok, t, go]) => `<li class="${ok ? "ok" : ""}">${ok ? `<span>${t}</span><b>Ayyindi</b>` : `<button class="lnk" data-go="${go}">${t}</button>`}</li>`).join("")}</ol></div>`}
  ${D.claims.length || s.payBy === "upi" ? `<div class="box" id="cl"><h2>Confirm cheyalsina payments${D.claims.length ? ` (${D.claims.length})` : ""}</h2>${D.claims.length ? `<p class="warn">Mundu mee bank leda UPI app lo dabbu vachindo, UTR kalisinda chudandi. Screenshot ni nammakandi.</p>` : "<p>Ippudu emi levu.</p>"}${D.claims.map((x) => `<div class="card"><b>${rs(x.amount)}</b><p style="overflow-wrap:anywhere">UTR: <b>${esc(x.utr)}</b><br>${esc(x.email)}<br><small>${esc(x.title)}${x.coupon ? ", " + esc(x.coupon) : ""}, ${new Date(x.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small></p><button class="go" data-ok="${x.id}">Dabbu vachindi, access ivvandi</button><div class="acts"><button class="lnk del" data-no="${x.id}">Dabbu raaledu</button></div></div>`).join("")}<p class="msg" id="cm" role="status"></p><button class="lnk" id="cr">Refresh</button></div>` : ""}
  ${D.checks.length ? `<details id="ck" class="box"><summary>Bank lo dorakani UTRs (${D.checks.length})</summary><p>Vallaki "payment raaledu" ani chupinchindi, meeku email pampaledu. Bank SMS raakunda dabbu nijanga vachi unte matrame access ivvandi.</p>${D.checks.map((x) => `<div class="card"><b>${rs(x.amount)}</b><p style="overflow-wrap:anywhere">UTR: <b>${esc(x.utr)}</b><br>${esc(x.email)}<br><small>${new Date(x.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small></p><div class="acts"><button class="lnk" data-ok="${x.id}">Dabbu vachindi, access ivvandi</button><button class="lnk del" data-no="${x.id}">Teeseyandi</button></div></div>`).join("")}</details>` : ""}
  <div class="box" id="nt"></div>
  ${s.payBy === "upi" ? bankBox() : ""}
  <div class="box"><p class="big">${rs(D.total)}</p><p>${D.count} sales</p></div>
  <button class="card" data-go="asks"><b>Doubts</b><em>${((n) => (n ? `${n} ki answer ivvali` : "Open"))(D.asks.filter((o) => o.open).length)}</em></button>
  ${D.reviews.length ? `<details id="rv" class="box" ${D.reviews.some((r) => !r.ok) ? "open" : ""}><summary>Customer reviews (${D.reviews.filter((r) => !r.ok).length} kothavi)</summary><p>Konnavalle rayagalaru. Meeru "Chupinchandi" nokkaka website lo kanipistundi.</p>${D.reviews.map((r) => `<div class="card"><b>${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)} ${esc(r.name)}</b><p style="white-space:pre-line;overflow-wrap:anywhere">${esc(r.text)}<br><small>${esc(r.email)}, ${r.ok ? "website lo undi" : "inka kanipinchatledu"}</small></p><div class="acts"><button class="lnk" data-rk="${r.id}">${r.ok ? "Daacheyandi" : "Chupinchandi"}</button><button class="lnk del" data-rx="${r.id}">Delete</button></div></div>`).join("")}<p class="msg" id="rm" role="status"></p></details>` : ""}
  <div class="box"><h2>Example videos</h2><p>Website paina free ga kanipistayi.</p><button class="card" data-go="examples"><b>${inGroup("examples").length} videos</b><em>Open</em></button></div>
  <div class="box"><h2>Seasons</h2><p>Prathi season ki oka dhara. Kattina vallaki aa season lo anni videos open avutayi.</p>
  ${D.seasons.map((x, i) => `<div class="card"><button data-go="${x.id}"><b>${esc(x.title)}</b><span class="price">${tag(x)}</span>${x.ends ? `<small>${x.over ? "Offer ayipoyindi, ippudu " + rs(x.mrp) : "Offer " + esc(x.ends) + " varaku"}</small>` : ""}${x.seats ? `<small>Seats: ${x.seats} lo ${x.left} migilayi${x.left ? "" : x.seatStop ? ", ammakam aagindi" : ", ippudu dhara " + rs(x.mrp)}</small>` : ""}<small>Validity: ${x.months ? x.months + " nelalu" : "eppatiki"}</small><small>${inGroup(x.id).length} videos, <span class="st ${x.live ? "on" : "no"}">${!x.live ? "Daachi undi" : inGroup(x.id).some((v) => v.ready) ? "Website lo undi" : "Videos pettaka kanipistundi"}</span></small></button><label class="chk tick"><input type="checkbox" data-tk="${x.id}" ${x.live ? "checked" : ""}>Website lo chupinchandi</label><div class="acts"><button class="lnk" data-go="${x.id}">Videos pettandi</button><button class="lnk" data-go="r:${x.id}">Files, links (${D.res.filter((r) => r.season === x.id).length})</button><button class="lnk" data-es="${x.id}">Dhara, peru maarchandi</button>${i ? `<button class="lnk" data-su="${i}">Paiki</button>` : ""}</div></div>`).join("")}
  <button class="go" data-go="new">Kotha season pettandi</button><p class="msg" id="lm" role="status"></p></div>
  <div class="box"><h2>Website ni maarchandi</h2><button class="card" data-go="look"><b>Peru, logo, links, paina video</b><em>Open</em></button><button class="card" data-go="words"><b>Prathi maata (Telugu, English)</b><em>Open</em></button><button class="card" data-go="colors"><b>Rangulu</b><em>Open</em></button><button class="card" data-go="parts"><b>Sections</b><em>Open</em></button><button class="card" data-go="extra"><b>Offer photo, offer line, WhatsApp</b><em>Open</em></button><button class="card" data-go="coupons"><b>Coupon codes</b><em>${D.coupons.length || "Open"}</em></button></div>
  <details id="set"><summary>Settings</summary>
   <form id="fs"><h3>Dabbu (UPI, Razorpay lekunda)</h3>
    <label>Mee UPI ID<small>Customers ki kanipistundi, dabbu ikkadike vastundi. Oka akshara kuda tappu lekunda chudandi. Khaaliga unte UPI off. Razorpay live keys pettagane Razorpay vaadutundi.</small><input name="upiId" value="${esc(s.upiId)}" placeholder="name@okaxis" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label>UPI lo unna mee peru<small>Customer payment app lo kanipinche peru.</small><input name="upiName" value="${esc(s.upiName)}" maxlength="60" autocomplete="off"></label>
    <h3>Dabbu (Razorpay)</h3>
    <label>Razorpay Key ID<input name="rzpId" value="${esc(s.rzpId)}" placeholder="rzp_live_..." autocomplete="off" autocapitalize="off"></label>
    <label>Razorpay Key Secret<small>${s.hasRzpSecret ? "Save ayyindi. Maarchadaniki matrame rayandi." : "Razorpay Dashboard lo API Keys daggara untundi."}</small><input name="rzpSecret" type="password" autocomplete="off"></label>
    <h3>OTP (Gmail)</h3>
    <label>Gmail address<small>OTP ee email nunchi velthundi.</small><input name="gmail" type="email" value="${esc(s.gmail)}" autocomplete="off"></label>
    <label>Gmail App Password<small>${s.hasGmailPass ? "Save ayyindi. Maarchadaniki matrame rayandi." : "Mee normal Gmail password kaadu. myaccount.google.com/apppasswords lo 16 aksharalu vastayi."} Paina rasina Gmail account lone teesukovali.</small><input name="gmailPass" type="password" autocomplete="off"></label>
    <h3>Website kinda unde pages</h3>
    <label>Help email<input name="support" type="email" value="${esc(s.support)}"></label>
    <label>Mee peru, address, phone<small>Contact page lo andariki kanipistundi. Razorpay adagavachu.</small><textarea name="address" rows="3">${esc(s.address)}</textarea></label>
    <label>Refund rules<small>Eppudu refund istaro, enni rojullo istaro rayandi.</small><textarea name="refund" rows="4">${esc(s.refund)}</textarea></label>
    <label>Mee gurinchi<small>Khaaliga vadilesthe manam rasindi kanipistundi.</small><textarea name="about" rows="3">${esc(s.about)}</textarea></label>
    ${MSG}<button class="go">Settings save cheyandi</button></form>
   <button class="lnk" id="tm">Test email pampandi</button><br><button class="lnk" id="tp">Razorpay keys check cheyandi</button><p id="tr" role="status"></p></details>
  <details id="sec"><summary>Password, backup code</summary>
   <form id="fw"><h3>Password marchandi</h3><p class="hint">Marchaka migatha devices lo admin logout avutundi.</p><label>Ippati password<input name="old" type="password" required autocomplete="current-password"></label><label>Kotha password<small>Kaneesam 8 aksharalu.</small><input name="password" type="password" minlength="8" required autocomplete="new-password"></label>${MSG}<button class="go">Password marchandi</button></form>
   <form id="fb"><h3>Backup code</h3><p class="hint">Password marchipoyi, email code kuda raakapothe ee code tho kotha password pettavachu. Okkasari matrame pani chestundi. ${s.backup ? "Meeku ippatike oka code undi. Kothadi teesukunte paathadi pani cheyadu." : "Inka teesukoledu."}</p><label>Ippati password<input name="old" type="password" required autocomplete="current-password"></label>${MSG}<button class="go">Backup code teesukondi</button></form><div id="bc" role="status"></div></details>
  <details><summary>Customer ki help</summary>
   <h3>Customer login avvaleka pothe</h3><ol class="steps"><li>Customers ki password undadu. Payment ki ichchina email, OTP chalu.</li><li>"OTP raaledu" ante Spam folder chudamani cheppandi. Evariki raakapothe Settings lo Test email nokkandi.</li><li>"Konaledu" ani vasthe kinda Sales lo vaadi email vetakandi. Email tappu ga rasi unte, email marchandi.</li><li>"2 devices" ani vasthe Devices reset cheyandi.</li><li>OTP evaraina adigina cheppakandi. Meeru kuda customer ni OTP adagakandi.</li></ol>
   <form id="fm"><h3>Customer email marchandi</h3><p class="hint">Customer email tappu ga rasthe leda aa email pothe. Mundu valla Payment ID adigi, kinda Sales lo unna daanitho kalisinda chudandi. Leka pothe vere vallu mosam cheyavachu.</p><label>Paatha email<input name="from" type="email" required></label><label>Kotha email<input name="to" type="email" required></label>${MSG}<button class="go">Email marchandi</button></form>
   <form id="fd"><h3>Devices reset</h3><p class="hint">Customer phone maarchite leda login avvakapothe, valla 2 devices ni teeseyandi. Vallu OTP tho malli login avutaru.</p><label>Customer email<input name="email" type="email" required></label>${MSG}<button class="go">Devices reset cheyandi</button></form>
   <form id="fg"><h3>Free access</h3><p class="hint">Website bayata dabbu kattina vallaki leda friends ki.</p><label>Email<input name="email" type="email" required></label><label>Season<select name="season" required>${D.seasons.map((v) => `<option value="${v.id}">${esc(v.title)}</option>`).join("")}</select></label>${MSG}<button class="go">Access ivvandi</button></form></details>
  <div class="box"><h2>Sales</h2>${D.sales.length ? `<label>Vetakandi<small>Email leda Payment ID</small><input id="sq" type="search" autocapitalize="off"></label>` : ""}<div>${D.sales.map((x) => `<div class="sale"><span>${esc(x.email)}<br><small>${esc(x.title)}, ${new Date(x.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}${x.payment ? `<br>${esc(x.payment)}` : ""}<br>${x.until ? `${x.until < Date.now() ? "Validity ayipoyindi:" : "Validity:"} ${new Date(x.until).toLocaleDateString("en-IN", { dateStyle: "medium" })}${x.until < Date.now() ? "" : " varaku"}` : "Validity: eppatiki"}</small><br><button class="lnk" data-rm="${esc(x.id)}">Email malli pampandi</button><small role="status"></small></span><b>${x.coupon ? `<small>${esc(x.coupon)}</small> ` : ""}${x.manual ? "Free" : rs(x.amount)}${x.test ? " (test)" : ""}</b></div>`).join("") || "<p>Inka sales levu.</p>"}</div></div>`;
  document.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => { const g = b.dataset.go; if (g === "new") editSeason(); else if (g === "es") editSeason(D.seasons[0]); else if (g === "look") editLook(); else if (g === "words") editWords(); else if (g === "colors") editColors(); else if (g === "parts") editParts(); else if (g === "extra") editExtra(); else if (g === "coupons") editCoupons(); else if (g === "set" || g === "sec") { $("#" + g).open = true; $("#" + g).scrollIntoView(); } else open(g); }));
  const decide = (q, ok, ask) => document.querySelectorAll(q).forEach((b) => (b.onclick = async () => {
    const id = b.dataset[ok ? "ok" : "no"], x = D.claims.find((y) => y.id === id) || { ...D.checks.find((y) => y.id === id), chk: true }; if (!confirm(ask(x))) return;
    document.querySelectorAll("#cl button").forEach((y) => (y.disabled = true));
    let c, t;
    try { const r = await api("admin/claim", { id: x.id, ok }); c = r.mailed ? "good" : "err"; t = r.quiet ? "Teesesaru." : ok ? (r.mailed ? `Access ichcharu. ${r.email} ki link vellindi.` : `Access ichcharu, kaani email vellaledu. ${r.email} tho OTP login avvamani customer ki cheppandi.`) : r.mailed ? `${r.email} ki 'payment kanipinchaledu' ani email vellindi.` : "Teesesaru, kaani customer ki email vellaledu."; } catch (e) { c = "err"; t = e.message; }
    await start(); const m = $("#cm"); if (m) { m.className = "msg " + c; m.textContent = t; $("#cl").scrollIntoView(); } else alert(t);
  }));
  decide("[data-ok]", true, (x) => `Mee account lo ${rs(x.amount)} vachinda? UTR ${x.utr} kalisinda?`);
  decide("[data-no]", false, (x) => (x.chk ? `UTR ${x.utr} ni ee list nunchi teeseyala?` : `${x.email} payment raaledu ani email pampala?`));
  bankSet(); bell();
  document.querySelectorAll("[data-rk],[data-rx]").forEach((b) => (b.onclick = async () => {
    const del = b.dataset.rx, r = D.reviews.find((y) => y.id === (del || b.dataset.rk)); if (del && !confirm("Ee review ni poorthiga teeseyala?")) return;
    b.disabled = true;
    try { await api("admin/review", del ? { id: r.id, del: true } : { id: r.id, ok: !r.ok, at: r.at }); await start(); if ($("#rv")) { $("#rv").open = true; $("#rv").scrollIntoView(); } } catch (e) { $("#rm").className = "msg err"; $("#rm").textContent = e.message; b.disabled = false; }
  }));
  if ($("#cr")) $("#cr").onclick = start;
  document.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = async () => {
    const x = D.sales.find((y) => y.id === b.dataset.rm), m = b.nextElementSibling; if (!confirm(`${x.email} ki videos open chese email pampala?`)) return;
    b.disabled = true; m.textContent = " Pampistunnam...";
    try { await api("admin/resend", { id: x.id }); m.textContent = " Email vellindi."; } catch (e) { m.textContent = " " + e.message; }
    b.disabled = false;
  }));
  document.querySelectorAll("[data-es]").forEach((b) => (b.onclick = () => editSeason(D.seasons.find((x) => x.id === b.dataset.es))));
  document.querySelectorAll("[data-tk]").forEach((b) => (b.onchange = async () => {
    const x = D.seasons.find((y) => y.id === b.dataset.tk), on = b.checked, y0 = scrollY; b.disabled = true;
    try { await api("admin/season", { id: x.id, title: x.title, mrp: x.mrp, price: x.price, desc: x.desc, ends: x.ends, live: on }); await start(); scrollTo(0, y0); const m = $("#lm"); m.className = "msg good"; m.textContent = `${x.title}: ${on ? (inGroup(x.id).some((v) => v.ready) ? "website lo kanipistundi." : "tick pettaru. Oka video upload cheyagane kanipistundi.") : "website nunchi daacharu."}`; }
    catch (e) { b.checked = !on; b.disabled = false; const m = $("#lm"); m.className = "msg err"; m.textContent = e.message; }
  }));
  act("[data-su]", async (b) => { await api("admin/order", { kind: "season", ids: swap(D.seasons, +b.dataset.su) }); await start(); });
  form($("#fs"), async (d) => { const r = await api("admin/settings", Object.fromEntries(d)); await start(); $("#set").open = true; const m = $("#fs .msg"), bad = r.mail && r.mail !== "ok"; m.className = "msg " + (bad ? "err" : "good"); m.textContent = bad ? "Save ayyindi, kaani email vellaledu. " + r.mail : r.mail ? "Save ayyindi. Mee Gmail ki test email vellindi." : "Settings save ayyayi."; m.scrollIntoView({ block: "center" }); });
  form($("#fw"), async (d) => { await api("admin/password", Object.fromEntries(d)); $("#fw").reset(); return "Password maarindi."; });
  form($("#fb"), async (d) => { const { code } = await api("admin/backup", Object.fromEntries(d)); $("#fb").reset(); $("#bc").innerHTML = `<p class="code">${esc(code)}</p><p>Ippude kagitam meeda rasukondi. Malli chupinchamu. Evariki pampakandi.</p>`; $("#bc").scrollIntoView({ block: "center" }); });
  form($("#fm"), async (d) => { const o = Object.fromEntries(d); if (!confirm(`${o.from} kunna seasons anni ${o.to} ki marchala?`)) return; const { moved } = await api("admin/move", o); await start(); alert(`${moved} season maarindi. Customer ippudu ${o.to} tho login avvali.`); });
  if ($("#sq")) $("#sq").oninput = (e) => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll(".sale").forEach((x) => (x.hidden = !x.textContent.toLowerCase().includes(q))); };
  form($("#fg"), async (d) => { await api("admin/grant", Object.fromEntries(d)); return "Access ichcharu. Vallu aa email tho login avvali."; });
  form($("#fd"), async (d) => { const { had } = await api("admin/devices", Object.fromEntries(d)); return had ? `${had} device teesesaru. Ippudu malli login avvachu.` : "Ee email tho evaru login avvaledu."; });
  const t = (id, path, say) => ($(id).onclick = async () => { const r = $("#tr"); r.className = ""; r.textContent = "Check chestunna..."; try { r.textContent = say(await api(path, {})); r.className = "good"; } catch (e) { r.textContent = e.message; r.className = "err"; } });
  t("#tm", "admin/testmail", (o) => `${o.to} ki email vellindi. Inbox chudandi.`);
  t("#tp", "admin/testpay", (o) => (o.test ? "Test keys pani chestunnayi." : "Live keys pani chestunnayi."));
}

/* ---------- UTR check with the bank's SMS ---------- */
/* ---------- notifications on this phone ---------- */
const raw = (k) => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const mySub = async () => { try { return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) || null; } catch { return null; } };
const hexOf = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 24);
if (navigator.serviceWorker) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  // A sale came in while this page is open: show it, unless something is being typed.
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data === "news" && where === null && D?.admin && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.querySelector("#set[open]")) start(); });
}
async function bell(say = "", bad = false) {
  const n = $("#nt"); if (!n) return;
  const can = "PushManager" in window && "Notification" in window && navigator.serviceWorker, sub = can && (await mySub()), on = sub && Notification.permission === "granted" && D.pushIds.includes(await hexOf(sub.endpoint));
  if (!n.isConnected) return;
  const head = `<h2>Phone notifications</h2>`, m = `<p class="msg ${bad ? "err" : "good"}" role="status">${esc(say)}</p>`;
  if (!can) { n.innerHTML = head + `<p>${/iPhone|iPad/.test(navigator.userAgent) ? "iPhone lo mundu Share nokki 'Add to Home Screen' cheyandi, tarvata aa icon nunchi admin open cheyandi." : "Ee browser lo notifications raavu. Phone Chrome lo ee admin page ni open cheyandi."}</p>`; return; }
  if (Notification.permission === "denied") { n.innerHTML = head + `<p class="warn">Notifications ki permission ivvaledu. Chrome paina address pakkana unna gurthu nokki, Permissions, Notifications lo Allow cheyandi. Tarvata page refresh cheyandi.</p>`; return; }
  n.innerHTML = head + (on ? `<p class="good">Ee phone lo ON undi. Evaraina konagane, doubt adagagane ikkada vastundi.</p>${m}<div class="acts" style="display:flex;flex-wrap:wrap;gap:0 24px"><button class="lnk" data-n="test">Test notification pampandi</button><button class="lnk del" data-n="off">Ee phone lo OFF cheyandi</button></div>` : `<p>Evaraina season konagane ee phone lo notification vastundi. Website close chesi unna vastundi.</p>${m}<button class="go" data-n="on">Notifications ON cheyandi</button>`);
  n.querySelectorAll("[data-n]").forEach((b) => (b.onclick = async () => {
    const k = b.dataset.n; b.disabled = true;
    try {
      let x = await mySub();
      if (k === "off") { await api("admin/push", { off: x.endpoint }); await x.unsubscribe(); D.pushIds = []; return bell("Ee phone lo OFF ayyindi."); }
      if (k === "on") {
        if ((await Notification.requestPermission()) !== "granted") return bell("Permission ivvaledu. Malli nokki Allow cheyandi.", true);
        const reg = await navigator.serviceWorker.ready, key = raw(D.push), had = x?.options.applicationServerKey && new Uint8Array(x.options.applicationServerKey);
        if (x && !(had && had.length === key.length && had.every((v, i) => v === key[i]))) { await x.unsubscribe(); x = null; }
        x ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      const j = x.toJSON(); await api("admin/push", { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, test: true });
      D.pushIds.push(await hexOf(j.endpoint)); bell("Test notification pampam. Phone paina chudandi.");
    } catch (e) { bell(e.message || "Malli try cheyandi.", true); }
  }));
}
function bankBox() {
  const k = D.bank, w = k.last && new Date(k.last.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  const st = !k.url ? "" : !k.on ? `<p class="warn">Ippudu OFF. Prathi UTR meere check cheyali.</p>` : k.ok ? `<p class="good">Pani chestundi. Correct UTR ayithe videos tane open avutayi, meeku email vastundi. Tappu UTR ki email raadu.</p>` : k.last ? `<p class="warn">Bank SMS vachindi kaani andulo UTR number ledu. Anduke inka prathi UTR meere check cheyali.</p>` : `<p class="warn">Inka bank SMS raaledu. Kinda steps chesi, mee UPI ID ki vere phone nunchi ₹1 pampi chudandi.</p>`;
  return `<details id="bk" class="box"${k.url && !k.ok ? " open" : ""}><summary>UTR tane check avvali${k.url && k.on && k.ok ? " (ON)" : ""}</summary>${st}${k.last ? `<p><small>Chivari bank SMS: ${w}${k.last.amount ? ", " + rs(k.last.amount) : ""}</small></p>` : ""}
  ${!k.url ? `<p>Mee Android phone ki vache bank SMS lo UTR untundi. Aa SMS ee website ki vasthe, customer UTR nijama kaada ventane telustundi.</p>` : `<ol class="steps"><li><span>Bank SMS vache Android phone lo <a href="https://f-droid.org/packages/tech.bogomolov.incomingsmsgateway/" target="_blank" rel="noopener">SMS to URL Forwarder</a> (free) install cheyandi, SMS permission ivvandi.</span></li><li>App lo + nokki, Sender daggara mee bank SMS pampe peru rayandi (udaharana: VM-HDFCBK). * pettakandi, OTP lu kuda vellipotayi.</li><li>URL daggara ee link paste cheyandi.</li><li>Phone settings lo aa app ki Battery: Unrestricted pettandi.</li></ol><p class="code" style="font-size:14px;overflow-wrap:anywhere;letter-spacing:0">${esc(k.url)}</p><p class="hint">Ee link evariki ivvakandi.</p><button class="go" id="bkc" type="button">Link copy cheyandi</button>`}
  <form id="bkt"><label>Mee bank SMS ni check cheyandi<small>Paatha "credited" SMS okati ikkada paste cheyandi. Idi save avvadu.</small><textarea name="text" rows="3" required></textarea></label>${MSG}<button class="go">SMS check cheyandi</button></form>
  <p class="msg" id="bkm" role="status"></p><div class="acts" style="display:flex;flex-wrap:wrap;gap:12px 24px;margin-top:16px">${!k.url ? `<button class="go" data-bk="new">Start cheyandi</button>` : `<button class="lnk" data-bk="${k.on ? "off" : "on"}">${k.on ? "OFF cheyandi" : "ON cheyandi"}</button><button class="lnk del" data-bk="new">Kotha link teesukondi</button>`}</div></details>`;
}
function bankSet() {
  if (!$("#bk")) return;
  document.querySelectorAll("[data-bk]").forEach((b) => (b.onclick = async () => {
    if (b.dataset.bk === "new" && D.bank.url && !confirm("Paatha link pani cheyadu, app lo kothadi pettali. Marchala?")) return;
    b.disabled = true; try { await api("admin/bank", { act: b.dataset.bk }); await start(); $("#bk").open = true; $("#bk").scrollIntoView(); } catch (e) { const m = $("#bkm"); m.className = "msg err"; m.textContent = e.message; b.disabled = false; }
  }));
  if ($("#bkc")) $("#bkc").onclick = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(D.bank.url); b.textContent = "Copy ayyindi"; } catch { getSelection().selectAllChildren($("#bk .code")); } };
  form($("#bkt"), async (d) => { const r = await api("admin/bank", { act: "test", text: d.get("text") }); if (r.utr) return `Pani chestundi: ${rs(r.amount)}, UTR ${r.utr}.`; throw new Error(r.why === "utr" ? `${rs(r.amount)} vachinattu undi, kaani 12 ankela UTR ledu. Ee bank SMS tho auto check avvadu.` : "Idi dabbu vachina (credited) SMS la ledu."); });
}

function editSeason(v) {
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>${v ? esc(v.title) : "Kotha season"}</h2><form>
   <label>Season peru<input name="title" maxlength="100" required value="${esc(v ? v.title : "Season " + (D.seasons.length + 1))}"></label>
   <div class="row"><label>Original price ₹<input name="mrp" type="number" inputmode="numeric" min="1" step="1" required value="${v?.mrp ?? ""}"></label><label>Offer price ₹<input name="price" type="number" inputmode="numeric" min="1" step="1" required value="${v?.price ?? ""}"></label></div>
   <p class="preview price" aria-live="polite"></p>
   <label>Ee season lo em nerchukuntaru?<textarea name="desc" rows="3" maxlength="3000">${esc(v?.desc)}</textarea></label>
   <label>Validity, enni nelalu<small>Customer konna roju nunchi lekka. 0 pedithe eppatiki chudavachu. Marchithe, tarvata kone vallaki matrame vartistundi.</small><input name="months" type="number" inputmode="numeric" min="0" max="60" step="1" value="${v ? v.months || 0 : 6}"></label>
   <label>Offer chivari date<small>Aa roju tarvata dhara daanantata ade original price ki marutundi. Khaaliga vadilesthe offer eppudu untundi.</small><input name="ends" type="date" value="${esc(v?.ends)}"></label>
   <label>Inka enni seats?<small>Nijamaina limit: okkaru konagane okati taggutundi, website lo migilinavi kanipistayi. Limit vaddante khaaliga vadileyandi.</small><input name="seats" type="number" inputmode="numeric" min="0" max="100000" step="1" value="${v?.seats ? v.left : ""}"></label>
   <label>Seats ayipoyaka<select name="seatStop"><option value="">Dhara original price ki perugutundi</option><option value="1" ${v?.seatStop ? "selected" : ""}>Ammakam aagipotundi</option></select></label>
   ${v?.img ? `<img class="cover" src="${esc(v.img)}" alt="">` : ""}<label>Season photo<small>Avasaram aithe ne.</small><input name="photo" type="file" accept="image/*"></label>${v?.img ? `<label class="chk"><input name="nophoto" type="checkbox">Photo teeseyandi</label>` : ""}
   <label class="chk"><input name="live" type="checkbox" ${!v || v.live ? "checked" : ""}>Website lo chupinchandi</label>
   ${MSG}<button class="go">Save cheyandi</button></form>${v ? `<button class="lnk" id="del">Ee season delete cheyandi</button><p class="msg" id="lm"></p>` : ""}</div>`;
  scrollTo(0, 0);
  const f = $("form"), upd = () => { const a = +f.mrp.value, b = +f.price.value; $(".preview").innerHTML = !b ? "" : a < b ? `<span class="err">Original price takkuva undi</span>` : tag({ price: b, mrp: a }); };
  f.mrp.oninput = f.price.oninput = upd; upd();
  $("#bk").onclick = () => open(null);
  form(f, async (d) => { const cover = d.get("nophoto") ? "" : await photoOf(d.get("photo")); const r = await api("admin/season", { cover, ends: d.get("ends"), id: v?.id, title: d.get("title"), mrp: +d.get("mrp"), price: +d.get("price"), desc: d.get("desc"), months: +d.get("months") || 0, live: !!d.get("live"), seats: d.get("seats") === "" ? 0 : +d.get("seats"), seatsWas: v?.seats ? v.left : undefined, seatStop: !!d.get("seatStop") }); where = v ? null : r.id; await start(); scrollTo(0, 0); });
  if (v) act("#del", async () => { if (confirm(`"${v.title}" delete cheyala?`)) { await api("admin/season-delete", { id: v.id }); where = null; await start(); } });
}

const photoOf = async (f) => (f?.size ? (await api("admin/thumb", await shrink(await createImageBitmap(f).catch(() => { throw new Error("Ee photo open avvaledu. JPG leda PNG pettandi."); })), true)).thumb : undefined);
const page = (title, html) => { $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>${title}</h2>${html}</div>`; scrollTo(0, 0); $("#bk").onclick = () => open(null); };
const saved = "Save ayyindi. Website lo maarindi.";
const refresh = async () => { D = await api("admin/data"); };

/* ---------- colours ---------- */
function editColors() {
  const P = [["Akupacha, narinja (kotha)", "#00664f", "#ff7a45", "#e6f4ec"], ["Neelam, bangaram", "#1b42dc", "#ffc21a", "#eef2ff"], ["Akupacha, nimma", "#0b6b46", "#d9f24b", "#eefaf2"], ["Oodha, pink", "#5a2bd0", "#ff8fc0", "#f5f0ff"], ["Erupu, pasupu", "#b3202e", "#ffd23c", "#fff3f0"], ["Nalupu, orange", "#1c1f2b", "#ff9a3c", "#f3f4f7"], ["Samudram, teal", "#0a5f7a", "#5fe0cf", "#ebf8fa"]], c = { ...D.site.colors };
  page("Rangulu", `<p>Okati enchukondi, leda mee sontha rangulu pettandi. Aksharalu chadavadaniki kashtam ayite, avi kasta mudurutayi.</p><div class="sws">${P.map(([n, a, b, g], i) => `<button data-p="${i}"><i style="background:linear-gradient(90deg,${a} 55%,${b} 55% 80%,${g} 80%)"></i>${n}</button>`).join("")}</div><form>
   <div class="cols3"><label>Main rangu<input type="color" name="main"></label><label>Button rangu<input type="color" name="btn"></label><label>Background<input type="color" name="bg"></label></div>
   <div class="pv" id="pv"><div class="pvt"><b>${esc(D.site.name)}</b><span class="now">₹299</span><span class="go">Button ila untundi</span></div><div class="pvb"><h3>Heading</h3><p>Text ila kanipistundi. <a>Link ila untundi</a></p></div></div>
   ${MSG}<button class="go">Rangulu save cheyandi</button></form>`);
  const f = $("form"), show = () => { for (const k in c) f[k].value = c[k]; window.THEME(c, $("#pv")); };
  f.oninput = () => { for (const k in c) c[k] = f[k].value; show(); };
  document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => { [, c.main, c.btn, c.bg] = P[b.dataset.p]; show(); })); show();
  form(f, async () => { await api("admin/design", { colors: c }); D.site.colors = { ...c }; return saved; });
}

/* ---------- sections: order, hide, and the owner's own ---------- */
const PN = { examples: "Example videos", seasons: "Seasons", how: "Ela konali", faq: "Prashnalu" };
const bare = (p) => { const { img, ...x } = p; return x; };
const saveParts = async (parts) => { await api("admin/design", { parts: parts.map(bare) }); await refresh(); };
function editParts() {
  const a = D.site.parts;
  page("Sections", `<p>Home page lo ee order lo kanipistayi.</p>${a.map((p, i) => `<div class="card"><b>${esc(PN[p.id] || p.h || p.p?.slice(0, 40) || "Naa section")}</b><div><span class="st ${p.on ? "on" : "no"}">${p.on ? "Website lo undi" : "Daachi undi"}</span></div><div class="acts">${i ? `<button class="lnk" data-u="${i}">Paiki</button>` : ""}${i < a.length - 1 ? `<button class="lnk" data-u="${i + 1}">Kindaki</button>` : ""}${p.id === "seasons" ? "" : `<button class="lnk" data-h="${i}">${p.on ? "Daachandi" : "Chupinchandi"}</button>`}${PN[p.id] ? "" : `<button class="lnk" data-e="${i}">Edit</button><button class="lnk" data-x="${i}">Delete</button>`}</div></div>`).join("")}<button class="go" id="np">Naa sontha section pettandi</button><p class="msg" id="lm" role="status"></p>`);
  const go = (q, fn) => act(q, async (b) => { const L = [...a]; if (fn(L, +Object.values(b.dataset)[0]) === false) return; await saveParts(L); editParts(); });
  go("[data-u]", (L, i) => { [L[i - 1], L[i]] = [L[i], L[i - 1]]; }); go("[data-h]", (L, i) => { L[i] = { ...L[i], on: !L[i].on }; });
  go("[data-x]", (L, i) => (confirm("Ee section delete cheyala?") ? void L.splice(i, 1) : false));
  document.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => editPart(+b.dataset.e))); $("#np").onclick = () => editPart(-1);
}
function editPart(i) {
  const p = D.site.parts[i] || { on: true };
  page(i < 0 ? "Kotha section" : "Section edit", `<p class="hint">Udaharana: mee gurinchi, customers cheppinavi, kotha varthalu.</p><form>
   <label>Heading (Telugu)<input name="h" maxlength="150" value="${esc(p.h)}"></label><label>Heading (English)<input name="hEn" maxlength="150" value="${esc(p.hEn)}"></label>
   <label>Text (Telugu)<textarea name="p" rows="4">${esc(p.p)}</textarea></label><label>Text (English)<textarea name="pEn" rows="4">${esc(p.pEn)}</textarea></label>
   ${p.img ? `<img class="cover" src="${esc(p.img)}" alt=""><label class="chk"><input name="nophoto" type="checkbox">Photo teeseyandi</label>` : ""}<label>Photo<input name="photo" type="file" accept="image/*"></label>
   <label>Leda YouTube video link<input name="yt" value="${p.yt ? "https://youtu.be/" + esc(p.yt) : ""}"></label>
   <label>Button peru (Telugu)<input name="btn" maxlength="80" value="${esc(p.btn)}"></label><label>Button peru (English)<input name="btnEn" maxlength="80" value="${esc(p.btnEn)}"></label><label>Button link<small>https://... leda seasons ki vellali ante #seasons</small><input name="url" autocapitalize="off" value="${esc(p.url)}"></label>
   ${MSG}<button class="go">Save cheyandi</button></form>`);
  $("#bk").onclick = editParts;
  form($("form"), async (d) => { const o = Object.fromEntries(d), x = { ...bare(p), ...o, photo: d.get("nophoto") ? "" : (await photoOf(d.get("photo"))) || p.photo || "" }; delete x.nophoto; const L = [...D.site.parts]; i < 0 ? L.push(x) : (L[i] = x); await saveParts(L); editParts(); });
}

/* ---------- offer line and WhatsApp ---------- */
function editExtra() {
  const b = D.site.banner;
  page("Offer photo, offer line, WhatsApp", `<form><h3>Offer</h3><label class="chk"><input name="on" type="checkbox" ${b.on ? "checked" : ""}>Website paina chupinchandi</label>
   <img id="op" src="${esc(b.img)}" alt="" style="max-width:100%;max-height:340px;border-radius:12px;${b.img ? "" : "display:none"}"><label>Offer photo<small>Thumbnail leda poster. Adda photo (16:9) leda square aithe baguntundi. Photo okkate pettina chalu.</small><input name="photo" type="file" accept="image/*"></label>${b.img ? `<label class="chk"><input name="nophoto" type="checkbox">Photo teeseyandi</label>` : ""}
   <label>Offer line, Telugu<small>Avasaram aithe ne.</small><input name="te" maxlength="200" value="${esc(b.te)}" placeholder="Pandaga offer: Season 1 ₹299 ke"></label><label>Offer line, English<input name="en" maxlength="200" value="${esc(b.en)}"></label><label>Nokkithe ekkadiki vellali<small>https://... leda #seasons. Khaaliga unte, photo nokkithe kone page open avutundi.</small><input name="url" autocapitalize="off" value="${esc(b.url)}"></label>
   <h3>WhatsApp button</h3><label>Mee WhatsApp number<small>Andariki kanipistundi. Khaaliga unte button undadu.</small><input name="wa" type="tel" value="${esc(D.site.wa)}" placeholder="91XXXXXXXXXX"></label>${MSG}<button class="go">Save cheyandi</button></form>`);
  form($("form"), async (d) => { const off = d.get("nophoto") && !d.get("photo")?.size; if (d.get("on") && !d.get("te") && !d.get("en") && !d.get("photo")?.size && (off || !b.img)) throw new Error("Photo pettandi leda offer line rayandi."); const photo = off ? "" : await photoOf(d.get("photo")); await api("admin/design", { banner: { photo, on: !!d.get("on"), te: d.get("te"), en: d.get("en"), url: d.get("url") }, wa: d.get("wa") }); await refresh(); editExtra(); const m = $("form .msg"); m.className = "msg good"; m.textContent = saved || "Save ayyindi."; m.scrollIntoView({ block: "center" }); });
  $("[name=photo]").onchange = (e) => { const f = e.target.files[0], i = $("#op"); if (f) { i.src = URL.createObjectURL(f); i.style.display = ""; } };
}

/* ---------- coupons ---------- */
function editCoupons(c) {
  page("Coupon codes", `${D.coupons.map((x) => `<div class="card"><b>${esc(x.code)}</b><div>${x.pct}% taggimpu, ${esc(D.seasons.find((s) => s.id === x.season)?.title || "anni seasons")}${x.ends ? `, ${esc(x.ends)} varaku` : ""}</div><div>${x.used}${x.max ? "/" + x.max : ""} mandi vaadaru, <span class="st ${x.on ? "on" : "no"}">${x.on ? "Pani chestundi" : "Aapi undi"}</span></div><div class="acts"><button class="lnk" data-t="${x.code}">${x.on ? "Aapandi" : "Malli on cheyandi"}</button><button class="lnk" data-x="${x.code}">Delete</button></div></div>`).join("")}<p class="msg" id="lm" role="status"></p>
   <form><h3>Kotha coupon</h3><label>Code<input name="code" required maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="LOKI20" style="text-transform:uppercase"></label><div class="row"><label>Taggimpu %<input name="pct" type="number" min="1" max="99" required inputmode="numeric"></label><label>Entha mandiki<input name="max" type="number" min="0" inputmode="numeric" placeholder="Limit ledu"></label></div>
   <label>Season<select name="season"><option value="">Anni seasons</option>${D.seasons.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join("")}</select></label><label>Chivari date<input name="ends" type="date"></label>${MSG}<button class="go">Coupon create cheyandi</button></form>`);
  const again = async () => { await refresh(); editCoupons(); };
  act("[data-t]", async (b) => { const x = D.coupons.find((y) => y.code === b.dataset.t); await api("admin/coupon", { ...x, on: !x.on }); await again(); });
  act("[data-x]", async (b) => { if (confirm(`${b.dataset.x} delete cheyala?`)) { await api("admin/coupon-delete", { code: b.dataset.x }); await again(); } });
  form($("form"), async (d) => { const o = Object.fromEntries(d); if (D.coupons.some((x) => x.code === o.code.trim().toUpperCase())) throw new Error("Ee code already undi."); await api("admin/coupon", { ...o, pct: +o.pct, max: +o.max || 0, on: true }); await again(); });
}

/* ---------- name, logo, links, top video ---------- */
function editLook() {
  const s = D.site, vids = inGroup("examples").filter((v) => v.ready && !v.yt && !v.ig);
  const row = (l = { label: "", url: "" }) => `<div class="lk"><input aria-label="Link peru" placeholder="YouTube" value="${esc(l.label)}"><input aria-label="Link address" type="url" placeholder="https://..." value="${esc(l.url)}"><button type="button" aria-label="Link teeseyandi">&times;</button></div>`;
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Peru, logo, links, paina video</h2><form>
   <label>Website peru<input name="name" maxlength="60" required value="${esc(s.name)}"></label>
   <div class="logo"><img src="${esc(s.logo)}" alt=""><label>Logo maarchandi<input name="logo" type="file" accept="image/*"></label></div>
   <h3>Links</h3><p class="hint">YouTube, Instagram, WhatsApp, Telegram, edaina. Website lo rendu chotla kanipistayi.</p><div id="lks" class="box">${s.links.map(row).join("")}</div><button class="lnk" type="button" id="al">Inko link add cheyandi</button>
   <label>Paina kanipinche video<small>Mee video kavali ante, mundu Example videos lo phone nunchi upload cheyandi.</small><select name="hero"><option value="">3D bhoomi, chandrudu (ippudu undedi)</option>${vids.map((v) => `<option value="${v.id}" ${s.hero === v.id ? "selected" : ""}>${esc(v.title)}</option>`).join("")}</select></label>
   ${MSG}<button class="go">Save cheyandi</button></form></div>`;
  scrollTo(0, 0); $("#bk").onclick = () => open(null);
  $("#al").onclick = () => { $("#lks").insertAdjacentHTML("beforeend", row()); $("#lks .lk:last-child input").focus(); };
  $("#lks").onclick = (e) => { if (e.target.tagName === "BUTTON") e.target.parentElement.remove(); };
  form($("form"), async (d) => {
    const f = d.get("logo"), body = { name: d.get("name"), hero: d.get("hero"), links: [...document.querySelectorAll(".lk")].map((r) => { const [a, b] = r.querySelectorAll("input"); return { label: a.value, url: b.value }; }) };
    if (f?.size) body.logo = (await api("admin/thumb", await shrink(await createImageBitmap(f).catch(() => { throw new Error("Ee photo open avvaledu. JPG leda PNG pettandi."); })), true)).thumb;
    await api("admin/site", body); D = await api("admin/data"); editLook(); const m = $("form .msg"); m.className = "msg good"; m.textContent = "Save ayyindi. Website lo maarindi.";
  });
}
/* ---------- every word, in both languages ---------- */
function editWords() {
  const { te, en } = window.TEXT, W = { te: { ...D.words.te }, en: { ...D.words.en } };
  const box = (l, k, n) => `<label>${n}<textarea rows="1" data-l="${l}" data-k="${k}" placeholder="Khaali">${esc(W[l][k] ?? window.TEXT[l][k])}</textarea></label>`;
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Prathi maata</h2><p>Kavalsina maata marchi, kinda Save nokkandi. <b>{0}</b> unna chota dhara, email leda number vastundi, daanni teeseyakandi. Oka maata kanipinchakudadu ante <b>-</b> pettandi. Khaaliga vadilesthe patha maata vastundi.</p>
   <label>Maata vethakandi<input type="search" id="q" placeholder="Season"></label></div><form>${window.TEXT_GROUPS.map(([g, K], i) => `<details ${i ? "" : "open"}><summary>${esc(g)}</summary>${K.map((k) => `<div class="two">${box("te", k, "Telugu")}${box("en", k, "English")}</div>`).join("")}</details>`).join("")}<div class="save">${MSG}<button class="go">Maatalu save cheyandi</button></div></form>`;
  scrollTo(0, 0); let dirty = false;
  $("form").oninput = () => (dirty = true);
  $("#bk").onclick = () => { if (!dirty || confirm("Save cheyaledu. Venakki vellala?")) open(null); };
  $("#q").oninput = (e) => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll("form details").forEach((d, i) => { let n = 0; d.querySelectorAll(".two").forEach((r) => { const hit = !q || [...r.querySelectorAll("textarea")].some((t) => t.value.toLowerCase().includes(q)); r.hidden = !hit; n += hit; }); d.hidden = !n; d.open = q ? true : !i; }); };
  form($("form"), async () => {
    const out = { te: {}, en: {} };
    for (const t of document.querySelectorAll("[data-k]")) {
      const { l, k } = t.dataset, v = t.value.trim(), base = window.TEXT[l][k];
      if (v && v !== base) { if (base.includes("{0}") && v !== "-" && !v.includes("{0}")) { t.closest("details").open = true; t.focus(); throw new Error(`Ikkada {0} undali: "${base}"`); } out[l][k] = v; }
    }
    await api("admin/words", out); D.words = out; dirty = false; return "Save ayyindi. Website lo maarindi.";
  });
}

/* ---------- the videos of one season, or the examples ---------- */
const drafts = {};   // answers half written, kept while the list redraws
function asks(note = "") {
  const vid = (o) => D.videos.find((v) => v.id === o.video), hm = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Doubts</h2><p>Mee answer "Admin" peru tho kanipistundi. Customer ki email kuda velthundi. "Andariki chupinchandi" tick unte doubt, customer peru, answer website lo andariki kanipistayi. Email kanipinchadu.</p><button class="lnk" id="cr2">Kothavi chudandi</button><p class="msg good" id="lm" role="status">${esc(note)}</p></div>${D.asks.map((o) => `<div class="box dbt" data-k="${o.key}"><b>${esc(o.name)}</b> <span class="st ${o.open ? "no" : "on"}">${o.open ? "Answer ivvali" : o.pub ? "Website lo undi" : "Customer ki matrame"}</span><br><small>${esc(o.email)}<br>${esc([D.seasons.find((s) => s.id === o.season)?.title, vid(o)?.title, vid(o) && o.t > 5 && hm(o.t)].filter(Boolean).join(", "))}, ${new Date(o.last).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small>${o.msgs.map((m) => `<div class="bub ${m.by === "o" ? "ad" : ""}"><b>${m.by === "o" ? "Admin" : esc(o.name)}</b><p>${esc(m.text)}</p></div>`).join("")}<form><label>${o.open ? "Mee answer" : "Inko message"}<textarea name="text" rows="3" maxlength="3000" required>${esc(drafts[o.key])}</textarea></label><label class="chk"><input type="checkbox" name="pub" ${o.pub || !o.msgs.some((m) => m.by === "o") ? "checked" : ""}>Andariki chupinchandi</label>${MSG}<button class="go">Answer pampandi</button></form><button class="lnk del">Delete</button></div>`).join("") || `<div class="box"><p>Inka doubts raaledu. Vasthe mee Gmail ki kuda email vastundi.</p></div>`}`;
  $("#bk").onclick = () => open(null); $("#cr2").onclick = start;
  document.querySelectorAll(".dbt").forEach((x) => {
    const o = D.asks.find((y) => y.key === x.dataset.k), f = $("form", x), tx = $("textarea", x), pb = $("[name=pub]", x);
    tx.oninput = () => { drafts[o.key] = tx.value; };
    form(f, async () => { const r = await api("admin/doubt", { key: o.key, text: tx.value, pub: pb.checked, last: o.last }); delete drafts[o.key]; D = await api("admin/data"); asks(r.mailed ? "Answer vellindi." : "Answer website lo pettam, kaani customer ki email vellaledu."); scrollTo(0, 0); });
    pb.onchange = async () => { if (!o.msgs.some((m) => m.by === "o")) return; const m = $(".msg", f); try { await api("admin/doubt", { key: o.key, pub: pb.checked }); o.pub = pb.checked; m.className = "msg good"; m.textContent = o.pub ? "Andariki kanipistundi." : "Customer ki matrame kanipistundi."; } catch (e) { pb.checked = o.pub; m.className = "msg err"; m.textContent = e.message; } };
    $(".del", x).onclick = async () => { if (!confirm("Ee doubt motham teeseyala?")) return; try { await api("admin/doubt", { key: o.key, del: true }); D = await api("admin/data"); asks("Teesesaru."); } catch (e) { alert(e.message); } };
  });
}
function group(id) {
  const ex = id === "examples", s = D.seasons.find((x) => x.id === id), a = inGroup(id);
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>${ex ? "Example videos" : esc(s.title)}</h2>${ex ? "<p>Ivi andariki free. Mee manchi videos pettandi.</p>" : `<p class="price">${tag(s)}</p>`}
  ${ex ? `<form id="fy"><label>YouTube, Instagram video links<small>Okko line lo okko link. Okesari 50 varaku. Upload avasaram ledu, idi easy.</small><textarea name="links" rows="4" placeholder="https://youtube.com/shorts/..." required></textarea></label>${MSG}<button class="go">Links add cheyandi</button></form><p><b>Leda phone nunchi upload cheyandi:</b></p>` : ""}
  <label class="pick">${ex ? "Videos enchukondi" : "Kotha videos add cheyandi"}<small>Okesari chala videos enchukovachu. MP4 best.</small><input id="files" type="file" accept="video/*" multiple></label>
  <div id="up" hidden><progress max="1" value="0"></progress><p class="msg" id="um" role="status"></p></div><p class="msg" id="lm" role="status"></p></div>
  <div class="box">${a.map((v, i) => `<div class="item"><span class="pic">${v.yt && !v.thumb ? `<img src="https://i.ytimg.com/vi/${esc(v.yt)}/hqdefault.jpg" alt="">` : v.thumb ? `<img src="${esc(v.thumb)}" alt="">` : ""}</span><div><b>${i + 1}. ${esc(v.title)}</b><div><span class="st ${v.ready ? "on" : "no"}">${v.ready ? (ex || s.live ? "Website lo undi" : "Meeru ee season ni daacharu") : v.size || v.yt || v.ig ? "Daachi undi" : "Video inka ledu"}</span>${!ex && v.free ? ", free sample" : ""}${v.yt ? ", YouTube" : v.ig ? ", Instagram" : ""}</div><div class="acts"><button class="lnk" data-ed="${v.id}">${v.size || v.yt || v.ig ? "Edit" : "Video pettandi"}</button>${i ? `<button class="lnk" data-up="${i}">Paiki</button>` : ""}${!ex && v.size ? `<button class="lnk del" data-cl="${v.id}">Video teeseyandi</button>` : ""}<button class="lnk del" data-rm="${v.id}">${ex ? "Delete" : "Lesson delete"}</button></div></div></div>`).join("") || "<p>Inka videos levu. Paina enchukondi.</p>"}</div>`;
  $("#bk").onclick = () => { if (!busy || confirm("Upload aagipothundi. Venakki vellala?")) { busy = false; open(null); } };
  if (ex) form($("#fy"), async (d) => { const r = await api("admin/links", { links: d.get("links") }); await start(); const m = $("#fy .msg"); m.className = "msg good"; m.textContent = `${r.added} videos add ayyayi.${r.skipped ? ` ${r.skipped} already unnayi.` : ""}`; });
  act("[data-ed]", (b) => { if (!busy) editVideo(D.videos.find((v) => v.id === b.dataset.ed)); });
  act("[data-up]", async (b) => { if (busy) return; await api("admin/order", { season: id, ids: swap(a, +b.dataset.up) }); await start(); });
  act("[data-cl]", async (b) => { if (busy) return; const v = D.videos.find((x) => x.id === b.dataset.cl); if (confirm(`"${v.title}" lo video ni teeseyala? Lesson peru untundi, kotha video pettavachu. Ee video malli raadu.`)) { await api("admin/video-clear", { id: v.id }); await start(); const m = $("#lm"); m.className = "msg good"; m.textContent = `"${v.title}" video teesesam. Kotha video pettandi.`; } });
  act("[data-rm]", async (b) => { if (busy) return; const v = D.videos.find((x) => x.id === b.dataset.rm); if (confirm(`"${v.title}" ni website nunchi delete cheyala? Malli raadu.`)) { await api("admin/delete", { id: v.id }); await start(); } });
  $("#files").onchange = async (e) => {
    const files = [...e.target.files], m = $("#um"), p = $("progress"), bad = []; if (!files.length || busy) return;
    e.target.disabled = true; $("#up").hidden = false; let ok = 0;
    for (const [i, f] of files.entries()) {
      if (inGroup(id).some((v) => v.size === f.size)) { bad.push(`${f.name}: ee video already undi.`); continue; }
      const say = (t, k) => { m.className = "msg"; m.textContent = `${i + 1}/${files.length}: ${f.name}. ${t}`; p.value = (i + k) / files.length; };
      try {
        const u = await upload(f, say);
        await api("admin/video", { season: id, title: niceName(f.name, `${ex ? "Example" : "Lesson"} ${a.length + ok + 1}`), live: true, free: ex, file: u.file, thumb: u.thumb }); ok++;
      } catch (x) { if (x.stop) return; bad.push(`${f.name}: ${x.message}`); }
    }
    await start(); const q = $("#lm"); q.className = bad.length ? "msg err" : "msg good"; q.textContent = `${ok} videos upload ayyayi.${bad.length ? " Kaanivi: " + bad.join(" ") : " Perlu maarchadaniki Edit nokkandi."}`;
  };
}
// Phone file names such as 1000143748 or VID_20261223 say nothing to customers.
const niceName = (n, other) => { const t = n.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim(); return /\p{L}{3}/u.test(t.replace(/^(vid|video|img|mov|wa|whatsapp|screen ?recording|inshot|lv|capcut)\b/i, "")) ? t.slice(0, 150) : other; };
const leave = (to) => () => { if (!busy || confirm("Upload aagipothundi. Venakki vellala?")) { busy = false; open(to); } };
const size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + " KB" : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + " MB" : (n / 1e9).toFixed(2) + " GB");
// Zip files and website links of one season; the server gives them only to its buyers.
function resources(s) {
  const a = D.res.filter((x) => x.season === s.id);
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>${esc(s.title)}: files, links</h2><p>Ee season konnavallaki matrame kanipistayi. Migatha vallaki ivi unnayani kuda teliyadu.</p>
  <label class="pick">ZIP leda vere files upload cheyandi<small>Okesari chala enchukovachu. Inka ${size(Math.max(0, D.room))} jaaga undi.</small><input id="files" type="file" multiple></label>
  <div id="up" hidden><progress max="1" value="0"></progress><p class="msg" id="um" role="status"></p></div><p class="msg" id="lm" role="status"></p>
  <form id="fl"><h3>Website link add cheyandi</h3><label>Peru<input name="title" maxlength="150" required placeholder="Blender download"></label><label>Link<input name="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="2000" required placeholder="https://"></label><label>Chinna note<small>Avasaram aithe ne.</small><input name="desc" maxlength="500"></label>${MSG}<button class="go">Link add cheyandi</button></form></div>
  <div class="box">${a.map((x, i) => `<div class="card"><b>${esc(x.title)}</b>${x.desc ? `<div>${esc(x.desc)}</div>` : ""}<small style="display:block;overflow-wrap:anywhere">${x.url ? esc(x.url) : `${esc(x.type)}, ${size(x.size)}`}</small><div class="acts"><a class="lnk" ${x.url ? `href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"` : `href="/api/file/${x.id}" download`}>${x.url ? "Open" : "Download"}</a><button class="lnk" data-re="${x.id}">Edit</button>${i ? `<button class="lnk" data-ru="${i}">Paiki</button>` : ""}<button class="lnk del" data-rd="${x.id}">Delete</button></div></div>`).join("") || "<p>Inka emi levu.</p>"}</div>`;
  $("#bk").onclick = leave(null);
  form($("#fl"), async (d) => { if (busy) throw new Error("Upload ayyaka link add cheyandi."); await api("admin/res", { season: s.id, ...Object.fromEntries(d) }); await start(); const m = $("#lm"); m.className = "msg good"; m.textContent = "Link add ayyindi. Konnavallaki kanipistundi."; });
  act("[data-ru]", async (b) => { if (busy) return; await api("admin/order", { kind: "res", season: s.id, ids: swap(a, +b.dataset.ru) }); await start(); });
  act("[data-rd]", async (b) => { if (busy) return; const x = a.find((y) => y.id === b.dataset.rd); if (confirm(`"${x.title}" ni delete cheyala? Malli raadu.`)) { await api("admin/res", { id: x.id, del: true }); await start(); } });
  act("[data-re]", (b) => {
    if (busy) return; const x = a.find((y) => y.id === b.dataset.re);
    $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Edit</h2><form><label>Peru<input name="title" maxlength="150" required value="${esc(x.title)}"></label>${x.url ? `<label>Link<input name="url" inputmode="url" autocapitalize="off" maxlength="2000" required value="${esc(x.url)}"></label>` : ""}<label>Chinna note<input name="desc" maxlength="500" value="${esc(x.desc)}"></label>${MSG}<button class="go">Save cheyandi</button></form></div>`; scrollTo(0, 0);
    $("#bk").onclick = leave(where); form($("form"), async (d) => { await api("admin/res", { id: x.id, ...Object.fromEntries(d) }); await start(); });
  });
  $("#files").onchange = async (e) => {
    const fs = [...e.target.files], m = $("#um"), p = $("progress"), bad = []; if (!fs.length || busy) return;
    e.target.disabled = true; $("#up").hidden = false; let ok = 0, left = D.room;
    for (const [i, f] of fs.entries()) {
      if (!f.size) { bad.push(`${f.name}: file khaaliga undi.`); continue; }
      if (f.size > left) { bad.push(`${f.name}: jaaga saripodu (${size(f.size)}). Google Drive lo petti link add cheyandi.`); continue; }
      try { const u = await upload(f, (t, k) => { m.className = "msg"; m.textContent = `${i + 1}/${fs.length}: ${f.name}. ${t}`; p.value = (i + k) / fs.length; }, true); await api("admin/res", { season: s.id, title: niceName(f.name, `File ${a.length + ok + 1}`), file: { ...u.file, name: f.name } }); ok++; left -= f.size; }
      catch (x) { if (x.stop) return; bad.push(`${f.name}: ${x.message}`); }
    }
    await start(); const q = $("#lm"); q.className = bad.length ? "msg err" : "msg good"; q.textContent = `${ok} files upload ayyayi.${bad.length ? " Kaanivi: " + bad.join(" ") : " Konnavallaki kanipistayi."}`;
  };
}
async function upload(file, say, plain) {
  say("Chustunna...", 0);
  const meta = plain ? {} : await probe(file); let lock; try { lock = await navigator.wakeLock?.request("screen"); } catch {}
  const thumb = meta.shot ? (await api("admin/thumb", meta.shot, true)).thumb : "";
  const up = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join(""), n = Math.ceil(file.size / D.partSize);
  let i = 0, ok = 0; busy = true;
  const work = async () => {
    while (i < n && busy) {
      const k = i++, part = file.slice(k * D.partSize, (k + 1) * D.partSize);
      for (let t = 0; ; t++) try { await api(`admin/part?up=${up}&n=${k}`, part, true); break; } catch (e) { if (t >= 5 || !busy) throw e; await new Promise((r) => setTimeout(r, 1500 * 2 ** t)); }
      ok++; if (busy) say(`${Math.floor((ok / n) * 100)}%. Ee page muyyakandi.`, ok / n);
    }
  };
  try { await Promise.all([work(), work(), work()]); if (!busy) throw Object.assign(new Error("Aagindi"), { stop: true }); }
  finally { busy = false; lock?.release().catch(() => {}); }
  return { thumb, file: { up, size: file.size, mime: file.type && file.type !== "video/quicktime" ? file.type : "video/mp4", duration: meta.duration || 0 } };
}
function editVideo(v) {
  const ex = v.season === "examples";
  $("#app").innerHTML = `<div class="box"><button class="lnk" id="bk">Venakki</button><h2>Video edit</h2><form>
   <label>Title<input name="title" maxlength="150" required value="${esc(v.title)}"></label>
   ${ex ? "" : `<label>Ee video lo em untundi?<textarea name="desc" rows="3" maxlength="3000">${esc(v.desc)}</textarea></label>`}
   ${v.yt || v.ig ? "" : `<label>Ekkada undali<select name="season"><option value="examples">Example videos (free)</option>${D.seasons.map((s) => `<option value="${s.id}" ${s.id === v.season ? "selected" : ""}>${esc(s.title)}</option>`).join("")}</select></label>`}
   ${v.yt || v.ig ? "" : `<label>${v.size ? "Video maarchandi" : "Video file"}<small>${v.size ? "Avasaram aithe ne." : "Phone nunchi MP4 enchukondi."}</small><input name="file" type="file" accept="video/*"></label>`}<label>Thumbnail photo<small>${v.ig ? "Instagram video ki photo meere pettali." : "Avasaram aithe ne."}</small><input name="photo" type="file" accept="image/*"></label>
   ${ex ? "" : `<label class="chk"><input name="free" type="checkbox" ${v.free ? "checked" : ""}>Free sample (kattakunda chudavachu)</label>`}
   <label class="chk"><input name="live" type="checkbox" ${v.live ? "checked" : ""}>Website lo chupinchandi</label>
   <progress max="1" value="0" hidden></progress>${MSG}<button class="go">Save cheyandi</button></form></div>`;
  scrollTo(0, 0);
  const f = $("form");
  $("#bk").onclick = () => { if (!busy || confirm("Upload aagipothundi. Venakki vellala?")) { busy = false; open(v.season); } };
  form(f, async (d, m) => {
    const body = { id: v.id, season: d.get("season") || v.season, title: d.get("title"), desc: d.get("desc") ?? v.desc, free: ex || !!d.get("free"), live: !!d.get("live") }, file = f.file?.files[0], photo = f.photo?.files[0];
    if (file) { const p = $("progress"); p.hidden = false; try { Object.assign(body, await upload(file, (t, k) => { m.textContent = t; p.value = k; })); } catch (e) { if (e.stop) return; throw e; } }
    if (photo) body.thumb = (await api("admin/thumb", await shrink(await createImageBitmap(photo).catch(() => { throw new Error("Ee photo open avvaledu. JPG leda PNG pettandi."); })), true)).thumb;
    await api("admin/video", body); await start(); scrollTo(0, 0);
  });
}
async function shrink(src, w = src.width, h = src.height) {
  const k = Math.min(1, 1280 / Math.max(w, h)), c = document.createElement("canvas"); c.width = w * k; c.height = h * k;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);   // white behind see-through PNGs
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.84));
}
// Reads length and one still; also catches files a browser cannot play.
function probe(file) {
  return new Promise((ok, no) => {
    const v = document.createElement("video"), u = URL.createObjectURL(file); v.muted = v.playsInline = true; v.preload = "auto";
    const end = (o) => { clearTimeout(t); URL.revokeObjectURL(u); ok(o); };
    const t = setTimeout(() => end({ duration: v.duration || 0 }), 15000);
    v.onerror = () => { clearTimeout(t); no(new Error("Ee video browser lo play avvadu. MP4 (H.264) ga export chesi pettandi.")); };
    v.onloadeddata = () => { v.currentTime = Math.min(2, v.duration / 3); };
    v.onseeked = async () => { try { end({ duration: v.duration, shot: await shrink(v, v.videoWidth, v.videoHeight) }); } catch { end({ duration: v.duration }); } };
    v.src = u;
  });
}
addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });
$("#site").onclick = () => { if (!busy) location.href = "/"; };
$("#out").onclick = async () => { await api("admin/logout", {}); start(); };
start();
