import { trip, onChange, readShareHash, tripDates, isEmpty, currentId, allTrips, createTrip, setCurrent, sortedDays } from './store.js';
import { dayColor } from './routes.js';
import { icon } from './ui.js';
import { esc, fmtRange, todayISO, daysBetween } from './util.js';
import * as home from './views/home.js';
import * as today from './views/today.js';
import * as itinerary from './views/itinerary.js';
import * as mapview from './views/mapview.js';
import { food, spots } from './views/places.js';
import * as tickets from './views/tickets.js';
import * as mood from './views/mood.js';
import * as importview from './views/importview.js';
import * as tripview from './views/tripview.js';
import * as checklist from './views/checklist.js';
import * as suggest from './views/suggest.js';
import { retidy } from './importer.js';

retidy();

const routes = { home, today, itinerary, map: mapview, food, spots, tickets, mood, checklist, suggest, import: importview, trip: tripview };
// Seven sections plus Settings, which is the icon at the end. Food and Spots share the Places entry; Import and Suggestions are reached from Settings.
const NAV = [['today', 'Today'], ['itinerary', 'Itinerary'], ['map', 'Map'], ['food', 'Places'], ['tickets', 'Bookings'], ['checklist', 'Checklist'], ['mood', 'Moodboard'], ['trip', 'Settings']];
const NAV_OF = { spots: 'food', import: 'trip', suggest: 'trip' };

const nav = document.getElementById('nav');
let view = document.getElementById('view');
const foot = document.getElementById('foot');
const title = document.getElementById('trip-title');
const dates = document.getElementById('trip-dates');
const brand = document.getElementById('brand');
const ribbon = document.getElementById('ribbon');

function current() {
  const name = location.hash.replace(/^#/, '').split(/[?/]/)[0];
  if (!currentId || !name || name === 'home') return 'home';
  return routes[name] ? name : 'today';
}
function renderNav() {
  const c = NAV_OF[current()] || current();
  nav.innerHTML = NAV.map(([k, l]) => `<a href="#${k}" class="${k === c ? 'current' : ''}${k === 'trip' ? ' last' : ''}"${k === 'trip' ? ' aria-label="Settings" title="Settings"' : ''}>${k === 'trip' ? icon('settings') : l}</a>`).join('');
  const cur = nav.querySelector('.current');
  if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
}
// Where the trip stands today, shown beside the dates.
function status(r) {
  const t = todayISO();
  const total = daysBetween(r.start, r.end) + 1;
  if (t < r.start) { const n = daysBetween(t, r.start); return `${n} day${n === 1 ? '' : 's'} to go`; }
  if (t > r.end) return 'Finished';
  return `Day ${daysBetween(r.start, t) + 1} of ${total}`;
}
function renderHead() {
  const atHome = current() === 'home';
  document.body.classList.toggle('at-home', atHome);
  brand.innerHTML = atHome ? 'Pockets of Somewhere' : `${icon('left')}Trips`;
  title.textContent = atHome ? '' : trip.name || (isEmpty() ? 'A new trip' : 'Untitled trip');
  const r = atHome ? null : tripDates();
  dates.textContent = r ? `${fmtRange(r.start, r.end)} · ${status(r)}` : '';
  const t = todayISO();
  ribbon.innerHTML = atHome ? '' : sortedDays().map((d, i) => `<span class="${d.date === t ? 'today' : d.date && d.date > t ? 'later' : ''}" style="background:${dayColor(i)}"></span>`).join('');
}
function renderFoot() {
  foot.textContent = navigator.onLine ? '' : 'Offline. Changes are kept on this device.';
}
function freshView() {
  // Views attach click handlers to the view element itself; a new element per render drops the old ones.
  const next = view.cloneNode(false);
  view.replaceWith(next);
  view = next;
  return view;
}
function render() {
  renderNav();
  renderHead();
  routes[current()].render(freshView());
  renderFoot();
  window.scrollTo(0, 0);
}
let lastRoute = null;
window.addEventListener('hashchange', () => {
  if (/^#share=/.test(location.hash)) return handleShare();
  render();
  lastRoute = current();
});
onChange(() => {
  renderHead();
  renderFoot();
  if (current() !== 'map') { const y = window.scrollY; routes[current()].render(freshView()); window.scrollTo(0, y); }
});
// Menus close when one of their entries is used or when the click lands anywhere else.
document.addEventListener('click', (e) => {
  for (const m of document.querySelectorAll('details.menu[open]')) if (!m.contains(e.target) || e.target.closest('.menu-list')) m.removeAttribute('open');
});
window.addEventListener('online', renderFoot);
window.addEventListener('offline', renderFoot);

// A share link adds the trip to this device, or replaces the trip of the same name after asking.
function handleShare() {
  const shared = readShareHash();
  if (!shared) { alert('That share link could not be read.'); history.replaceState(null, '', location.pathname + '#home'); render(); return; }
  const twin = shared.name ? allTrips().find((x) => x.trip.name === shared.name) : null;
  let id;
  if (twin) {
    if (!confirm(`Replace “${shared.name}” on this device with the shared copy?`)) { history.replaceState(null, '', location.pathname + '#home'); render(); return; }
    localStorage.setItem(`pos.trip.${twin.id}`, JSON.stringify(shared));
    id = twin.id;
  } else id = createTrip(shared);
  setCurrent(id);
  history.replaceState(null, '', location.pathname + '#today');
  location.reload();
}

if (/^#share=/.test(location.hash)) handleShare(); else render();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
