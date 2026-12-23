// The hero's 3D Short, shown at five stages of being made. All motion comes from the time value.
import * as T from "three";
const rnd = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const PAL = { sea: 0x1f6fe0, deep: 0x1550c0, land: 0x3fae5a, hill: 0xd9b25f, ice: 0xf4f8ff };
export function makeScene(canvas) {
  const R = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const S = new T.Scene(), cam = new T.PerspectiveCamera(42, 9 / 16, 0.1, 200), parts = [];
  const add = (geo, opt, parent) => {
    if (geo.index) geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    const lit = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.75, ...opt }), flat = new T.MeshBasicMaterial({ color: opt.color ?? 0xffffff, vertexColors: !!opt.vertexColors });
    const m = new T.Mesh(geo, lit), w = new T.LineSegments(new T.EdgesGeometry(geo, 1), new T.LineBasicMaterial({ color: 0x9fc0ff }));
    m.add(w); parts.push({ m, lit, flat, w }); parent.add(m); return m;
  };
  const noise = (v) => Math.sin(v.x * 2.1 + 1.3) * Math.cos(v.y * 2.7 - 0.6) + Math.sin(v.z * 2.9 + v.x * 1.7) * 0.8 + Math.cos(v.y * 4.3 + v.z * 3.1) * 0.35;

  const earth = new T.Group(); S.add(earth);
  { const g = new T.IcosahedronGeometry(1.5, 7), p = g.attributes.position, col = new Float32Array(p.count * 3), v = new T.Vector3(), c = new T.Color();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const n = noise(v); v.multiplyScalar(1.5 + (n > 0.35 ? 0.05 + (n - 0.35) * 0.1 : 0)); p.setXYZ(i, v.x, v.y, v.z); }
    for (let i = 0; i < p.count; i += 3) { v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.add(new T.Vector3().fromBufferAttribute(p, i + k)); v.normalize(); const n = noise(v);
      c.setHex(Math.abs(v.y) > 0.9 ? PAL.ice : n > 1.05 ? PAL.hill : n > 0.35 ? PAL.land : n > -0.6 ? PAL.sea : PAL.deep); for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3); }
    g.setAttribute("color", new T.BufferAttribute(col, 3)); add(g, { vertexColors: true }, earth); }
  const r = rnd(11), clouds = new T.Group(); S.add(clouds);
  for (let i = 0; i < 9; i++) { const q = new T.Group(), a = r() * 6.28, b = (r() - 0.5) * 1.7; q.position.setFromSphericalCoords(1.74, Math.PI / 2 - b, a); q.lookAt(0, 0, 0); clouds.add(q);
    for (let k = 0; k < 3; k++) { const m = add(new T.IcosahedronGeometry(0.1 + r() * 0.07, 0), { color: 0xffffff }, q); m.position.set((k - 1) * 0.14, r() * 0.05, 0); m.scale.z = 0.6; } }
  const moon = new T.Group(); S.add(moon);
  { const g = new T.IcosahedronGeometry(0.42, 3), p = g.attributes.position, v = new T.Vector3(); const pits = [...Array(9)].map(() => new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize());
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let d = 0; for (const q of pits) { const a = v.angleTo(q); if (a < 0.38) d = Math.max(d, 1 - a / 0.38); } v.multiplyScalar(0.42 - d * 0.045); p.setXYZ(i, v.x, v.y, v.z); }
    add(g, { color: 0xd5d8e2 }, moon); }
  const ship = new T.Group(); S.add(ship);
  { const pts = [[0, 0.62], [0.07, 0.5], [0.14, 0.3], [0.16, 0.05], [0.13, -0.22], [0.1, -0.3]].map(([x, y]) => new T.Vector2(x, y));
    add(new T.LatheGeometry(pts.slice(2), 9), { color: 0xf5f7ff }, ship).material.side = T.DoubleSide; add(new T.LatheGeometry(pts.slice(0, 3), 9), { color: 0xef4b3c }, ship);
    const win = add(new T.CylinderGeometry(0.065, 0.065, 0.05, 8), { color: 0x2b7bff }, ship); win.rotation.x = Math.PI / 2; win.position.set(0, 0.14, 0.15);
    for (let i = 0; i < 3; i++) { const f = add(new T.ConeGeometry(0.1, 0.26, 4), { color: 0xef4b3c }, ship), a = (i / 3) * 6.283 + 0.5; f.position.set(Math.cos(a) * 0.17, -0.24, Math.sin(a) * 0.17); f.scale.set(1, 1, 0.45); f.rotation.y = -a; }
    ship.scale.setScalar(0.95); }
  const fire = add(new T.ConeGeometry(0.09, 0.42, 7), { color: 0xffc21a, emissive: 0xff8a00, emissiveIntensity: 1.5 }, ship); fire.rotation.x = Math.PI; fire.position.y = -0.5;

  const pos = new Float32Array(500 * 3); for (let i = 0; i < 500; i++) new T.Vector3().setFromSphericalCoords(30 + r() * 20, Math.acos(2 * r() - 1), r() * 6.28).toArray(pos, i * 3);
  const stars = new T.Points(new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(pos, 3)), new T.PointsMaterial({ color: 0xdfe9ff, size: 0.16 })); S.add(stars);
  const sun = new T.DirectionalLight(0xfff1d6, 3.4), rim = new T.DirectionalLight(0x4a86ff, 2.6), amb = new T.AmbientLight(0x6f8cff, 0.35); sun.position.set(-4, 3, 5); rim.position.set(4, 1, -4); S.add(sun, rim, amb);
  let stage = 4;
  const ring = (a, rad, tilt) => new T.Vector3(Math.cos(a) * rad, Math.sin(a) * rad * tilt, Math.sin(a) * rad);
  return {
    set(n) { stage = n; for (const p of parts) { p.m.material = n >= 3 ? p.lit : p.flat; p.m.material.transparent = false; p.w.visible = n <= 1; p.m.material.colorWrite = n >= 2; }
      stars.visible = n >= 3; S.background = new T.Color(n >= 3 ? 0x050d3c : 0x0b1f86); },
    size(w, h) { R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); },
    draw(t) {
      earth.rotation.y = t * 0.16 + 2.2; clouds.rotation.y = t * 0.22;
      const m = 1.75 + Math.sin(t * 0.3) * 0.5; moon.position.set(Math.cos(m) * 2.45, Math.sin(m) * 2.45, 0.2); moon.rotation.y = t * 0.3;   // stays above the Earth, so the caption's subject is always in view
      const a = -1.9 + t * 0.5, p = ring(a, 1.85, -0.35), q = ring(a + 0.02, 1.85, -0.35);
      ship.position.copy(p); ship.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize()); fire.scale.y = 1 + Math.sin(t * 23) * 0.18;
      const k = stage === 4 ? t : 0; cam.position.set(Math.sin(k * 0.3) * 1.6, 0.8 + Math.sin(k * 0.21) * 0.5, 9.7 - (1 - Math.cos(k * 0.25)) * 0.75); cam.lookAt(0, 0.05, 0);
      R.render(S, cam);
    },
  };
}
const el = document.getElementById("gl");
if (el) {
  const box = el.parentElement, still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  try {
    const s = makeScene(el); let t = 6.6, last = 0, on = true;
    const size = () => { s.size(box.clientWidth, box.clientHeight); s.draw(t); };
    window.SCENE = { set: (n) => { s.set(n); s.draw(t); }, at: (x) => { t = x; s.draw(x); }, stop: () => (on = false), size: s.size };
    s.set(+box.dataset.stage); new ResizeObserver(size).observe(box);
    let seen = true; new IntersectionObserver(([e]) => (seen = e.isIntersecting)).observe(box);
    const loop = (n) => { if (!on) return; const d = Math.min(0.05, (n - last) / 1000); last = n; if (seen && !document.hidden && !document.querySelector("dialog[open]")) { t += d; s.draw(t); } requestAnimationFrame(loop); };
    size(); box.classList.add("on"); if (!still) requestAnimationFrame(loop);
  } catch (e) { console.warn("3D off", e.message); }   // the still picture stays
}
