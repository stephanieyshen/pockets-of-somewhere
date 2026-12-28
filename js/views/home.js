// Home: one card per trip on this device. Opening a card makes that trip the current one.
import { allTrips, createTrip, setCurrent, currentId, tripDates, cities } from '../store.js';
import { esc, fmtRange, todayISO, daysBetween, hasCoords } from '../util.js';
import { dayColor } from '../routes.js';
import { openEditor } from '../editor.js';
import { getBlob } from '../idb.js';

// The cover of a trip without a picture: its route drawn from where each day happens, one dot per place in the day's colour.
function sketch(t) {
  const days = [...t.days].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const raw = [];
  days.forEach((d, i) => {
    const on = d.items.filter(hasCoords);
    const p = on.length ? { lat: on.reduce((n, x) => n + x.lat, 0) / on.length, lng: on.reduce((n, x) => n + x.lng, 0) / on.length } : t.cityCoords[(d.city || '').trim()];
    if (p && hasCoords(p)) raw.push({ lat: p.lat, lng: p.lng, i, city: d.city || '' });
  });
  if (raw.length < 2) return '';
  const k = Math.cos((raw.reduce((n, p) => n + p.lat, 0) / raw.length) * Math.PI / 180);
  const xs = raw.map((p) => p.lng * k), ys = raw.map((p) => -p.lat);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  if (!span) return '';
  const W = 320, H = 200, pad = 44, scale = Math.min((W - 2 * pad) / (Math.max(...xs) - minX || span), (H - 2 * pad) / (Math.max(...ys) - minY || span));
  const offX = (W - (Math.max(...xs) - minX) * scale) / 2, offY = (H - (Math.max(...ys) - minY) * scale) / 2;
  const pts = [];
  raw.forEach((p, n) => {
    const x = offX + (xs[n] - minX) * scale, y = offY + (ys[n] - minY) * scale;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(last.x - x, last.y - y) > 14) pts.push({ x, y, i: p.i, city: p.city });   // days in the same place share one dot
  });
  if (pts.length < 2) return '';
  const label = pts.length <= 6;
  return `<svg class="sketch" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <polyline points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="1 6" stroke-linecap="round"/>
    ${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${dayColor(p.i)}" stroke="#fdfbf7" stroke-width="2"/>${label && p.city ? `<text x="${(p.x + (p.x > W - 96 ? -10 : 10)).toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="${p.x > W - 96 ? 'end' : 'start'}" font-size="11" fill="currentColor">${esc(p.city)}</text>` : ''}`).join('')}
  </svg>`;
}

// Opens a trip. A different trip needs a reload so every module starts from its data.
export function openTrip(id, route = 'today') {
  const same = id === currentId;
  setCurrent(id);
  location.hash = `#${route}`;
  if (!same) location.reload();
}

function when(r) {
  if (!r) return 'No dates yet';
  const t = todayISO();
  if (t < r.start) { const n = daysBetween(t, r.start); return n === 1 ? 'Starts tomorrow' : `Starts in ${n} days`; }
  if (t > r.end) return 'Finished';
  return `Day ${daysBetween(r.start, t) + 1} of ${daysBetween(r.start, r.end) + 1}, under way`;
}

function cardHTML({ id, trip: t }) {
  const r = tripDates(t);
  const cs = cities(t);
  const days = t.days.length;
  const places = t.food.length + t.spots.length;
  const facts = [days ? `${days} day${days === 1 ? '' : 's'}` : '', places ? `${places} place${places === 1 ? '' : 's'}` : '', cs.slice(0, 4).join(', ') + (cs.length > 4 ? '…' : '')].filter(Boolean).join(' · ');
  const cover = t.mood.find((m) => m.src || m.blob);
  const now = r && todayISO() >= r.start && todayISO() <= r.end;
  return `<a class="trip-card${now ? ' now' : ''}" href="#today" data-open="${id}">
    <div class="cover"${cover && cover.blob ? ` data-blob="${esc(cover.blob)}"` : ''}>${cover && cover.src ? `<img src="${esc(cover.src)}" alt="" loading="lazy">` : ''}${sketch(t) || `<span class="initial">${esc((t.name || 'T').trim().charAt(0).toUpperCase())}</span>`}</div>
    <div class="card-body">
      <h3>${esc(t.name || 'Untitled trip')}</h3>
      <div class="muted">${r ? esc(fmtRange(r.start, r.end)) : 'Dates not set'}</div>
      ${facts ? `<div class="muted small">${esc(facts)}</div>` : ''}
      <div class="when small">${esc(when(r))}</div>
    </div></a>`;
}

export function render(root) {
  const t = todayISO();
  const rank = (x) => { const r = tripDates(x.trip); return !r ? '9' : r.end >= t ? `0${r.start}` : `5${9e7 - Number(r.end.replace(/-/g, ''))}`; };   // upcoming by start, then past, newest first, undated last
  const trips = allTrips().sort((a, b) => rank(a).localeCompare(rank(b)));
  root.innerHTML = `<section class="home">
    <div class="home-head"><h1>Trips</h1><button class="btn" data-act="new">New trip</button></div>
    ${trips.length ? `<div class="trip-grid">${trips.map(cardHTML).join('')}</div>` : '<p class="empty">No trips yet. Start one with New trip, then add days by hand or import a spreadsheet</p>'}
  </section>`;
  root.querySelectorAll('[data-blob]').forEach(async (el) => {
    const b = await getBlob(el.dataset.blob);
    if (b) { const img = new Image(); img.alt = ''; img.src = URL.createObjectURL(b); el.prepend(img); }
  });
  root.querySelectorAll('.cover img').forEach((img) => { img.onerror = () => img.remove(); });
  root.addEventListener('click', (e) => {
    const card = e.target.closest('[data-open]');
    if (card) { e.preventDefault(); openTrip(card.dataset.open); return; }
    if (e.target.closest('[data-act=new]')) {
      openEditor({
        title: 'New trip', saveLabel: 'Create',
        fields: [{ key: 'name', label: 'Name', req: true, placeholder: 'e.g. Spain in December' }, { key: 'start', label: 'First day', type: 'date', half: true }, { key: 'end', label: 'Last day', type: 'date', half: true }],
        onSave: (v) => openTrip(createTrip(v)),
      });
    }
  });
}
