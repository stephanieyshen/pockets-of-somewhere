import { trip, save, sortedDays, sortedItems, dayById } from '../store.js';
import { esc, roman, fmtShort, hasCoords, mapsLink } from '../util.js';
import { walkRoute } from '../geo.js';
import { unlocatedNote } from '../ui.js';

let map = null, layer = null;
const show = { food: true, spots: true, hotels: true };

function pin(label, cls) {
  return L.divIcon({ className: 'pin-wrap', html: `<div class="pin ${cls}">${label}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] });
}
function popup(o, kind) {
  const name = o.name || o.title || '';
  const lines = [`<strong>${esc(name)}</strong>`];
  if (kind) lines.push(`<span class="label">${esc(kind)}</span>`);
  if (o.address) lines.push(esc(o.address));
  if (o.cuisine) lines.push(esc(o.cuisine));
  if (o.tags) lines.push(esc(o.tags));
  lines.push(`<a href="${mapsLink(o)}" target="_blank" rel="noopener">Open in Google Maps</a>`);
  return lines.join('<br>');
}

export function render(root) {
  const sel = (location.hash.split('/')[1] || 'all');
  const days = sortedDays();
  const everything = [...trip.hotels, ...trip.food, ...trip.spots, ...trip.days.flatMap((d) => d.items)];
  const missing = everything.filter((o) => !hasCoords(o)).length;
  root.innerHTML = `<div class="section-head"><h2>Map</h2><div class="toolbar small">
      <select data-act="day" aria-label="day"><option value="all">Everything</option>${days.map((d, i) => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${roman(i + 1)} · ${d.date ? fmtShort(d.date) : 'undated'}${d.city ? ` · ${esc(d.city)}` : ''}</option>`).join('')}</select>
      <label><input type="checkbox" class="check" data-layer="hotels" ${show.hotels ? 'checked' : ''}> stays</label>
      <label><input type="checkbox" class="check" data-layer="food" ${show.food ? 'checked' : ''}> food</label>
      <label><input type="checkbox" class="check" data-layer="spots" ${show.spots ? 'checked' : ''}> spots</label>
      ${sel !== 'all' ? '<button class="btn quiet" data-act="route">Draw walking route</button>' : ''}
      ${unlocatedNote(missing)}
    </div></div>
    <div class="map-wrap"><div id="map"></div></div>
    <p class="small muted">Numbered pins follow the day's order. Dashed lines are straight-line links; use “Draw walking route” for the real path.</p>`;

  if (map) { map.remove(); map = null; }
  map = L.map('map', { zoomControl: true, attributionControl: true });
  L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>', subdomains: 'abcd', maxZoom: 20,
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  draw(sel);

  root.querySelector('[data-act=day]').onchange = (e) => { location.hash = e.target.value === 'all' ? '#map' : `#map/${e.target.value}`; };
  root.querySelectorAll('[data-layer]').forEach((cb) => { cb.onchange = () => { show[cb.dataset.layer] = cb.checked; draw(sel); }; });
  const rb = root.querySelector('[data-act=route]');
  if (rb) rb.onclick = () => drawRoute(sel, rb);
}

function draw(sel) {
  layer.clearLayers();
  const pts = [];
  const addMarker = (o, icon, kind) => { const m = L.marker([o.lat, o.lng], { icon }).bindPopup(popup(o, kind)); layer.addLayer(m); pts.push([o.lat, o.lng]); };
  if (show.hotels) for (const h of trip.hotels.filter(hasCoords)) addMarker(h, pin('H', 'hotel'), 'stay');
  if (show.food) for (const f of trip.food.filter(hasCoords)) addMarker(f, pin('f', 'food'), f.tried ? 'food · tried' : 'food');
  if (show.spots) for (const s of trip.spots.filter(hasCoords)) addMarker(s, pin('s', 'spot'), s.visited ? 'spot · visited' : 'spot');
  const days = sel === 'all' ? trip.days : [dayById(sel)].filter(Boolean);
  for (const d of days) {
    const items = sortedItems(d).filter(hasCoords);
    items.forEach((it, i) => addMarker(it, pin(sel === 'all' ? '·' : String(i + 1), 'day'), d.date ? fmtShort(d.date) : 'itinerary'));
    if (sel !== 'all' && items.length > 1) {
      layer.addLayer(L.polyline(items.map((p) => [p.lat, p.lng]), { color: '#161616', weight: 1, dashArray: '3 5', opacity: .7 }));
    }
  }
  if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 });
  else map.setView([20, 0], 2);
}

async function drawRoute(sel, btn) {
  const d = dayById(sel);
  if (!d) return;
  const items = sortedItems(d).filter(hasCoords);
  if (items.length < 2) { btn.textContent = 'Needs two located stops'; return; }
  btn.textContent = 'Routing…';
  try {
    const r = await walkRoute(items);
    layer.addLayer(L.polyline(r.line, { color: '#8b2e2e', weight: 2.5, opacity: .9 }));
    for (let i = 1; i < items.length; i++) items[i].walk = { from: items[i - 1].id, ...r.legs[i - 1] };
    save(true);
    const min = Math.round(r.s / 60), km = (r.m / 1000).toFixed(1);
    btn.textContent = `${min} min on foot, ${km} km in total`;
  } catch { btn.textContent = 'Router unavailable'; }
}
