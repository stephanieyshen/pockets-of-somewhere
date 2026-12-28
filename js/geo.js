import { sleep, hasCoords, haversine } from './util.js';
import { trip } from './store.js';
import * as gm from './gmaps.js';

const CACHE_KEY = 'pos.geocache.v1';
let cache = {};
try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { cache = {}; }
let last = 0;

export function queryFor(o) {
  const parts = [];
  if (o.address) parts.push(o.address);
  else parts.push(o.name || o.title);
  const city = (o.city || '').trim();
  if (city && !(o.address || '').toLowerCase().includes(city.toLowerCase())) parts.push(city);
  return parts.filter(Boolean).join(', ').trim();
}

// "Calle Santiago no4, planta 1, Old Town, 41003 Seville, Spain" -> "Calle Santiago 4, Seville"
export function simplifyAddress(address, city = '') {
  const segs = String(address || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  if (!segs.length) return '';
  const unit = /\b(planta|piso|floor|apt|apartment|unit|suite|esq|dto|izq|der|bajo|\d+º|\d+ª|\d+(st|nd|rd|th)\s+floor|room)\b/i;
  const clean = (x) => x.replace(/\b(n[oº°]?\.?\s*|number\s+|#)(\d+)/i, '$2').replace(/\b\d{4,5}(-\d{3})?\b/g, '').replace(/\s{2,}/g, ' ').trim();
  const kept = [];
  const seen = new Set();
  for (const seg of segs) {
    const c = clean(seg);
    if (!c || unit.test(seg)) continue;
    if (/^\d+[a-z]?$/i.test(c)) { if (kept.length === 1 && !/\d/.test(kept[0])) kept[0] += ` ${c}`; continue; }
    const key = c.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); kept.push(c);
  }
  if (!kept.length) return '';
  const street = kept[0];
  const town = city || kept.find((k, i) => i > 0 && /^[A-Za-zÀ-ÿ' .-]+$/.test(k) && !/spain|portugal|france|italy|japan|united|kingdom|states|germany|españa/i.test(k) && kept.length > 2 && i === kept.length - 2) || kept[kept.length - 1];
  return town && town !== street ? `${street}, ${town}` : street;
}

// The part of the world the trip happens in around a city: a box over every located city and stay within 1500 km of it.
export function regionFor(city) {
  const pts = [...Object.values(trip.cityCoords), ...trip.hotels].filter(hasCoords);
  if (!pts.length) return null;
  const c = trip.cityCoords[(city || '').trim()];
  const near = c ? pts.filter((p) => haversine(p, c) <= 1500e3) : pts;
  const lats = near.map((p) => p.lat), lngs = near.map((p) => p.lng), pad = 1.5;
  return { w: Math.min(...lngs) - pad, s: Math.min(...lats) - pad, e: Math.max(...lngs) + pad, n: Math.max(...lats) + pad };
}
export const inRegion = (r, p) => !r || (p.lat >= r.s && p.lat <= r.n && p.lng >= r.w && p.lng <= r.e);
const boxKey = (r) => (r ? `b${[r.w, r.s, r.e, r.n].map((x) => x.toFixed(0)).join(',')}:` : '');

async function nominatim(q, box) {
  const wait = Math.max(0, last + 1100 - Date.now());
  if (wait) await sleep(wait);
  last = Date.now();
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}${box ? `&viewbox=${box.w},${box.n},${box.e},${box.s}&bounded=1` : ''}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`geocoder ${r.status}`);
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon, label: j[0].display_name } : null;
}
let lastPhoton = 0;
async function photon(q, box) {
  const wait = Math.max(0, lastPhoton + 700 - Date.now());
  if (wait) await sleep(wait);
  lastPhoton = Date.now();
  const r = await fetch(`https://photon.komoot.io/api/?limit=1&lang=default&q=${encodeURIComponent(q)}${box ? `&bbox=${box.w},${box.s},${box.e},${box.n}` : ''}`);
  if (!r.ok) throw new Error(`geocoder ${r.status}`);
  const j = await r.json();
  const f = j.features && j.features[0];
  if (!f) return null;
  const p = f.properties || {};
  return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: [p.name, p.street, p.housenumber, p.city || p.county, p.country].filter(Boolean).join(', ') };
}

// Photon answers with its nearest guess however loose. A result counts only when every word of the name
// appears in it, give or take a typo ("Casa Batlo" matches "Casa Batlló", "Royal Alcazar" does not match a hospital).
// Names are asked for in the local language, so the test is not thrown by the browser's language.
const words = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
export function resembles(name, label) {
  const have = words(label);
  return words(name).every((w) => have.some((h) => editDistance(w, h) <= (w.length >= 6 ? 2 : w.length >= 5 ? 1 : 0)));
}

