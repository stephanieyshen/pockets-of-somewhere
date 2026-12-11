import { trip, save, add, sortedDays, sortedItems, dayById, nextSeq } from '../store.js';
import { esc, roman, fmtShort, hasCoords, mapsLink, fmtDur, fmtDist, uid } from '../util.js';
import { walkRoute, optimizeRoute, locate } from '../geo.js';
import * as gm from '../gmaps.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { unlocatedNote } from '../ui.js';

const show = { food: true, spots: true, hotels: true };
let M = null;        // active map adapter
let rootEl = null;

function pinHTML(label, cls) { return `<div class="pin ${cls}">${label}</div>`; }
function pinSVG(label, cls) {
  const ink = '#161616', bg = '#fbfaf7', acc = '#8b2e2e';
  const fill = cls === 'day' || cls === 'hotel' ? ink : bg;
  const stroke = cls === 'food' ? acc : ink;
  const text = cls === 'day' || cls === 'hotel' ? bg : (cls === 'food' ? acc : ink);
  const dash = cls === 'spot' ? ' stroke-dasharray="2 2"' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="12" fill="${bg}"/><circle cx="13" cy="13" r="10.5" fill="${fill}" stroke="${stroke}" stroke-width="1"${dash}/><text x="13" y="17" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" fill="${text}"${cls === 'food' ? ' font-style="italic"' : ''}>${esc(label)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
function popupHTML(o, kind) {
  const name = o.name || o.title || '';
  const lines = [`<strong>${esc(name)}</strong>`];
  if (kind) lines.push(`<span class="label">${esc(kind)}</span>`);
  if (o.address) lines.push(esc(o.address));
  if (o.cuisine) lines.push(esc(o.cuisine));
  if (o.tags) lines.push(esc(o.tags));
  if (o.rating) lines.push(`${esc(o.rating)} ★ on Google`);
  lines.push(`<a href="${mapsLink(o)}" target="_blank" rel="noopener">Open in Google Maps</a> <span class="small muted">(tap Save there to bookmark it)</span>`);
  lines.push('<span class="small muted">Drag the pin to correct its position.</span>');
  return lines.join('<br>');
}

// ---- Leaflet adapter (no key needed) ----
function leafletAdapter(el) {
  const map = L.map(el, { zoomControl: true, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19, className: 'osm-light' }).addTo(map);
  const layer = L.layerGroup().addTo(map), routes = L.layerGroup().addTo(map);
  return {
    name: 'osm',
    clear() { layer.clearLayers(); routes.clearLayers(); },
    clearRoutes() { routes.clearLayers(); },
    marker(o, label, cls, html, onDrag) {
      const m = L.marker([o.lat, o.lng], { icon: L.divIcon({ className: 'pin-wrap', html: pinHTML(label, cls), iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] }), draggable: true }).bindPopup(html);
      m.on('dragend', () => { const p = m.getLatLng(); onDrag(p.lat, p.lng); });
      layer.addLayer(m);
    },
    line(pts, style, isRoute) { (isRoute ? routes : layer).addLayer(L.polyline(pts, { color: style.color, weight: style.weight, dashArray: style.dashed ? '3 5' : null, opacity: style.opacity ?? .9 })); },
    fit(pts) { if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 }); else map.setView([20, 0], 2); },
    onClick(fn) { map.on('click', (e) => fn(e.latlng.lat, e.latlng.lng)); },
    popup(lat, lng, el) { const p = L.popup({ closeButton: true }).setLatLng([lat, lng]).setContent(el).openOn(map); return () => map.closePopup(p); },
    center() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
    destroy() { map.remove(); },
  };
}

