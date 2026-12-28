// Home: one card per trip on this device. Opening a card makes that trip the current one.
import { allTrips, createTrip, setCurrent, currentId, tripDates, cities } from '../store.js';
import { esc, fmtRange, todayISO, daysBetween } from '../util.js';
import { openEditor } from '../editor.js';
import { getBlob } from '../idb.js';

const TINTS = ['#e9d8cf', '#d5dfe3', '#dfe3d0', '#ecdfc4', '#e3d5df', '#d3e2dc'];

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
  if (t < r.start) { const n = daysBetween(t, r.start); return n === 1 ? 'Starts tomorrow' : `In ${n} days`; }
  if (t > r.end) return 'Past';
  return `Day ${daysBetween(r.start, t) + 1} of ${daysBetween(r.start, r.end) + 1}, happening now`;
}

function cardHTML({ id, trip: t }, i) {
  const r = tripDates(t);
  const cs = cities(t);
  const days = t.days.length;
  const places = t.food.length + t.spots.length;
  const facts = [days ? `${days} day${days === 1 ? '' : 's'}` : '', places ? `${places} place${places === 1 ? '' : 's'}` : '', cs.slice(0, 4).join(', ') + (cs.length > 4 ? '…' : '')].filter(Boolean).join(' · ');
  const cover = t.mood.find((m) => m.src || m.blob);
  const now = r && todayISO() >= r.start && todayISO() <= r.end;
  return `<a class="trip-card${now ? ' now' : ''}" href="#today" data-open="${id}">
    <div class="cover" style="background-color:${TINTS[i % TINTS.length]}"${cover && cover.blob ? ` data-blob="${esc(cover.blob)}"` : ''}>${cover && cover.src ? `<img src="${esc(cover.src)}" alt="" loading="lazy">` : ''}<span class="initial">${esc((t.name || 'T').trim().charAt(0).toUpperCase())}</span></div>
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
    <div class="home-head"><h1>Your trips</h1><button class="btn" data-act="new">New trip</button></div>
    ${trips.length ? `<div class="trip-grid">${trips.map(cardHTML).join('')}</div>` : '<p class="empty">No trips yet. Start one with “New trip”, then add days by hand or import a spreadsheet.</p>'}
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
