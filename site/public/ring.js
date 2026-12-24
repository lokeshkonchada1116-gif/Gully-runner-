// The turntable on the home page: the videos stand in a real 3D ring that a finger can turn.
(() => {
  const root = document.getElementById("ring"), drum = document.getElementById("drum"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let cards = [], N = 0, R = 0, a = 0, v = 0, goal = null, held = false, moved = false, seen = false, last = 0, sig = "", raf = 0;
  const place = () => {
    drum.style.transform = `translateY(${-R * 0.13}px) translateZ(${-R}px) rotateX(-7deg) rotateY(${a}deg)`;
    cards.forEach((c, i) => { c.sh.style.opacity = (1 - Math.cos(((i * 360) / N + a) * Math.PI / 180)) * 0.36; });
  };
  const size = () => {
    if (!cards.length) return;
    R = (cards[0].offsetWidth * 1.1) / 2 / Math.tan(Math.PI / N);
    cards.forEach((c, i) => (c.style.transform = `rotateY(${(i * 360) / N}deg) translateZ(${R}px)`));
    drum.style.setProperty("--d", 2 * R + cards[0].offsetWidth * 0.5 + "px"); place();
  };
  const frame = (t) => {
    raf = 0; const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (document.querySelector("dialog[open]") || document.hidden) { raf = requestAnimationFrame(frame); return; }
    if (goal !== null) { const d = goal - a; a += d * Math.min(1, dt * 7); if (Math.abs(d) < 0.1) { a = goal; goal = null; v = 0; } }
    else if (!held) { const rest = calm || root.matches(":focus-within") ? 0 : -5; v += (rest - v) * Math.min(1, dt * 1.8); a += v * dt; }
    place(); if (seen) raf = requestAnimationFrame(frame);
  };
  const run = () => { if (seen && !raf && N) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const turnTo = (x) => { goal = x; run(); };
  let x0 = 0, y0 = 0, xl = 0, tl = 0;
  root.addEventListener("pointerdown", (e) => { if (e.button || e.target.closest(".turn")) return; held = true; moved = false; goal = null; v = 0; x0 = xl = e.clientX; y0 = e.clientY; tl = e.timeStamp; });
  addEventListener("pointermove", (e) => {
    if (!held) return;
    if (!moved && Math.abs(e.clientX - x0) < 7) return;
    if (!moved) { moved = true; xl = e.clientX; try { root.setPointerCapture(e.pointerId); } catch {} }
    const d = ((e.clientX - xl) / R) * 57.3, dt = Math.max(1, e.timeStamp - tl) / 1000;
    a += d; v = v * 0.6 + (d / dt) * 0.4; v = Math.max(-240, Math.min(240, v)); xl = e.clientX; tl = e.timeStamp; run();
  });
  const drop = () => { held = false; }; addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
  root.addEventListener("click", (e) => {
    const t = e.target.closest(".turn"); if (t) { const s = 360 / N; turnTo(Math.round(a / s) * s + t.dataset.spin * s); return; }
    if (moved && e.detail) { e.stopPropagation(); e.preventDefault(); moved = false; }
  }, true);
  root.addEventListener("dragstart", (e) => e.preventDefault());
  root.addEventListener("focusin", (e) => { const i = cards.indexOf(e.target); if (i < 0 || !e.target.matches(":focus-visible")) return; const to = (-i * 360) / N; turnTo(to + 360 * Math.round((a - to) / 360)); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; root.querySelectorAll("video").forEach((x) => (seen ? x.play().catch(() => {}) : x.pause())); run(); }).observe(root);
  new ResizeObserver(size).observe(root);
  window.RING = (list, pic, esc) => {
    const key = JSON.stringify(list.map((x) => [x.id, x.thumb, x.title, x.live])); if (key === sig) return; sig = key;
    const L = []; while (list.length && L.length < 8) L.push(...list.map((x) => (L.length ? { ...x, live: false } : x)));   // a few videos still make a full ring
    N = L.length;
    drum.innerHTML = `<div class="plate"></div>` + L.map((x, i) => `<button class="stand" data-v="${esc(x.id)}" ${i < list.length ? "" : 'tabindex="-1" aria-hidden="true"'} aria-label="${esc(x.title)}">${pic(x)}<i></i></button>`).join("");
    cards = [...drum.querySelectorAll(".stand")]; cards.forEach((c) => (c.sh = c.querySelector("i"))); drum.querySelectorAll("video").forEach((x) => (x.muted = true)); size(); run();
  };
  window.RING.at = (x) => { a = x; seen = false; place(); };
})();
