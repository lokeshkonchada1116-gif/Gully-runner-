// The key-value store the server code uses, kept in the Durable Object's own SQLite database.
let sql;
const CHUNK = 1.8e6;   // one database row can hold about 2 MB
export function useStorage(storage) {
  sql = storage.sql;
  sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT NOT NULL, i INTEGER NOT NULL, v BLOB, PRIMARY KEY (k, i)) WITHOUT ROWID");
}
export function getStore({ name }) {
  const key = (k) => name + ":" + k;
  const has = (k) => sql.exec("SELECT 1 FROM kv WHERE k = ? AND i = 0", key(k)).toArray().length > 0;
  return {
    async get(k, { type } = {}) {
      const rows = sql.exec("SELECT v FROM kv WHERE k = ? ORDER BY i", key(k)).toArray();
      if (!rows.length) return null;
      let buf = rows[0].v;
      if (rows.length > 1) { const all = new Uint8Array(rows.reduce((n, r) => n + r.v.byteLength, 0)); let at = 0; for (const r of rows) { all.set(new Uint8Array(r.v), at); at += r.v.byteLength; } buf = all.buffer; }
      if (type === "arrayBuffer") return buf;
      const text = new TextDecoder().decode(buf);
      return type === "json" ? JSON.parse(text) : text;
    },
    async set(k, value, { onlyIfNew } = {}) {
      const buf = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
      if (onlyIfNew && has(k)) return { modified: false };   // nothing else can run between this check and the write
      sql.exec("DELETE FROM kv WHERE k = ?", key(k));
      for (let i = 0; i === 0 || i * CHUNK < buf.length; i++) sql.exec("INSERT INTO kv (k, i, v) VALUES (?, ?, ?)", key(k), i, buf.slice(i * CHUNK, (i + 1) * CHUNK).buffer);
      return { modified: true };
    },
    setJSON(k, value, o) { return this.set(k, JSON.stringify(value), o); },
    async delete(k) { sql.exec("DELETE FROM kv WHERE k = ?", key(k)); },
    async list({ prefix = "" } = {}) {
      const p = key(prefix);
      return { blobs: sql.exec("SELECT k FROM kv WHERE k >= ? AND k < ? AND i = 0 ORDER BY k", p, p + "\uffff").toArray().map((r) => ({ key: r.k.slice(name.length + 1) })) };
    },
  };
}
