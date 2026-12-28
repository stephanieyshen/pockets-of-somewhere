import { trip, save, add, sortedDays, sortedItems, dayById, nextSeq, findDay } from '../store.js';
import { esc, fmtShort, hasCoords, mapsLink, fmtDur, fmtDist, uid, todayISO } from '../util.js';
import { optimizeRoute, locate } from '../geo.js';
import { dayColor, cachedRoute, legsOf, routeDay, routeAll, needsRoute, transitLink, stopsOf, hasRoutes, forgetRoutes } from '../routes.js';
import * as gm from '../gmaps.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { menu } from '../ui.js';
import { locateAll, targets, recheckAll } from '../locate.js';

const show = { food: true, spots: true, hotels: true };
let M = null;        // active map adapter
let rootEl = null;

const TYPE_COLOR = { hotel: '#23201c', food: '#d9822b', spot: '#3f7fb5' };
function pinHTML(label, cls, color) { return `<div class="pin ${cls}"${color ? ` style="background:${color}"` : ''}>${label}</div>`; }
function pinSVG(label, cls, color, small) {
  const n = small ? 24 : 34, r = n / 2;
  const fill = color || TYPE_COLOR[cls] || '#23201c';
  const shape = cls === 'hotel' ? `<rect x="2" y="2" width="${n - 4}" height="${n - 4}" rx="7" fill="${fill}" stroke="#fff" stroke-width="2.5"/>` : `<circle cx="${r}" cy="${r}" r="${r - 2}" fill="${fill}" stroke="#fff" stroke-width="2.5"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}">${shape}<text x="${r}" y="${r + (small ? 3.5 : 4.5)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${small ? 10 : 13}" fill="#fff">${esc(label)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
function popupHTML(o, kind) {
  const name = o.name || o.title || '';
  const lines = [`<strong>${esc(name)}</strong>`];
  if (kind) lines.push(`<span class="label">${esc(kind)}</span>`);
  if (o.time) lines.push(esc(o.time));
  if (o.address) lines.push(esc(o.address));
  if (o.cuisine) lines.push(esc(o.cuisine));
  if (o.tags) lines.push(esc(o.tags));
  if (o.rating) lines.push(`Rated ${esc(o.rating)} on Google`);
  lines.push(`<a href="${mapsLink(o)}" target="_blank" rel="noopener">Open in Google Maps</a>`);
  return lines.join('<br>');
}

// ---- Leaflet adapter (no key needed) ----
function leafletAdapter(el) {
  const map = L.map(el, { zoomControl: true, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19 }).addTo(map);
  const layer = L.layerGroup().addTo(map), routes = L.layerGroup().addTo(map);
  const marks = new Map();
  return {
    name: 'osm',
    clear() { layer.clearLayers(); routes.clearLayers(); marks.clear(); },
    clearRoutes() { routes.clearLayers(); },
    marker(o, label, cls, html, onDrag, color, opts = {}) {
      const size = opts.small ? 22 : 30;
      const m = L.marker([o.lat, o.lng], { icon: L.divIcon({ className: 'pin-wrap', html: pinHTML(label, cls + (opts.small ? ' small' : ''), color), iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2 - 2] }), draggable: true, zIndexOffset: opts.small ? 0 : 500 }).bindPopup(html);
      const name = o.name || o.title || '';
      if (name) m.bindTooltip(esc(name), { permanent: !!opts.showName, direction: 'right', offset: [size / 2 + 2, 0], className: 'pin-label' });
      m.on('dragend', () => { const p = m.getLatLng(); onDrag(p.lat, p.lng); });
      layer.addLayer(m);
      marks.set(o.id, m);
    },
    line(pts, style, isRoute) { (isRoute ? routes : layer).addLayer(L.polyline(pts, { color: style.color, weight: style.weight, dashArray: style.dashed ? '4 8' : null, opacity: style.opacity ?? .9 })); },
    fit(pts) { if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 16 }); else map.setView([20, 0], 2); },
    focus(id) { const m = marks.get(id); if (!m) return; map.setView(m.getLatLng(), Math.max(map.getZoom(), 15)); m.openPopup(); },
    onClick(fn) { map.on('click', (e) => fn(e.latlng.lat, e.latlng.lng)); },
    popup(lat, lng, el) { const p = L.popup({ closeButton: true }).setLatLng([lat, lng]).setContent(el).openOn(map); return () => map.closePopup(p); },
    center() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
    destroy() { map.remove(); },
  };
}

// ---- Google Maps adapter ----
function googleAdapter(el) {
  const g = window.google.maps;
  const map = new g.Map(el, { center: { lat: 20, lng: 0 }, zoom: 2, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: true, gestureHandling: 'greedy', backgroundColor: '#f3f1ec' });
  let overlays = [], routes = [], info = null;
  const marks = new Map();
  const drop = (arr) => { for (const o of arr) o.setMap(null); arr.length = 0; };
  return {
    name: 'google',
    clear() { drop(overlays); drop(routes); marks.clear(); if (info) info.close(); },
    clearRoutes() { drop(routes); },
    marker(o, label, cls, html, onDrag, color, opts = {}) {
      const n = opts.small ? 24 : 34;
      const m = new g.Marker({ position: { lat: o.lat, lng: o.lng }, map, draggable: true, zIndex: opts.small ? 1 : 500, icon: { url: pinSVG(label, cls, color, opts.small), anchor: new g.Point(n / 2, n / 2), scaledSize: new g.Size(n, n) }, title: o.name || o.title || '' });
      m.addListener('click', () => { if (info) info.close(); info = new g.InfoWindow({ content: `<div class="gm-popup">${html}</div>` }); info.open({ map, anchor: m }); });
      m.addListener('dragend', () => { const p = m.getPosition(); onDrag(p.lat(), p.lng()); });
      marks.set(o.id, m);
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
      map.fitBounds(b, 50);
      g.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 16) map.setZoom(16); });
    },
    focus(id) { const m = marks.get(id); if (!m) return; map.panTo(m.getPosition()); if (map.getZoom() < 15) map.setZoom(15); g.event.trigger(m, 'click'); },
    // a tap on one of Google's own place icons carries its place id; Google's default card is replaced by ours
    onClick(fn) { map.addListener('click', (e) => { if (e.placeId) e.stop(); fn(e.latLng.lat(), e.latLng.lng(), e.placeId || ''); }); },
    popup(lat, lng, el) { if (info) info.close(); info = new g.InfoWindow({ content: el, position: { lat, lng } }); info.open({ map }); return () => info.close(); },
    center() { const c = map.getCenter(); return { lat: c.lat(), lng: c.lng() }; },
    destroy() { drop(overlays); drop(routes); el.innerHTML = ''; },
  };
}

const dayName = (d, i) => `Day ${i + 1}${d.date ? ` · ${fmtShort(d.date)}` : ''}${d.city ? ` · ${d.city}` : ''}`;

// With no day in the address the map opens on today's day when the trip is under way, otherwise on the whole trip.
function selection() {
  const part = location.hash.split('/')[1];
  if (part) return dayById(part) ? part : 'all';
  const d = findDay(todayISO());
  return d && stopsOf(d).length ? d.id : 'all';
}

export function render(root) {
  rootEl = root;
  const sel = selection();
  const days = sortedDays();
  const day = dayById(sel);
  const missing = targets().filter((t) => t.o).length;
  const located = day ? stopsOf(day).length : 0;
  const useGoogle = gm.enabled();
  const chip = (k, label) => `<label class="chip-toggle${show[k] ? ' on' : ''}"><input type="checkbox" data-layer="${k}" ${show[k] ? 'checked' : ''}><span class="dot" style="background:${show[k] ? TYPE_COLOR[k === 'hotels' ? 'hotel' : k === 'spots' ? 'spot' : 'food'] : ''}"></span>${label}</label>`;
  root.innerHTML = `<div class="section-head"><h2>Map</h2><div class="toolbar">
      ${chip('hotels', 'Stays')}${chip('food', 'Food')}${chip('spots', 'Spots')}
      ${menu([
        day && located >= 2 ? '<button data-act="route">Refresh the walking route</button>' : '',
        day && located >= 3 ? '<button data-act="optimize">Shortest order for this day</button>' : '',
        !day && days.some(needsRoute) ? '<button data-act="route-all">Walking times for every day</button>' : '',
        (day ? located : days.some((d) => stopsOf(d).length)) ? `<button data-act="recheck">${day ? "Check this day's pins again" : 'Check every pin again'}</button>` : '',
        hasRoutes() ? '<button class="danger" data-act="clear-routes">Forget walking routes</button>' : '',
      ], 'More for the map')}
    </div></div>
    ${days.length ? `<div class="day-strip"><a class="day-chip${day ? '' : ' current'}" href="#map/all"><b>All days</b>whole trip</a>${days.map((d, i) => `<a class="day-chip${d.id === sel ? ' current' : ''}" href="#map/${d.id}"><b><span class="swatch" style="background:${dayColor(i)}"></span>Day ${i + 1}</b>${d.date ? esc(fmtShort(d.date)) : 'undated'}${d.city ? ` · ${esc(d.city)}` : ''}</a>`).join('')}</div>` : ''}
    ${missing ? `<div class="map-banner"><span>${missing} place${missing === 1 ? ' is' : 's are'} missing from the map or far from the trip</span><button class="btn" data-act="locate">Locate ${missing === 1 ? 'it' : 'them'}</button><span class="muted small" data-progress></span></div>` : ''}
    <div class="map-layout"><div class="map-wrap"><div id="map-canvas"></div></div>
      <aside class="map-side"><form class="map-search" data-act="search"><input type="search" name="q" placeholder="Search a place to add" autocomplete="off" aria-label="Search for a place"></form><div class="muted small" data-search-hint></div><div class="map-list" data-list></div></aside></div>
    <p class="map-hint"><span data-route-note></span> <span data-provider></span> Tap the map to add a place there. Drag a pin to correct its position.</p>`;

  const cur = root.querySelector('.day-strip .current');
  if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (M) { try { M.destroy(); } catch {} M = null; }
  const el = root.querySelector("#map-canvas");
  const start = (adapter) => { M = adapter; draw(sel); M.onClick((lat, lng, placeId) => (placeId ? showPlace(placeId, lat, lng, day) : dropPin(lat, lng, day))); autoRoute(sel); };
  if (useGoogle) {
    el.innerHTML = '<p class="muted" style="padding:1rem">Loading Google Maps…</p>';
    gm.load().then(() => { if (rootEl !== root || !document.body.contains(el)) return; el.innerHTML = ''; start(googleAdapter(el)); })
      .catch(() => { el.innerHTML = ''; root.querySelector('[data-provider]').innerHTML = '<span class="star">Google Maps could not load, so this is OpenStreetMap.</span>'; start(leafletAdapter(el)); });
  } else start(leafletAdapter(el));
  window.addEventListener('pos:gmaps-failed', () => { if (rootEl === root && M && M.name === 'google') { M.destroy(); root.querySelector('[data-provider]').innerHTML = `<span class="star">${esc(gm.failed)}</span> Showing OpenStreetMap instead.`; start(leafletAdapter(el)); } }, { once: true });

  root.querySelectorAll('[data-layer]').forEach((cb) => { cb.onchange = () => { show[cb.dataset.layer] = cb.checked; render(root); }; });
  const note = root.querySelector('[data-route-note]');
  root.addEventListener('click', async (e) => {
    const stop = e.target.closest('[data-focus]');
    if (stop && M) { M.focus(stop.dataset.focus); if (window.innerWidth <= 760) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'route') drawRoute(sel, note);
    if (act === 'optimize') optimize(sel, note);
    if (act === 'route-all') { await routeAll((t) => { note.textContent = t; }); draw(sel); }
    if (act === 'clear-routes') { if (!confirm('Forget every fetched walking route and time? Stops stay where they are; lines go back to straight-line estimates until fetched again.')) return; forgetRoutes(); render(root); }
    if (act === 'recheck') { await recheckAll(day ? [day] : sortedDays(), !day, note); draw(sel); }
    if (act === 'locate') { await locateAll(root.querySelector('[data-progress]'), btn); if (rootEl === root) setTimeout(() => { if (rootEl === root && document.body.contains(el)) render(root); }, 1500); }
  });
  root.querySelector('[data-act=search]').onsubmit = (e) => { e.preventDefault(); searchPlace(root, day); };
}

// A day's street route is fetched once when the day is first shown, so the line follows streets without a button.
async function autoRoute(sel) {
  const d = dayById(sel);
  if (!d || !needsRoute(d) || !navigator.onLine) return;
  const adapter = M;
  try { await routeDay(d); if (M === adapter && rootEl && document.body.contains(rootEl)) draw(sel, false); } catch {}
}

function invalidateWalks(o) {
  for (const d of trip.days) for (const it of d.items) if (it === o || (it.walk && it.walk.from === o.id)) it.walk = null;
}

const sameCity = (o, city) => !city || !o.city || o.city.trim().toLowerCase() === city.trim().toLowerCase();

// The stays that belong to a day: every stay whose dates include it, so a day of checking out of one and into
// another has both. A day outside every stay (a flight before the first check-in) gets the next stay to check in,
// or the last one after the trip. Stays without dates show on days in their city.
function staysOf(day) {
  const date = day.date;
  const dated = trip.hotels.filter((h) => h.checkIn || h.checkOut);
  const undated = trip.hotels.filter((h) => !h.checkIn && !h.checkOut && day.city && h.city && sameCity(h, day.city));
  if (!date) return trip.hotels.filter((h) => day.city && h.city && sameCity(h, day.city));
  const from = (h) => h.checkIn || h.checkOut, to = (h) => h.checkOut || h.checkIn;
  let on = dated.filter((h) => from(h) <= date && date <= to(h));
  if (!on.length && !undated.length) {
    const next = dated.filter((h) => from(h) > date).sort((a, b) => from(a).localeCompare(from(b)))[0];
    const prev = dated.filter((h) => to(h) < date).sort((a, b) => to(b).localeCompare(to(a)))[0];
    on = next || prev ? [next || prev] : [];
  }
  return [...on, ...undated];
}

// What the current view shows: the day's own stops, its stays and same-city places, or everything.
function visible(sel) {
  const all = sortedDays();
  const day = dayById(sel);
  return {
    all, day,
    days: day ? [day] : all,
    hotels: !show.hotels ? [] : day ? staysOf(day) : trip.hotels,
    food: !show.food ? [] : trip.food.filter((f) => !day || sameCity(f, day.city)),
    spots: !show.spots ? [] : trip.spots.filter((x) => !day || sameCity(x, day.city)),
  };
}

function draw(sel, refit = true) {
  if (!M) return;
  M.clear();
  const v = visible(sel);
  const main = [], side = [];
  const put = (o, label, cls, kind, color, opts = {}) => {
    M.marker(o, label, cls, popupHTML(o, kind), (lat, lng) => { o.lat = +lat.toFixed(6); o.lng = +lng.toFixed(6); o.pinned = true; invalidateWalks(o); save(true); draw(sel, false); }, color, opts);
    (opts.small ? side : main).push([o.lat, o.lng]);
  };
  for (const f of v.food.filter(hasCoords)) put(f, 'F', 'food', f.tried ? 'food · tried' : 'food', null, { small: true });
  for (const x of v.spots.filter(hasCoords)) put(x, 'S', 'spot', x.visited ? 'spot · visited' : 'spot', null, { small: true });
  for (const h of v.hotels.filter(hasCoords)) put(h, 'H', 'hotel', 'stay', null, { showName: !!v.day });
  for (const d of v.days) {
    const i = v.all.indexOf(d);
    const color = dayColor(i);
    const items = stopsOf(d);
    items.forEach((it, k) => put(it, String(k + 1), 'stop', dayName(d, i), color, { showName: !!v.day && items.length <= 14 }));
    if (items.length > 1) {
      const r = cachedRoute(d);
      if (r) M.line(r.line, { color, weight: 4, opacity: .8 }, false);
      else M.line(items.map((p) => [p.lat, p.lng]), { color, weight: 2.5, dashed: true }, false);
    }
  }
  if (refit) M.fit(main.length ? main : side);
  list(v);
}

function list(v) {
  const el = rootEl && rootEl.querySelector('[data-list]');
  if (!el) return;
  const row = (o, dot, sub) => `<button class="stop${hasCoords(o) ? '' : ' off'}" ${hasCoords(o) ? `data-focus="${o.id}"` : 'disabled'}>${dot}<span>${esc(o.name || o.title || '')}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const dot = (label, color, cls = '') => `<span class="dot-pin ${cls}"${color ? ` style="background:${color}"` : ''}>${label}</span>`;
  const out = [];
  for (const d of v.days) {
    const i = v.all.indexOf(d);
    const color = dayColor(i);
    const items = sortedItems(d);
    if (!v.day && !items.length) continue;
    out.push(`<h4>${v.day ? esc(dayName(d, i)) : `<a href="#map/${d.id}">${esc(dayName(d, i))}</a>`}</h4>`);
    const legs = legsOf(d);
    if (legs.length) out.push(`<div class="total">${legs.every((l) => l.routed) ? '' : 'About '}${fmtDur(legs.reduce((n, l) => n + l.s, 0))} of walking</div>`);
    let n = 0;
    for (const it of items) {
      const on = hasCoords(it) && it.kind !== 'transit';
      if (on) {
        const leg = legs.find((l) => l.to === it);
        if (leg && v.day) out.push(`<div class="leg">${leg.routed ? '' : 'about '}${fmtDur(leg.s)} walk · ${fmtDist(leg.m)}${leg.long ? ` · <a href="${transitLink(leg.from, leg.to)}" target="_blank" rel="noopener">transit</a>` : ''}</div>`);
        n++;
        out.push(row(it, dot(n, color), esc(it.time || '')));
      } else if (v.day) out.push(row({ title: it.title }, dot('–', null, 'none'), it.kind === 'transit' ? esc(it.time || 'travel') : 'not on the map'));
    }
    if (v.day && !items.length) out.push('<div class="total">No stops on this day yet</div>');
  }
  const group = (title, arr, label, cls) => { if (arr.length) out.push(`<h4>${title}</h4>`, ...arr.map((o) => row(o, dot(label, TYPE_COLOR[cls]), hasCoords(o) ? esc(o.city || '') : 'not on the map'))); };
  group('Stays', v.hotels, 'H', 'hotel');
  group('Food', v.food, 'F', 'food');
  group('Spots', v.spots, 'S', 'spot');
  el.innerHTML = out.join('') || '<div class="total">Nothing to show yet. Add stops to the itinerary or search for a place.</div>';
}