// ---- Google Maps adapter ----
function googleAdapter(el) {
  const g = window.google.maps;
  const map = new g.Map(el, { center: { lat: 20, lng: 0 }, zoom: 2, styles: gm.LIGHT_STYLE, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'greedy', backgroundColor: '#f3f1ec' });
  let overlays = [], routes = [], info = null;
  const drop = (arr) => { for (const o of arr) o.setMap(null); arr.length = 0; };
  return {
    name: 'google',
    clear() { drop(overlays); drop(routes); if (info) info.close(); },
    clearRoutes() { drop(routes); },
    marker(o, label, cls, html, onDrag) {
      const m = new g.Marker({ position: { lat: o.lat, lng: o.lng }, map, draggable: true, icon: { url: pinSVG(label, cls), anchor: new g.Point(13, 13), scaledSize: new g.Size(26, 26) }, title: o.name || o.title || '' });
      m.addListener('click', () => { if (info) info.close(); info = new g.InfoWindow({ content: `<div class="gm-popup">${html}</div>` }); info.open({ map, anchor: m }); });
      m.addListener('dragend', () => { const p = m.getPosition(); onDrag(p.lat(), p.lng()); });
      overlays.push(m);
    },
    line(pts, style, isRoute) {
      const path = pts.map(([lat, lng]) => ({ lat, lng }));
      const opts = { path, map, strokeColor: style.color, strokeWeight: style.weight, strokeOpacity: style.dashed ? 0 : (style.opacity ?? .9) };
      if (style.dashed) opts.icons = [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: .7, strokeColor: style.color, scale: 1.5 }, offset: '0', repeat: '10px' }];
      (isRoute ? routes : overlays).push(new g.Polyline(opts));
    },
    fit(pts) {
      if (!pts.length) { map.setCenter({ lat: 20, lng: 0 }); map.setZoom(2); return; }
      const b = new g.LatLngBounds(); for (const [lat, lng] of pts) b.extend({ lat, lng });
      map.fitBounds(b, 30);
      g.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 15) map.setZoom(15); });
    },
    onClick(fn) { map.addListener('click', (e) => fn(e.latLng.lat(), e.latLng.lng())); },
    popup(lat, lng, el) { if (info) info.close(); info = new g.InfoWindow({ content: el, position: { lat, lng } }); info.open({ map }); return () => info.close(); },
    center() { const c = map.getCenter(); return { lat: c.lat(), lng: c.lng() }; },
    destroy() { drop(overlays); drop(routes); el.innerHTML = ''; },
  };
}