export async function geocode(q) {
  q = (q || '').trim();
  if (!q) return null;
  if (q in cache) return cache[q];
  const res = await nominatim(q);
  cache[q] = res;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {}
  return res;
}

// Tries the exact text first, then a simplified street address, then a typo-tolerant search.
// With a region, results outside it are passed over and the name is also searched inside it alone.
export async function locate(o, region = null) {
  const city = (o.city || '').trim();
  const name = (o.name || o.title || '').trim();
  if (gm.enabled()) {
    const q = o.address ? queryFor(o) : [name, city].filter(Boolean).join(', ');
    const key = `g:${q}`;
    try {
      if (key in cache) { if (cache[key] && inRegion(region, cache[key])) return cache[key]; }
      else {
        const r = await gm.searchPlace(q, trip.cityCoords[city]);
        cache[key] = r;
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {}
        if (r && inRegion(region, r)) return r;
      }
    } catch (e) { console.warn('google places', e); }
  }
  const tries = [];
  const push = (fn, q, box, check) => { q = (q || '').trim(); if (q && !tries.some((t) => t.q === q && t.fn === fn && t.box === box)) tries.push({ fn, q, box, check }); };
  if (o.address) { push(nominatim, queryFor(o)); push(nominatim, simplifyAddress(o.address, city)); }
  if (name) push(nominatim, [name, city].filter(Boolean).join(', '));
  if (name && region) push(nominatim, name, region);
  if (o.address) push(photon, simplifyAddress(o.address, city), region);
  if (name) push(photon, [name, city].filter(Boolean).join(' '), region, name);
  if (name && city && region) push(photon, name, region, name);
  for (const t of tries) {
    const key = `${t.fn === photon ? 'p2:' : ''}${boxKey(t.box)}${t.q}`;
    let res;
    if (key in cache) res = cache[key];
    else {
      res = await t.fn(t.q, t.box);
      cache[key] = res;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {}
    }
    if (res && inRegion(region, res) && (!t.check || resembles(t.check, res.label))) return res;
  }
  return null;
}

export async function walkRoute(points) {
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
  const r = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`);
  if (!r.ok) throw new Error(`router ${r.status}`);
  const j = await r.json();
  if (j.code !== 'Ok' || !j.routes?.[0]) throw new Error(j.code || 'no route');
  const route = j.routes[0];
  return {
    legs: route.legs.map((l) => ({ m: l.distance, s: l.duration })),
    line: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    m: route.distance, s: route.duration,
  };
}

// shortest walking order through the points, first and last fixed
export async function optimizeRoute(points) {
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
  const r = await fetch(`https://routing.openstreetmap.de/routed-foot/trip/v1/driving/${coords}?source=first&destination=last&roundtrip=false&overview=full&geometries=geojson`);
  if (!r.ok) throw new Error(`router ${r.status}`);
  const j = await r.json();
  if (j.code !== 'Ok' || !j.trips?.[0]) throw new Error(j.code || 'no route');
  const t = j.trips[0];
  const order = j.waypoints.map((w, i) => ({ i, pos: w.waypoint_index })).sort((a, b) => a.pos - b.pos).map((o) => o.i);
  return { order, legs: t.legs.map((l) => ({ m: l.distance, s: l.duration })), line: t.geometry.coordinates.map(([lng, lat]) => [lat, lng]), m: t.distance, s: t.duration };
}

export const WMO = {
  0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  56: 'freezing drizzle', 57: 'freezing drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'light showers', 81: 'showers', 82: 'heavy showers',
  85: 'snow showers', 86: 'snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail',
};

export async function weather(lat, lng, date) {
  const key = `pos.wx.${lat.toFixed(2)},${lng.toFixed(2)},${date}`;
  const hit = sessionStorage.getItem(key);
  if (hit) return JSON.parse(hit);
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&start_date=${date}&end_date=${date}`;
  const r = await fetch(u);
  if (!r.ok) throw new Error(`weather ${r.status}`);
  const j = await r.json();
  const d = j.daily;
  if (!d || !d.time?.length) return null;
  const out = {
    code: d.weather_code[0], text: WMO[d.weather_code[0]] || '', max: d.temperature_2m_max[0], min: d.temperature_2m_min[0],
    rain: d.precipitation_probability_max?.[0], sunrise: (d.sunrise?.[0] || '').slice(11, 16), sunset: (d.sunset?.[0] || '').slice(11, 16),
  };
  sessionStorage.setItem(key, JSON.stringify(out));
  return out;
}