function addMenu(lat, lng, day, prefill = {}) {
  const el = document.createElement('div');
  el.className = 'map-popup';
  el.innerHTML = `<span class="label">${prefill.name ? esc(prefill.name) : 'Add a pin here'}</span>${prefill.address ? `<div class="small muted">${esc(prefill.address)}</div>` : ''}${prefill.rating != null && prefill.count != null ? `<div class="small">Rated ${esc(prefill.rating)} by ${esc(Number(prefill.count).toLocaleString())} on Google</div>` : ''}${(prefill.reviews || []).length ? `<div class="reviews small">${prefill.reviews.map((r) => `<p><b>${r.rating != null ? `${esc(r.rating)}/5 · ` : ''}${esc(r.author)}${r.when ? `, ${esc(r.when)}` : ''}</b><br>${esc(r.text)}</p>`).join('')}</div>` : ''}<button class="btn quiet" data-k="spots">Spot</button><button class="btn quiet" data-k="food">Food</button>${day ? `<button class="btn quiet" data-k="item">Stop on ${day.date ? fmtShort(day.date) : 'this day'}</button>` : ''}${prefill.mapsUrl ? `<br><a class="small" href="${esc(prefill.mapsUrl)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ''}`;
  const close = M.popup(lat, lng, el);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    close();
    const k = b.dataset.k;
    const city = day ? day.city : '';
    const extra = { address: prefill.address || '' };
    if (k === 'item') {
      openEditor({ title: 'New stop', fields: FIELDS.item, values: { kind: 'sight', title: prefill.name || '', link: prefill.mapsUrl || '', lat, lng, ...extra }, locate: true, onSave: (v) => { day.items.push({ id: uid(), done: false, seq: nextSeq(day), pinned: true, ...v }); save(true); draw(day.id); } });
    } else {
      const values = k === 'food' ? { city, name: prefill.name || '', link: prefill.mapsUrl || '', lat, lng, ...extra } : { city, name: prefill.name || '', maps: prefill.mapsUrl || '', rating: prefill.rating ?? null, lat, lng, ...extra };
      openEditor({ title: k === 'food' ? 'New food spot' : 'New spot', fields: k === 'food' ? FIELDS.food : FIELDS.spot, values, locate: true, onSave: (v) => { add(k, { ...v, pinned: true }); draw(day ? day.id : 'all'); } });
    }
  });
}
// A Google place icon was tapped: its rating and reviews, with the same buttons as any other pin to add.
async function showPlace(placeId, lat, lng, day) {
  const adapter = M;
  try {
    const p = await gm.placeDetails(placeId);
    if (M !== adapter) return;
    addMenu(p.lat ?? lat, p.lng ?? lng, day, p);
  } catch (e) { console.warn('google place', e); if (M === adapter) dropPin(lat, lng, day); }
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

async function drawRoute(sel, note) {
  const d = dayById(sel);
  if (!d || !M) return;
  note.textContent = 'Working out the walking route…';
  try {
    const r = await routeDay(d);
    draw(sel);
    note.textContent = `${fmtDur(r.s)} on foot, ${fmtDist(r.m)} in total.`;
  } catch { note.textContent = 'The router is unavailable right now.'; }
}

async function optimize(sel, note) {
  const d = dayById(sel);
  if (!d || !M) return;
  const located = stopsOf(d);
  const timed = located.filter((it) => it.time).length;
  if (!confirm(`Reorder ${located.length} stops into the shortest walk? The first and last stop stay where they are.${timed ? ` ${timed} of them have times, which are kept as written, so check any ticketed entries afterwards.` : ''}`)) return;
  note.textContent = 'Working out the shortest order…';
  try {
    const r = await optimizeRoute(located);
    const before = located.map((p) => p.seq).sort((a, b) => a - b);
    const ordered = r.order.map((i) => located[i]);
    ordered.forEach((p, k) => { p.seq = before[k]; p.walk = k ? { from: ordered[k - 1].id, ...r.legs[k - 1] } : null; });
    save(true);
    try { await routeDay(d); } catch {}
    draw(sel);
    note.textContent = `Reordered: ${fmtDur(r.s)} on foot, ${fmtDist(r.m)}.`;
  } catch { note.textContent = 'The router is unavailable right now.'; }
}
