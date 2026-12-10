import { sleep } from './util.js';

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

export async function geocode(q) {
  q = (q || '').trim();
  if (!q) return null;
  if (q in cache) return cache[q];
  const wait = Math.max(0, last + 1100 - Date.now());
  if (wait) await sleep(wait);
  last = Date.now();
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`geocoder ${r.status}`);
  const j = await r.json();
  const res = j[0] ? { lat: +j[0].lat, lng: +j[0].lon, label: j[0].display_name } : null;
  cache[q] = res;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {}
  return res;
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
