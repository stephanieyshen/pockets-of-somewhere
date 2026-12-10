import { trip, save, add, sortedDays, sortedItems, dayById, nextSeq } from '../store.js';
import { esc, roman, fmtShort, hasCoords, mapsLink, fmtDur, fmtDist, uid } from '../util.js';
import { walkRoute, optimizeRoute } from '../geo.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { unlocatedNote } from '../ui.js';

let map = null, layer = null, routeLayer = null;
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
  lines.push('<span class="small muted">Drag the pin to correct its position.</span>');
  return lines.join('<br>');
}

export function render(root) {
  const sel = (location.hash.split('/')[1] || 'all');
  const days = sortedDays();
  const day = dayById(sel);
  const everything = [...trip.hotels, ...trip.food, ...trip.spots, ...trip.days.flatMap((d) => d.items.filter((i) => i.kind !== 'transit'))];
  const missing = everything.filter((o) => !hasCoords(o)).length;
  const located = day ? sortedItems(day).filter(hasCoords).length : 0;
  root.innerHTML = `<div class="section-head"><h2>Map</h2><div class="toolbar small">
      <select data-act="day" aria-label="day"><option value="all">Everything</option>${days.map((d, i) => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${roman(i + 1)} · ${d.date ? fmtShort(d.date) : 'undated'}${d.city ? ` · ${esc(d.city)}` : ''}</option>`).join('')}</select>
      <label><input type="checkbox" class="check" data-layer="hotels" ${show.hotels ? 'checked' : ''}> stays</label>
      <label><input type="checkbox" class="check" data-layer="food" ${show.food ? 'checked' : ''}> food</label>
      <label><input type="checkbox" class="check" data-layer="spots" ${show.spots ? 'checked' : ''}> spots</label>
      ${day && located >= 2 ? '<button class="btn quiet" data-act="route">Draw walking route</button>' : ''}
      ${day && located >= 3 ? '<button class="btn quiet" data-act="optimize">Optimise order</button>' : ''}
      ${unlocatedNote(missing)}
    </div></div>
    <div class="map-wrap"><div id="map"></div></div>
    <p class="map-hint">Tap anywhere on the map to drop a pin as a spot, a food place${day ? ' or a stop on this day' : ''}. Pins can be dragged. Numbered pins follow the day's order; the dashed line joins them as the crow flies, “Draw walking route” follows the streets, and “Optimise order” reorders the stops into the shortest walk, keeping the first and last fixed.</p>`;

  if (map) { map.remove(); map = null; }
  map = L.map('map', { zoomControl: true, attributionControl: true });
  L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>', subdomains: 'abcd', maxZoom: 20,
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  routeLayer = L.layerGroup().addTo(map);
  draw(sel);
  map.on('click', (e) => dropPin(e.latlng, day));

  root.querySelector('[data-act=day]').onchange = (e) => { location.hash = e.target.value === 'all' ? '#map' : `#map/${e.target.value}`; };
  root.querySelectorAll('[data-layer]').forEach((cb) => { cb.onchange = () => { show[cb.dataset.layer] = cb.checked; draw(sel); }; });
  const rb = root.querySelector('[data-act=route]');
  if (rb) rb.onclick = () => drawRoute(sel, rb);
  const ob = root.querySelector('[data-act=optimize]');
  if (ob) ob.onclick = () => optimize(sel, ob, root);
}

function invalidateWalks(o) {
  for (const d of trip.days) for (const it of d.items) if (it === o || (it.walk && it.walk.from === o.id)) it.walk = null;
}

function draw(sel) {
  layer.clearLayers();
  routeLayer.clearLayers();
  const pts = [];
  const addMarker = (o, icon, kind) => {
    const m = L.marker([o.lat, o.lng], { icon, draggable: true }).bindPopup(popup(o, kind));
    m.on('dragend', () => { const p = m.getLatLng(); o.lat = +p.lat.toFixed(6); o.lng = +p.lng.toFixed(6); invalidateWalks(o); save(true); draw(sel); });
    layer.addLayer(m); pts.push([o.lat, o.lng]);
  };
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

function dropPin(latlng, day) {
  const lat = +latlng.lat.toFixed(6), lng = +latlng.lng.toFixed(6);
  const el = document.createElement('div');
  el.className = 'map-popup';
  el.innerHTML = `<span class="label">Add a pin here</span><button class="btn quiet" data-k="spots">Spot</button><button class="btn quiet" data-k="food">Food</button>${day ? `<button class="btn quiet" data-k="item">Stop on ${day.date ? fmtShort(day.date) : 'this day'}</button>` : ''}`;
  const pop = L.popup({ closeButton: true }).setLatLng(latlng).setContent(el).openOn(map);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    map.closePopup(pop);
    const k = b.dataset.k;
    const city = day ? day.city : '';
    if (k === 'item') {
      openEditor({ title: 'New stop', fields: FIELDS.item, values: { kind: 'sight', lat, lng }, locate: true, onSave: (v) => { day.items.push({ id: uid(), done: false, seq: nextSeq(day), ...v }); save(true); draw(day.id); } });
    } else {
      openEditor({ title: k === 'food' ? 'New food spot' : 'New spot', fields: k === 'food' ? FIELDS.food : FIELDS.spot, values: { city, lat, lng }, locate: true, onSave: (v) => { add(k, v); draw(day ? day.id : 'all'); } });
    }
  });
}

async function drawRoute(sel, btn) {
  const d = dayById(sel);
  if (!d) return;
  const items = sortedItems(d).filter(hasCoords);
  if (items.length < 2) { btn.textContent = 'Needs two located stops'; return; }
  btn.textContent = 'Routing…';
  try {
    const r = await walkRoute(items);
    routeLayer.clearLayers();
    routeLayer.addLayer(L.polyline(r.line, { color: '#8b2e2e', weight: 2.5, opacity: .9 }));
    for (let i = 1; i < items.length; i++) items[i].walk = { from: items[i - 1].id, ...r.legs[i - 1] };
    save(true);
    btn.textContent = `${fmtDur(r.s)} on foot, ${fmtDist(r.m)} in total`;
  } catch { btn.textContent = 'Router unavailable'; }
}

async function optimize(sel, btn, root) {
  const d = dayById(sel);
  if (!d) return;
  const all = sortedItems(d);
  const located = all.filter(hasCoords);
  if (located.length < 3) { btn.textContent = 'Needs three located stops'; return; }
  const timed = located.filter((it) => it.time).length;
  if (!confirm(`Reorder ${located.length} stops into the shortest walk? The first and last stop stay where they are.${timed ? ` ${timed} of them have times, which are kept as written, so check any ticketed entries afterwards.` : ''}`)) return;
  btn.textContent = 'Working…';
  try {
    const r = await optimizeRoute(located);
    const before = located.map((p) => p.seq).sort((a, b) => a - b);
    const ordered = r.order.map((i) => located[i]);
    ordered.forEach((p, k) => { p.seq = before[k]; p.walk = k ? { from: ordered[k - 1].id, ...r.legs[k - 1] } : null; });
    save(true);
    draw(sel);
    routeLayer.addLayer(L.polyline(r.line, { color: '#8b2e2e', weight: 2.5, opacity: .9 }));
    btn.textContent = `Reordered: ${fmtDur(r.s)} on foot, ${fmtDist(r.m)}`;
  } catch { btn.textContent = 'Router unavailable'; }
}
