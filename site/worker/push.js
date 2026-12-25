// Phone notifications for the owner (Web Push): RFC 8291 encryption and a VAPID signature, with the platform's own crypto.
const te = new TextEncoder(), S = () => crypto.subtle, EC = { name: "ECDH", namedCurve: "P-256" }, SIG = { name: "ECDSA", namedCurve: "P-256" };
const b64u = (u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
export async function newKeys() {
  const k = await S().generateKey(SIG, true, ["sign", "verify"]);
  return { jwk: await S().exportKey("jwk", k.privateKey), pub: b64u(await S().exportKey("raw", k.publicKey)) };
}
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await S().deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await S().importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
async function seal(sub, text) {
  const ua = un(sub.p256dh), auth = un(sub.auth), mine = await S().generateKey(EC, true, ["deriveBits"]), pub = new Uint8Array(await S().exportKey("raw", mine.publicKey));
  const shared = new Uint8Array(await S().deriveBits({ name: "ECDH", public: await S().importKey("raw", ua, EC, false, []) }, mine.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(te.encode("WebPush: info\0"), ua, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await S().importKey("raw", await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const ct = new Uint8Array(await S().encrypt({ name: "AES-GCM", iv }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, ct);
}
// Resolves to the push service's status; 404 and 410 mean that phone has switched notifications off.
export async function push(sub, msg, keys, site) {
  const part = (o) => b64u(te.encode(JSON.stringify(o)));
  const head = part({ typ: "JWT", alg: "ES256" }) + "." + part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site });
  const sig = await S().sign({ name: "ECDSA", hash: "SHA-256" }, await S().importKey("jwk", keys.jwk, SIG, false, ["sign"]), te.encode(head));
  const r = await fetch(sub.endpoint, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000), body: await seal(sub, JSON.stringify(msg)),
    headers: { authorization: `vapid t=${head}.${b64u(sig)}, k=${keys.pub}`, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "high" } });
  await r.body?.cancel();
  return r.status;
}
