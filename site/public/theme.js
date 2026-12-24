// Turns the owner's three colours into the whole palette, and fixes any choice that would be hard to read.
window.THEME = (c, el = document.documentElement) => {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (a) => "#" + a.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, k) => hex(rgb(a).map((x, i) => x * k + rgb(b)[i] * (1 - k)));
  const lum = (h) => rgb(h).map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const con = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const until = (h, to, ok) => { for (let i = 0; i < 60 && !ok(h); i++) h = mix(h, to, 0.94); return h; };
  const blue = until(c.main, "#000000", (h) => con(h, "#ffffff") >= 6.2), ink = until(blue, "#000000", (h) => con(h, "#ffffff") >= 14.5), paper = until(c.bg, "#ffffff", (h) => con(h, blue) >= 4.7 && con(h, ink) >= 11);
  const v = { "--blue": blue, "--deep": mix(blue, "#000000", 0.62), "--lit": mix(blue, "#ffffff", 0.8), "--ink": ink, "--soft": mix(ink, "#ffffff", 0.74), "--paper": paper, "--rule": mix(blue, paper, 0.36), "--gold": c.btn, "--on": con(c.btn, ink) >= con(c.btn, "#ffffff") ? ink : "#ffffff" };
  for (const k in v) el.style.setProperty(k, v[k]);
};