export function render(root) {
  rootEl = root;
  const sel = (location.hash.split('/')[1] || 'all');
  const days = sortedDays();
  const day = dayById(sel);
  const everything = [...trip.hotels, ...trip.food, ...trip.spots, ...trip.days.flatMap((d) => d.items.filter((i) => i.kind !== 'transit'))];
  const missing = everything.filter((o) => !hasCoords(o)).length;
  const located = day ? sortedItems(day).filter(hasCoords).length : 0;
  const useGoogle = gm.enabled();
  root.innerHTML = `<div class="section-head"><h2>Map</h2><div class="toolbar small">
      <select data-act="day" aria-label="day"><option value="all">Everything</option>${days.map((d, i) => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${roman(i + 1)} · ${d.date ? fmtShort(d.date) : 'undated'}${d.city ? ` · ${esc(d.city)}` : ''}</option>`).join('')}</select>
      <label><input type="checkbox" class="check" data-layer="hotels" ${show.hotels ? 'checked' : ''}> stays</label>
      <label><input type="checkbox" class="check" data-layer="food" ${show.food ? 'checked' : ''}> food</label>
      <label><input type="checkbox" class="check" data-layer="spots" ${show.spots ? 'checked' : ''}> spots</label>
      ${day && located >= 2 ? '<button class="btn quiet" data-act="route">Draw walking route</button>' : ''}
      ${day && located >= 3 ? '<button class="btn quiet" data-act="optimize">Optimise order</button>' : ''}
      ${unlocatedNote(missing)}
    </div></div>
    <form class="map-search" data-act="search"><input type="search" name="q" placeholder="${useGoogle ? 'Search Google Maps for a place to pin…' : 'Search for a place to pin…'}" autocomplete="off"><button class="btn quiet" type="submit">Find</button><span class="muted small" data-search-hint></span></form>
    <div class="map-wrap"><div id="map"></div></div>
    <p class="map-hint" data-map-note><span data-provider>${useGoogle ? 'Google Maps.' : gm.key() ? '' : 'OpenStreetMap. Add a Google Maps key under <a href="#trip">Trip</a> to use Google instead.'}</span> Tap anywhere on the map to drop a pin as a spot, a food place${day ? ' or a stop on this day' : ''}. Pins can be dragged. Numbered pins follow the day's order; the dashed line joins them as the crow flies, “Draw walking route” follows the streets, and “Optimise order” reorders the stops into the shortest walk, keeping the first and last fixed. Every pin opens its place in Google Maps, where one tap on Save bookmarks it to your account.</p>`;

  if (M) { try { M.destroy(); } catch {} M = null; }
  const el = root.querySelector('#map');
  const start = (adapter) => { M = adapter; draw(sel); M.onClick((lat, lng) => dropPin(lat, lng, day)); };
  if (useGoogle) {
    el.innerHTML = '<p class="empty" style="padding:1rem">Loading Google Maps…</p>';
    gm.load().then(() => { if (rootEl !== root || !document.body.contains(el)) return; el.innerHTML = ''; start(googleAdapter(el)); })
      .catch(() => { el.innerHTML = ''; root.querySelector('[data-provider]').innerHTML = '<span class="star">Google Maps could not load (offline?), so this is OpenStreetMap.</span>'; start(leafletAdapter(el)); });
  } else start(leafletAdapter(el));
  window.addEventListener('pos:gmaps-failed', () => { if (rootEl === root && M && M.name === 'google') { M.destroy(); root.querySelector('[data-provider]').innerHTML = `<span class="star">${esc(gm.failed)}</span> Showing OpenStreetMap instead.`; start(leafletAdapter(el)); } }, { once: true });

  root.querySelector('[data-act=day]').onchange = (e) => { location.hash = e.target.value === 'all' ? '#map' : `#map/${e.target.value}`; };
  root.querySelectorAll('[data-layer]').forEach((cb) => { cb.onchange = () => { show[cb.dataset.layer] = cb.checked; draw(sel); }; });
  const rb = root.querySelector('[data-act=route]');
  if (rb) rb.onclick = () => drawRoute(sel, rb);
  const ob = root.querySelector('[data-act=optimize]');
  if (ob) ob.onclick = () => optimize(sel, ob);
  root.querySelector('[data-act=search]').onsubmit = (e) => { e.preventDefault(); searchPlace(root, day); };
}

function invalidateWalks(o) {
  for (const d of trip.days) for (const it of d.items) if (it === o || (it.walk && it.walk.from === o.id)) it.walk = null;
}

function draw(sel) {
  if (!M) return;
  M.clear();
  const pts = [];
  const put = (o, label, cls, kind) => {
    M.marker(o, label, cls, popupHTML(o, kind), (lat, lng) => { o.lat = +lat.toFixed(6); o.lng = +lng.toFixed(6); invalidateWalks(o); save(true); draw(sel); });
    pts.push([o.lat, o.lng]);
  };
  if (show.hotels) for (const h of trip.hotels.filter(hasCoords)) put(h, 'H', 'hotel', 'stay');
  if (show.food) for (const f of trip.food.filter(hasCoords)) put(f, 'f', 'food', f.tried ? 'food · tried' : 'food');
  if (show.spots) for (const s of trip.spots.filter(hasCoords)) put(s, 's', 'spot', s.visited ? 'spot · visited' : 'spot');
  const days = sel === 'all' ? trip.days : [dayById(sel)].filter(Boolean);
  for (const d of days) {
    const items = sortedItems(d).filter(hasCoords);
    items.forEach((it, i) => put(it, sel === 'all' ? '·' : String(i + 1), 'day', d.date ? fmtShort(d.date) : 'itinerary'));
    if (sel !== 'all' && items.length > 1) M.line(items.map((p) => [p.lat, p.lng]), { color: '#161616', weight: 1, dashed: true }, false);
  }
  M.fit(pts);
}

