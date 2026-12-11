export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 8);
export const pad = (n) => String(n).padStart(2, '0');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function localISO(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export const todayISO = () => localISO(new Date());
export function parseISO(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
export function fmtDate(s, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  const d = parseISO(s);
  return d ? d.toLocaleDateString(undefined, opts) : '';
}
export const fmtShort = (s) => fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtDay = (s) => fmtDate(s, { day: 'numeric', month: 'long' });
export function fmtRange(a, b) {
  if (!a) return '';
  const full = { day: 'numeric', month: 'long', year: 'numeric' };
  if (!b || a === b) return fmtDate(a, full);
  const da = parseISO(a), db = parseISO(b);
  if (!da || !db) return '';
  if (da.getMonth() === db.getMonth() && da.getFullYear() === db.getFullYear()) {
    return `${da.getDate()}–${db.getDate()} ${db.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`;
  }
  return `${fmtDay(a)} – ${fmtDate(b, full)}`;
}
export function addDays(iso, n) {
  const d = parseISO(iso);
  if (!d) return iso;
  d.setDate(d.getDate() + n);
  return localISO(d);
}
export function daysBetween(a, b) {
  const da = parseISO(a), db = parseISO(b);
  if (!da || !db) return null;
  return Math.round((db - da) / 864e5);
}
export function relDays(iso) {
  const n = daysBetween(todayISO(), iso);
  if (n === null) return '';
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
export function roman(n) {
  const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of map) while (n >= v) { s += r; n -= v; }
  return s || '–';
}
export function timeToMin(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || '');
  return m ? +m[1] * 60 + +m[2] : null;
}
export function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }

export function hasCoords(o) {
  return !!o && typeof o.lat === 'number' && typeof o.lng === 'number' && !isNaN(o.lat) && !isNaN(o.lng);
}
export function haversine(a, b) {
  const R = 6371000, toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export function fmtDist(m) { return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`; }
export function fmtDur(s) {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  const r = m % 60;
  return `${Math.floor(m / 60)} h${r ? ` ${r} min` : ''}`;
}
function placeQuery(o) { return [o.name || o.title, o.address, o.city].filter(Boolean).join(', '); }
export function mapsLink(o) {
  if (o.maps && /^https?:/.test(o.maps)) return o.maps;
  if (o.link && /google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/.test(o.link)) return o.link;
  if (hasCoords(o)) return `https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery(o))}`;
}
export function dirLink(points) {
  const enc = (p) => (hasCoords(p) ? `${p.lat},${p.lng}` : encodeURIComponent(placeQuery(p)));
  if (points.length < 2) return mapsLink(points[0]);
  const o = enc(points[0]), d = enc(points[points.length - 1]);
  const w = points.slice(1, -1).slice(0, 9).map(enc).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${o}&destination=${d}${w ? `&waypoints=${w}` : ''}&travelmode=walking`;
}
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function sortBy(arr, ...keys) {
  return [...arr].sort((a, b) => {
    for (const k of keys) {
      const x = a[k] ?? '', y = b[k] ?? '';
      if (x < y) return -1;
      if (x > y) return 1;
    }
    return 0;
  });
}
export function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}
export function host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } }
export function linkify(text) {
  return esc(text).replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${esc(host(u))}</a>`);
}
export function num(v) {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ''));
  return isNaN(n) ? null : n;
}
