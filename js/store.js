import { uid } from './util.js';

// Every trip is its own localStorage entry (pos.trip.<id>); pos.trips.v1 lists the ids and pos.current names the open one.
const OLD = 'pos.trip.v1', INDEX = 'pos.trips.v1', CUR = 'pos.current';
const tkey = (id) => `pos.trip.${id}`;
const listeners = new Set();

// Raised when stored trips need a one-time clean-up (see retidy in importer.js).
export const TRIP_V = 2;
export function blankTrip() {
  return { v: TRIP_V, name: '', start: '', end: '', notes: '', gmapsKey: '', aiKey: '', cityCoords: {}, hotels: [], days: [], food: [], spots: [], tickets: [], mood: [], checklist: [], advice: null };
}
export function normalize(t) {
  const out = { ...blankTrip(), v: 1, ...(t || {}) };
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
function readJSON(key, fallback) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
function readTrip(id) { const t = readJSON(tkey(id), null); return t && typeof t === 'object' ? normalize(t) : null; }
function writeIds(ids) { localStorage.setItem(INDEX, JSON.stringify(ids)); }

// The single trip of earlier versions (pos.trip.v1) becomes the first trip of the list.
function migrate() {
  if (localStorage.getItem(INDEX)) return;
  const old = readJSON(OLD, null);
  const ids = [];
  if (old && typeof old === 'object' && Object.keys(old).some((k) => Array.isArray(old[k]) ? old[k].length : (k === 'name' && old[k]))) {
    const id = uid();
    localStorage.setItem(tkey(id), JSON.stringify(old));
    const routes = localStorage.getItem('pos.routes.v1');
    if (routes) localStorage.setItem(`pos.routes.${id}`, routes);
    ids.push(id);
    localStorage.setItem(CUR, id);
  }
  writeIds(ids);
  localStorage.removeItem(OLD);
  localStorage.removeItem('pos.routes.v1');
}
migrate();

export function tripIds() { const ids = readJSON(INDEX, []); return Array.isArray(ids) ? ids : []; }
export let currentId = tripIds().includes(localStorage.getItem(CUR)) ? localStorage.getItem(CUR) : null;
export let trip = (currentId && readTrip(currentId)) || blankTrip();

// Every stored trip with its id, for the home page.
export function allTrips() { return tripIds().map((id) => ({ id, trip: readTrip(id) })).filter((x) => x.trip); }
// Adds a trip and returns its id. API keys are copied from an existing trip so they are typed once.
export function createTrip(data = {}) {
  const id = uid();
  const t = normalize(data);
  const donor = allTrips().map((x) => x.trip);
  if (!t.gmapsKey) t.gmapsKey = (donor.find((d) => d.gmapsKey) || {}).gmapsKey || '';
  if (!t.aiKey) t.aiKey = (donor.find((d) => d.aiKey) || {}).aiKey || '';
  localStorage.setItem(tkey(id), JSON.stringify(t));
  writeIds([...tripIds(), id]);
  return id;
}
// Marks a trip as the open one. Callers reload the page so every module starts from that trip.
export function setCurrent(id) { if (id) localStorage.setItem(CUR, id); else localStorage.removeItem(CUR); }
export function deleteTrip(id) {
  localStorage.removeItem(tkey(id));
  localStorage.removeItem(`pos.routes.${id}`);
  writeIds(tripIds().filter((x) => x !== id));
  if (localStorage.getItem(CUR) === id) localStorage.removeItem(CUR);
}

export function save(silent = false) {
  if (!currentId) { currentId = createTrip(trip); setCurrent(currentId); }
  localStorage.setItem(tkey(currentId), JSON.stringify(trip));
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
  return [...trip.days].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.title || '').localeCompare(b.title || ''));   // undated days last
}
export function sortedItems(day) {
  return [...day.items].sort((a, b) => ((a.seq ?? 0) - (b.seq ?? 0)) || (a.time || '99').localeCompare(b.time || '99'));
}
export function nextSeq(day) {
  return day.items.reduce((m, it) => Math.max(m, it.seq ?? 0), -1) + 1;
}
export function cities(t = trip) {
  const s = new Set();
  for (const k of ['hotels', 'days', 'food', 'spots']) for (const o of t[k]) if (o.city && o.city.trim()) s.add(o.city.trim());
  return [...s].sort();
}
export function hotelOn(date) {
  if (!date) return null;
  return trip.hotels.find((h) => h.checkIn && h.checkOut && h.checkIn <= date && date < h.checkOut)
    || trip.hotels.find((h) => h.checkIn === date) || null;
}
export function tripDates(t = trip) {
  const dates = [t.start, t.end, ...t.days.map((d) => d.date), ...t.hotels.flatMap((h) => [h.checkIn, h.checkOut]), ...t.tickets.map((x) => x.date)]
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
