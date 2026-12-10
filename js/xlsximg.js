// Pulls embedded pictures out of an .xlsx (a zip) without a zip library.
const td = new TextDecoder();
function u16(b, o) { return b[o] | (b[o + 1] << 8); }
function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000; }

async function readZip(buf) {
  const b = new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x05 && b[i + 3] === 0x06) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = u16(b, eocd + 10), cdOff = u32(b, eocd + 16);
  const entries = new Map();
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) break;
    const method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32), loc = u32(b, p + 42);
    const name = td.decode(b.subarray(p + 46, p + 46 + nlen));
    entries.set(name, { method, csize, loc });
    p += 46 + nlen + xlen + clen;
  }
  async function read(name) {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.loc + 30 + u16(b, e.loc + 26) + u16(b, e.loc + 28);
    const data = b.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method !== 8) throw new Error('unsupported compression');
    const ds = new DecompressionStream('deflate-raw');
    return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer());
  }
  return { entries, read, text: async (n) => { const d = await read(n); return d ? td.decode(d) : null; } };
}

const attr = (s, a) => { const m = new RegExp(`${a}="([^"]*)"`).exec(s); return m ? m[1] : null; };
function rels(xml) {
  const out = {};
  if (!xml) return out;
  for (const r of xml.matchAll(/<Relationship\b[^>]*>/g)) out[attr(r[0], 'Id')] = attr(r[0], 'Target');
  return out;
}
const resolve = (base, target) => { const parts = base.split('/'); parts.pop(); for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); } return parts.join('/'); };
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };

// labelFor(sheetName, rowIndex0) -> short caption or ''
export async function extractImages(buf, labelFor = () => '') {
  if (typeof DecompressionStream === 'undefined') return [];
  const zip = await readZip(buf);
  const wbXml = await zip.text('xl/workbook.xml');
  if (!wbXml) return [];
  const wbRels = rels(await zip.text('xl/_rels/workbook.xml.rels'));
  const out = [];
  const seen = new Set();
  for (const sh of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(sh[0], 'name'), rid = attr(sh[0], 'r:id');
    const target = wbRels[rid];
    if (!target) continue;
    const sheetPath = target.startsWith('/') ? target.slice(1) : (target.startsWith('xl/') ? target : `xl/${target}`);
    const sheetRels = rels(await zip.text(sheetPath.replace(/worksheets\//, 'worksheets/_rels/') + '.rels'));
    const sheetXml = await zip.text(sheetPath);
    if (!sheetXml) continue;
    for (const d of sheetXml.matchAll(/<drawing\b[^>]*r:id="([^"]+)"/g)) {
      const drawPath = resolve(sheetPath, sheetRels[d[1]] || '');
      const drawXml = await zip.text(drawPath);
      if (!drawXml) continue;
      const drawRels = rels(await zip.text(drawPath.replace(/drawings\//, 'drawings/_rels/') + '.rels'));
      for (const a of drawXml.matchAll(/<xdr:(twoCellAnchor|oneCellAnchor|absoluteAnchor)\b[^>]*>([\s\S]*?)<\/xdr:\1>/g)) {
        const body = a[2];
        const emb = /r:embed="([^"]+)"/.exec(body);
        if (!emb) continue;
        const mediaPath = resolve(drawPath, drawRels[emb[1]] || '');
        if (!mediaPath || seen.has(mediaPath)) continue;
        seen.add(mediaPath);
        const data = await zip.read(mediaPath);
        if (!data) continue;
        const ext = (mediaPath.split('.').pop() || '').toLowerCase();
        if (!MIME[ext]) continue;
        const row = +(/<xdr:row>(\d+)<\/xdr:row>/.exec(body) || [0, 0])[1];
        out.push({ blob: new Blob([data], { type: MIME[ext] }), sheet: name, row, caption: labelFor(name, row) || name });
      }
    }
  }
  return out;
}
