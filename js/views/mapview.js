import { trip, save, add, sortedDays, dayById, nextSeq } from '../store.js';
import { esc, roman, fmtShort, hasCoords, mapsLink, fmtDur, fmtDist, uid } from '../util.js';
import { optimizeRoute, locate } from '../geo.js';
import { dayColor, dayIndex, cachedRoute, legsOf, routeDay, routeAll, needsRoute, transitLink, stopsOf, totalWalk, hasRoutes, forgetRoutes } from '../routes.js';
import * as gm from '../gmaps.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { unlocatedNote } from '../ui.js';

const show = { food: true, spots: true, hotels: true };
let M = null;        // active map adapter
let rootEl = null;

function pinHTML(label, cls, color) { return `<div class="pin ${cls}"${color ? ` style="background:${color};border-color:${color}"` : ''}>${label}</div>`; }
function pinSVG(label, cls, color) {
  const ink = color || '#161616', bg = '#fbfaf7', acc = '#8b2e2e';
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
    marker(o, label, cls, html, onDrag, color) {
      const m = L.marker([o.lat, o.lng], { icon: L.divIcon({ className: 'pin-wrap', html: pinHTML(label, cls, color), iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] }), draggable: true }).bindPopup(html);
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
    marker(o, label, cls, html, onDrag, color) {
      const m = new g.Marker({ position: { lat: o.lat, lng: o.lng }, map, draggable: true, icon: { url: pinSVG(label, cls, color), anchor: new g.Point(13, 13), scaledSize: new g.Size(26, 26) }, title: o.name || o.title || '' });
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
  const located = day ? stopsOf(day).length : 0;
  const useGoogle = gm.enabled();
  root.innerHTML = `<div class="section-head"><h2>Map</h2><div class="toolbar small">
      <select data-act="day" aria-label="day"><option value="all">Everything</option>${days.map((d, i) => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${roman(i + 1)} · ${d.date ? fmtShort(d.date) : 'undated'}${d.city ? ` · ${esc(d.city)}` : ''}</option>`).join('')}</select>
      <label><input type="checkbox" class="check" data-layer="hotels" ${show.hotels ? 'checked' : ''}> stays</label>
      <label><input type="checkbox" class="check" data-layer="food" ${show.food ? 'checked' : ''}> food</label>
      <label><input type="checkbox" class="check" data-layer="spots" ${show.spots ? 'checked' : ''}> spots</label>
      ${day && located >= 2 ? `<button class="btn quiet" data-act="route">${cachedRoute(day) ? 'Redo walking route' : 'Walking route'}</button>` : ''}
      ${day && located >= 3 ? '<button class="btn quiet" data-act="optimize">Optimise order</button>' : ''}
      ${!day && days.some(needsRoute) ? '<button class="btn quiet" data-act="route-all">Walking times for every day</button>' : ''}
      ${hasRoutes() ? '<button class="btn danger" data-act="clear-routes" aria-label="Clear all fetched walking routes">Clear all</button>' : ''}
      <span class="muted small" data-route-note></span>
      ${unlocatedNote(missing)}
    </div></div>
    <form class="map-search" data-act="search"><input type="search" name="q" placeholder="${useGoogle ? 'Search Google Maps for a place to pin…' : 'Search for a place to pin…'}" autocomplete="off"><button class="btn quiet" type="submit">Find</button><span class="muted small" data-search-hint></span></form>
    <div class="map-wrap"><div id="map"></div></div>
    <div class="map-legend" data-legend></div>
    <p class="map-hint" data-map-note><span data-provider>${useGoogle ? 'Google Maps.' : gm.key() ? '' : 'OpenStreetMap. Add a Google Maps key under <a href="#trip">Settings</a> to use Google instead.'}</span> Tap anywhere on the map to drop a pin as a spot, a food place${day ? ' or a stop on this day' : ''}. Pins can be dragged. Each day has its own colour; numbered pins follow the day's order. A dashed line joins stops as the crow flies until the walking route has been fetched, then the solid line follows the streets and the times below are real. “Optimise order” reorders a day's stops into the shortest walk, keeping the first and last fixed. Every pin opens its place in Google Maps, where one tap on Save bookmarks it to your account.</p>`;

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
  const ab = root.querySelector('[data-act=route-all]');
  if (ab) ab.onclick = async () => { ab.disabled = true; const note = root.querySelector('[data-route-note]'); await routeAll((t) => { note.textContent = t; }); ab.remove(); draw(sel); };
  const fb = root.querySelector('[data-act=clear-routes]');
  if (fb) fb.onclick = () => { if (!confirm('Forget every fetched walking route and time? Stops stay where they are; lines go back to straight-line estimates until fetched again.')) return; forgetRoutes(); render(root); };
  root.querySelector('[data-act=search]').onsubmit = (e) => { e.preventDefault(); searchPlace(root, day); };
}

function invalidateWalks(o) {
  for (const d of trip.days) for (const it of d.items) if (it === o || (it.walk && it.walk.from === o.id)) it.walk = null;
}

function draw(sel) {
  if (!M) return;
  M.clear();
  const pts = [];
  const put = (o, label, cls, kind, color) => {
    M.marker(o, label, cls, popupHTML(o, kind), (lat, lng) => { o.lat = +lat.toFixed(6); o.lng = +lng.toFixed(6); invalidateWalks(o); save(true); draw(sel); }, color);
    pts.push([o.lat, o.lng]);
  };
  if (show.hotels) for (const h of trip.hotels.filter(hasCoords)) put(h, 'H', 'hotel', 'stay');
  if (show.food) for (const f of trip.food.filter(hasCoords)) put(f, 'f', 'food', f.tried ? 'food · tried' : 'food');
  if (show.spots) for (const s of trip.spots.filter(hasCoords)) put(s, 's', 'spot', s.visited ? 'spot · visited' : 'spot');
  const all = sortedDays();
  const days = sel === 'all' ? all : [dayById(sel)].filter(Boolean);
  for (const d of days) {
    const i = all.indexOf(d);
    const color = dayColor(i);
    const items = stopsOf(d);
    const label = `${roman(i + 1)}${d.date ? ` · ${fmtShort(d.date)}` : ''}`;
    items.forEach((it, k) => put(it, String(k + 1), 'day', label, color));
    if (items.length > 1) {
      const r = cachedRoute(d);
      if (r) M.line(r.line, { color, weight: 2.5, opacity: .85 }, false);
      else M.line(items.map((p) => [p.lat, p.lng]), { color, weight: 1.2, dashed: true }, false);
    }
  }
  M.fit(pts);
  legend(sel, all, days);
}

function legend(sel, all, days) {
  const el = rootEl && rootEl.querySelector('[data-legend]');
  if (!el) return;
  if (sel === 'all') {
    const rows = all.filter((d) => stopsOf(d).length).map((d) => {
      const i = all.indexOf(d);
      const n = stopsOf(d).length;
      const s = totalWalk(d);
      return `<a class="legend-day" href="#map/${d.id}"><span class="swatch" style="background:${dayColor(i)}"></span>${roman(i + 1)}${d.date ? ` · ${esc(fmtShort(d.date))}` : ''}${d.city ? ` · ${esc(d.city)}` : ''} <span class="muted">${n} stop${n === 1 ? '' : 's'}${s ? `, ${fmtDur(s)} on foot${cachedRoute(d) ? '' : ' est.'}` : ''}</span></a>`;
    });
    el.innerHTML = rows.join('');
    return;
  }
  const d = days[0];
  if (!d) { el.innerHTML = ''; return; }
  const legs = legsOf(d);
  const i = all.indexOf(d);
  el.innerHTML = legs.length ? `<ol class="legs"><li class="legs-head"><span class="swatch" style="background:${dayColor(i)}"></span>${fmtDur(legs.reduce((n, l) => n + l.s, 0))} on foot in total${legs.every((l) => l.routed) ? '' : ' (straight-line estimate until the walking route is fetched)'}</li>${legs.map((l, k) => `<li><span class="leg-n">${k + 1} → ${k + 2}</span><span class="leg-names">${esc(l.from.title)} to ${esc(l.to.title)}</span><span class="leg-time">${fmtDur(l.s)}, ${fmtDist(l.m)}${l.long ? ` · <a href="${transitLink(l.from, l.to)}" target="_blank" rel="noopener">long walk, transit?</a>` : ''}</span></li>`).join('')}</ol>` : '';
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
  if (stopsOf(d).length < 2) { btn.textContent = 'Needs two located stops'; return; }
  btn.textContent = 'Routing…';
  try {
    const r = await routeDay(d);
    draw(sel);
    btn.textContent = `${fmtDur(r.s)} on foot, ${fmtDist(r.m)} in total`;
  } catch { btn.textContent = 'Router unavailable'; }
}

async function optimize(sel, btn) {
  const d = dayById(sel);
  if (!d || !M) return;
  const located = stopsOf(d);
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
    try { await routeDay(d); } catch {}
    draw(sel);
    btn.textContent = `Reordered: ${fmtDur(r.s)} on foot, ${fmtDist(r.m)}`;
  } catch { btn.textContent = 'Router unavailable'; }
}
