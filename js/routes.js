// Day colours and walking routes. Leg times live on the items (they travel with the trip);
// route geometry is cached on this device only, keyed by the day's stops and their coordinates.
import { trip, save, sortedDays, sortedItems, currentId } from './store.js';
import { hasCoords, haversine, fmtDur } from './util.js';
import { walkRoute } from './geo.js';

export const DAY_COLORS = ['#c0392b', '#2c6fb3', '#3d8b4f', '#d08a1d', '#8e44ad', '#1a9a8e', '#d35f2a', '#566573', '#a3a01f', '#c2457b', '#34609b', '#7d5a3c'];
export function dayColor(i) { return DAY_COLORS[((i % DAY_COLORS.length) + DAY_COLORS.length) % DAY_COLORS.length]; }
export function dayIndex(day) { return sortedDays().findIndex((d) => d.id === day.id); }

const KEY = `pos.routes.${currentId || 'none'}`;   // one cache per trip
let cache = {};
try { cache = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { cache = {}; }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {} }
// Drops cached routes for days that no longer exist (deleted, cleared or replaced by an import).
export function pruneRoutes() {
  let changed = false;
  for (const id of Object.keys(cache)) if (!trip.days.some((d) => d.id === id)) { delete cache[id]; changed = true; }
  if (changed) persist();
}
pruneRoutes();

export function stopsOf(day) { return sortedItems(day).filter((it) => hasCoords(it) && it.kind !== 'transit'); }
function sig(items) { return items.map((it) => `${it.id}:${it.lat.toFixed(5)},${it.lng.toFixed(5)}`).join('|'); }

// The stored street route for a day, if its stops have not moved since.
export function cachedRoute(day) {
  const items = stopsOf(day);
  const c = cache[day.id];
  return c && items.length > 1 && c.sig === sig(items) ? c : null;
}

// Legs between consecutive located stops: routed times when known, straight-line estimates otherwise.
export function legsOf(day) {
  const items = stopsOf(day);
  const legs = [];
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1], b = items[i];
    const w = b.walk && b.walk.from === a.id ? b.walk : null;
    const m = w ? w.m : haversine(a, b) * 1.3;
    const s = w ? w.s : m / 1.3;
    legs.push({ from: a, to: b, m, s, routed: !!w, long: s > 40 * 60 });
  }
  return legs;
}
export function totalWalk(day) { return legsOf(day).reduce((n, l) => n + l.s, 0); }

export function needsRoute(day) { return stopsOf(day).length > 1 && !cachedRoute(day); }

// Fetches the street route for one day and stores leg times on the stops.
export async function routeDay(day) {
  const items = stopsOf(day);
  if (items.length < 2) return null;
  const r = await walkRoute(items);
  for (let i = 1; i < items.length; i++) items[i].walk = { from: items[i - 1].id, ...r.legs[i - 1] };
  cache[day.id] = { sig: sig(items), line: r.line, m: r.m, s: r.s };
  persist();
  save(true);
  return cache[day.id];
}

// Routes every day whose stops changed. Returns how many were routed and how many failed.
export async function routeAll(progress) {
  const days = sortedDays().filter(needsRoute);
  let done = 0, failed = 0;
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (progress) progress(`Walking times, day ${dayIndex(d) + 1} (${i + 1} of ${days.length})…`);
    try { await routeDay(d); done++; } catch { failed++; }
  }
  if (progress) progress(days.length ? `Walking times worked out for ${done} day${done === 1 ? '' : 's'}${failed ? `, ${failed} failed (router busy?)` : ''}.` : 'Walking times are up to date.');
  return { done, failed, total: days.length };
}

// Google Maps transit directions for a leg too long to walk.
export function transitLink(a, b) {
  return `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=transit`;
}
export function walkSummary(day) {
  const legs = legsOf(day);
  if (!legs.length) return '';
  const s = legs.reduce((n, l) => n + l.s, 0);
  return `${fmtDur(s)} on foot${legs.every((l) => l.routed) ? '' : ' (estimate)'}`;
}
// True when any day has a fetched street route or leg times.
export function hasRoutes() { return Object.keys(cache).length > 0 || trip.days.some((d) => d.items.some((it) => it.walk)); }
// Drops every fetched street route and leg time; legs go back to straight-line estimates until fetched again.
export function forgetRoutes() {
  cache = {}; persist();
  for (const d of trip.days) for (const it of d.items) it.walk = null;
  save(true);
}
