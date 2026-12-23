// zip.mjs — a ZIP of stored (uncompressed) files, written by hand so the export needs no library. The dates are fixed,
// so the same files give the same bytes.
//   zip(files)   files: { path: string | Uint8Array } → Uint8Array
//   unzip(bytes) → { path: Uint8Array } for stored ZIPs (what zip() writes); throws with a reason on anything else
const te = new TextEncoder(), td = new TextDecoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const DATE = (46 << 9) | (1 << 5) | 1;   // 1 January 2026, a fixed date
const u16 = (v, o, n) => { o[n] = v & 255; o[n + 1] = (v >>> 8) & 255; };
const u32 = (v, o, n) => { u16(v & 0xffff, o, n); u16(v >>> 16, o, n + 2); };

export function zip(files) {
  const entries = Object.entries(files).map(([name, data]) => ({ name: te.encode(name), data: typeof data === 'string' ? te.encode(data) : data }));
  const parts = [], central = [];
  let at = 0;
  for (const e of entries) {
    const crc = crc32(e.data), head = new Uint8Array(30);
    u32(0x04034b50, head, 0); u16(20, head, 4); u16(0x0800, head, 6); u16(0, head, 8); u16(0, head, 10); u16(DATE, head, 12);
    u32(crc, head, 14); u32(e.data.length, head, 18); u32(e.data.length, head, 22); u16(e.name.length, head, 26); u16(0, head, 28);
    parts.push(head, e.name, e.data);
    const dir = new Uint8Array(46);
    u32(0x02014b50, dir, 0); u16(20, dir, 4); u16(20, dir, 6); u16(0x0800, dir, 8); u16(0, dir, 10); u16(0, dir, 12); u16(DATE, dir, 14);
    u32(crc, dir, 16); u32(e.data.length, dir, 20); u32(e.data.length, dir, 24); u16(e.name.length, dir, 28); u32(at, dir, 42);
    central.push(dir, e.name);
    at += 30 + e.name.length + e.data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0), end = new Uint8Array(22);
  u32(0x06054b50, end, 0); u16(entries.length, end, 8); u16(entries.length, end, 10); u32(size, end, 12); u32(at, end, 16);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

export function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {};
  let at = 0;
  while (at + 4 <= bytes.length && v.getUint32(at, true) === 0x04034b50) {
    const method = v.getUint16(at + 8, true), crc = v.getUint32(at + 14, true), size = v.getUint32(at + 18, true), n = v.getUint16(at + 26, true), extra = v.getUint16(at + 28, true);
    if (method !== 0) throw new Error('this ZIP is compressed; only stored ZIPs are read here');
    const name = td.decode(bytes.subarray(at + 30, at + 30 + n)), data = bytes.slice(at + 30 + n + extra, at + 30 + n + extra + size);
    if (data.length !== size || crc32(data) !== crc) throw new Error(`"${name}" is damaged`);
    out[name] = data;
    at += 30 + n + extra + size;
  }
  if (Object.keys(out).length === 0) throw new Error('this is not a ZIP');
  return out;
}

export default { zip, unzip, crc32 };
