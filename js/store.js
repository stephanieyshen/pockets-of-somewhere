import { uid } from './util.js';

const KEY = 'pos.trip.v1';
const listeners = new Set();

export function blankTrip() {
  return { v: 1, name: '', start: '', end: '', notes: '', gmapsKey: '', aiKey: '', cityCoords: {}, hotels: [], days: [], food: [], spots: [], tickets: [], mood: [], checklist: [], advice: null };
}
export function normalize(t) {
  const out = { ...blankTrip(), ...(t || {}) };
  for (const k of ['hotels', 'days', 'food', 'spots', 'tickets', 'mood', 'checklist']) if (!Array.isArray(out[k])) out[k] = [];
  if (!out.cityCoords || typeof out.cityCoords !== 'object') out.cityCoords = {};
  for (const k of ['hotels', 'days', 'food', 'spots', 'tickets', 'mood', 'checklist']) for (const o of out[k]) if (!o.id) o.id = uid();
  for (const d of out.days) {
    if (!Array.isArray(d.items)) d.items = [];
    const needsSeq = d.items.some((it) => typeof it.seq !== 'number');
    const ordered = needsSeq ? [...d.items].sort((a, b) => (a.time || '99').localeCompare(b.time || '99')) : d.items;
    ordered.forEach((it, i) => { if (!it.id) it.id = uid(); if (needsSeq) it.seq = i; });
  }
  return out;
}
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) { console.warn('could not read saved trip', e); }
  return blankTrip();
}
export let trip = load();

export function save(silent = false) {
  localStorage.setItem(KEY, JSON.stringify(trip));
  if (!silent) for (const l of listeners) l();
}
export function replace(t) { trip = normalize(t); save(); }
export function onChange(fn) { listeners.add(fn); }

export function add(coll, obj) { obj.id = obj.id || uid(); trip[coll].push(obj); save(); return obj; }
export function update(coll, id, patch) { const o = trip[coll].find((x) => x.id === id); if (o) Object.assign(o, patch); save(); return o; }
export function remove(coll, id) { trip[coll] = trip[coll].filter((x) => x.id !== id); save(); }

export function findDay(date) { return trip.days.find((d) => d.date === date); }
export function dayById(id) { return trip.days.find((d) => d.id === id); }
export function ensureDay(date, city) {
  let d = findDay(date);
  if (!d) { d = { id: uid(), date, city: city || '', title: '', items: [] }; trip.days.push(d); }
  else if (city && !d.city) d.city = city;
  return d;
}
export function sortedDays() {
  return [...trip.days].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.title || '').localeCompare(b.title || ''));
}
export function sortedItems(day) {
  return [...day.items].sort((a, b) => ((a.seq ?? 0) - (b.seq ?? 0)) || (a.time || '99').localeCompare(b.time || '99'));
}
export function nextSeq(day) {
  return day.items.reduce((m, it) => Math.max(m, it.seq ?? 0), -1) + 1;
}
export function cities() {
  const s = new Set();
  for (const k of ['hotels', 'days', 'food', 'spots']) for (const o of trip[k]) if (o.city && o.city.trim()) s.add(o.city.trim());
  return [...s].sort();
}
export function hotelOn(date) {
  if (!date) return null;
  return trip.hotels.find((h) => h.checkIn && h.checkOut && h.checkIn <= date && date < h.checkOut)
    || trip.hotels.find((h) => h.checkIn === date) || null;
}
export function tripDates() {
  const dates = [trip.start, trip.end, ...trip.days.map((d) => d.date), ...trip.hotels.flatMap((h) => [h.checkIn, h.checkOut]), ...trip.tickets.map((t) => t.date)]
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '')).sort();
  return dates.length ? { start: dates[0], end: dates[dates.length - 1] } : null;
}
export function exportJSON() { return JSON.stringify(trip, null, 2); }
export function shareURL() {
  const copy = { ...trip, mood: trip.mood.filter((m) => m.src) };
  const packed = LZString.compressToEncodedURIComponent(JSON.stringify(copy));
  const u = new URL(location.href);
  u.hash = '';
  return `${u.href}#share=${packed}`;
}
export function readShareHash() {
  const m = /#share=(.+)$/.exec(location.hash);
  if (!m) return null;
  try { return normalize(JSON.parse(LZString.decompressFromEncodedURIComponent(m[1]))); } catch { return null; }
}
export function isEmpty() {
  return !trip.name && !trip.hotels.length && !trip.days.length && !trip.food.length && !trip.spots.length && !trip.tickets.length && !trip.mood.length && !trip.checklist.length;
}
