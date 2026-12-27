// ダンスパック（.cmdance）を作る。中身は ZIP（圧縮なし。絵はもう PNG で縮んでいる）
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = u => { let c = -1; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ c >>> 8; return (c ^ -1) >>> 0; };
// files：[名前, Blob または文字]…
export async function zip(files) {
  const out = [], dir = [], enc = new TextEncoder(); let at = 0; const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  for (const [name, body] of files) {
    const n = enc.encode(name), u = typeof body === "string" ? enc.encode(body) : new Uint8Array(await body.arrayBuffer()), c = crc(u), head = (sig, more) => { const b = new DataView(new ArrayBuffer(more ? 46 : 30)); let p = 0; const w = v => { b.setUint16(p, v, true); p += 2; }, q = v => { b.setUint32(p, v, true); p += 4; }; q(sig); if (more) w(20); w(20); w(0x800); w(0); w(time); w(day); q(c); q(u.length); q(u.length); w(n.length); w(0); if (more) { w(0); w(0); w(0); q(0); q(at); } return b.buffer; };
    dir.push(head(0x02014b50, true), n); const h = head(0x04034b50); out.push(h, n, u); at += 30 + n.length + u.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true); return new Blob([...out, ...dir, e.buffer], { type: "application/zip" });
}
