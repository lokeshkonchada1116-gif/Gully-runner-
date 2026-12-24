// A small Gmail SMTP sender with the one call the server code needs.
import { connect } from "cloudflare:sockets";
const b64 = (s) => { const a = typeof s === "string" ? new TextEncoder().encode(s) : s; let o = ""; for (const c of a) o += String.fromCharCode(c); return btoa(o); };
const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const line = (s) => String(s).replace(/[\r\n]+/g, " ");
const body = (type, s) => `Content-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(s).replace(/.{76}/g, "$&\r\n")}\r\n`;
export default {
  createTransport: ({ host, port, secure, auth }) => ({
    async sendMail({ from, to, subject, text, html }) {
      const sock = connect({ hostname: host, port }, { secureTransport: secure ? "on" : "off", allowHalfOpen: false });
      const rd = sock.readable.getReader(), wr = sock.writable.getWriter(), enc = new TextEncoder(), dec = new TextDecoder();
      let buf = "", early = true, clock;   // early: nothing has been handed over yet, so trying again cannot send it twice
      const work = (async () => {
        const reply = async (ok) => {
          for (;;) {
            const m = /^(?:\d{3}-[^\n]*\n)*(\d{3}) [^\n]*\n/.exec(buf);
            if (m) { buf = buf.slice(m[0].length); if (m[1][0] !== ok) throw Object.assign(new Error("SMTP " + m[1]), { code: "SMTP" + m[1] }); return; }
            const { value, done } = await rd.read(); if (done) throw Object.assign(new Error("SMTP closed"), { code: "ECLOSED" });
            buf += dec.decode(value, { stream: true });
          }
        };
        const say = async (s, ok) => { await wr.write(enc.encode(s + "\r\n")); await reply(ok); };
        await reply("2"); await say("EHLO loki-explains", "2");
        if (auth) await say("AUTH PLAIN " + b64(`\0${auth.user}\0${auth.pass}`), "2");
        await say(`MAIL FROM:<${line(from.address)}>`, "2"); await say(`RCPT TO:<${line(to)}>`, "2"); await say("DATA", "3"); early = false;
        const edge = "b" + crypto.randomUUID().replaceAll("-", ""), id = `${crypto.randomUUID()}@${from.address.split("@")[1]}`;
        const head = `From: ${word(line(from.name)).includes("=?") ? word(line(from.name)) : `"${line(from.name).replace(/["\\]/g, "")}"`} <${from.address}>\r\nTo: <${line(to)}>\r\nSubject: ${word(line(subject))}\r\nDate: ${new Date().toUTCString().replace("GMT", "+0000")}\r\nMessage-ID: <${id}>\r\nMIME-Version: 1.0\r\n`;
        await say(head + (html ? `Content-Type: multipart/alternative; boundary="${edge}"\r\n\r\n--${edge}\r\n${body("text/plain", text)}--${edge}\r\n${body("text/html", html)}--${edge}--\r\n` : body("text/plain", text)) + ".", "2");
        await wr.write(enc.encode("QUIT\r\n")).catch(() => {});
      })();
      try { await Promise.race([work, new Promise((_, no) => (clock = setTimeout(() => no(Object.assign(new Error("SMTP timeout"), { code: "ETIMEOUT" })), 15000)))]); }
      catch (e) { if (early && !/^SMTP5/.test(e.code)) e.early = true; throw e; }
      finally { clearTimeout(clock); work.catch(() => {}); sock.close().catch(() => {}); }
    },
  }),
};