function addMenu(lat, lng, day, prefill = {}) {
  const el = document.createElement('div');
  el.className = 'map-popup';
  el.innerHTML = `<span class="label">${prefill.name ? esc(prefill.name) : 'Add a pin here'}</span>${prefill.address ? `<div class="small muted">${esc(prefill.address)}</div>` : ''}<button class="btn quiet" data-k="spots">Spot</button><button class="btn quiet" data-k="food">Food</button>${day ? `<button class="btn quiet" data-k="item">Stop on ${day.date ? fmtShort(day.date) : 'this day'}</button>` : ''}${prefill.mapsUrl ? `<br><a class="small" href="${esc(prefill.mapsUrl)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ''}`;
  const close = M.popup(lat, lng, el);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    close();
    const k = b.dataset.k;
    const city = day ? day.city : '';
    const extra = { address: prefill.address || '' };
    if (k === 'item') {
      openEditor({ title: 'New stop', fields: FIELDS.item, values: { kind: 'sight', title: prefill.name || '', link: prefill.mapsUrl || '', lat, lng, ...extra }, locate: true, onSave: (v) => { day.items.push({ id: uid(), done: false, seq: nextSeq(day), ...v }); save(true); draw(day.id); } });
    } else {
      const values = k === 'food' ? { city, name: prefill.name || '', link: prefill.mapsUrl || '', lat, lng, ...extra } : { city, name: prefill.name || '', maps: prefill.mapsUrl || '', rating: prefill.rating ?? null, lat, lng, ...extra };
      openEditor({ title: k === 'food' ? 'New food spot' : 'New spot', fields: k === 'food' ? FIELDS.food : FIELDS.spot, values, locate: true, onSave: (v) => { add(k, v); draw(day ? day.id : 'all'); } });
    }
  });
}
function dropPin(lat, lng, day) { addMenu(+lat.toFixed(6), +lng.toFixed(6), day); }

async function searchPlace(root, day) {
  const form = root.querySelector('[data-act=search]');
  const q = form.elements.q.value.trim();
  const hint = root.querySelector('[data-search-hint]');
  if (!q || !M) return;
  hint.textContent = 'Searching…';
  try {
    const c = M.center();
    const near = day && trip.cityCoords[day.city] ? trip.cityCoords[day.city] : c;
    const r = gm.enabled() ? await gm.searchPlace(q, near) : await locate({ name: q, city: day ? day.city : '' });
    if (!r) { hint.textContent = 'Nothing found.'; return; }
    hint.textContent = r.label;
    M.fit([[r.lat, r.lng]]);
    addMenu(r.lat, r.lng, day, { name: r.name || q, address: r.address || '', mapsUrl: r.mapsUrl || '', rating: r.rating });
  } catch (e) { hint.textContent = 'Search failed.'; }
}

async function drawRoute(sel, btn) {
  const d = dayById(sel);
  if (!d || !M) return;
  const items = sortedItems(d).filter(hasCoords);
  if (items.length < 2) { btn.textContent = 'Needs two located stops'; return; }
  btn.textContent = 'Routing…';
  try {
    const r = await walkRoute(items);
    M.clearRoutes();
    M.line(r.line, { color: '#8b2e2e', weight: 2.5 }, true);
    for (let i = 1; i < items.length; i++) items[i].walk = { from: items[i - 1].id, ...r.legs[i - 1] };
    save(true);
    btn.textContent = `${fmtDur(r.s)} on foot, ${fmtDist(r.m)} in total`;
  } catch { btn.textContent = 'Router unavailable'; }
}

async function optimize(sel, btn) {
  const d = dayById(sel);
  if (!d || !M) return;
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
    M.line(r.line, { color: '#8b2e2e', weight: 2.5 }, true);
    btn.textContent = `Reordered: ${fmtDur(r.s)} on foot, ${fmtDist(r.m)}`;
  } catch { btn.textContent = 'Router unavailable'; }
}
