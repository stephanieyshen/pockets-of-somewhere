import { trip, findDay, hotelOn, tripDates, sortedDays, isEmpty } from '../store.js';
import { esc, fmtDate, relDays, todayISO, addDays, daysBetween, hasCoords, mapsLink, linkify, fmtShort } from '../util.js';
import { dayHTML, bind, nextItemId } from './itinerary.js';
import { weather } from '../geo.js';
import { placeLinks, notesHTML, empty, icon } from '../ui.js';
import { pending, itemHTML as checkHTML, bind as bindChecks } from './checklist.js';

let viewDate = null;

function defaultDate() {
  const t = todayISO();
  const r = tripDates();
  if (!r) return t;
  if (t < r.start) return r.start;
  if (t > r.end) return r.end;
  return t;
}

export function render(root) {
  const date = viewDate || defaultDate();
  viewDate = date;
  const day = findDay(date);
  const hotel = hotelOn(date);
  const tix = trip.tickets.filter((t) => t.date === date).sort((a, b) => (a.depart || '').localeCompare(b.depart || ''));
  const city = (day && day.city) || (hotel && hotel.city) || '';
  const days = sortedDays();
  const idx = day ? days.indexOf(day) : -1;
  const r = tripDates();
  const t = todayISO();
  let lede = '';
  if (r && t < r.start) lede = `The trip starts ${relDays(r.start)}.`;
  else if (r && t > r.end) lede = `The trip ended ${relDays(r.end)}.`;

  const food = trip.food.filter((f) => !f.tried && (!city || (f.city || '').toLowerCase() === city.toLowerCase()));
  const spots = trip.spots.filter((s) => !s.visited && (!city || (s.city || '').toLowerCase() === city.toLowerCase()));
  const sorted = (arr, flag) => [...arr].sort((a, b) => (b[flag] ? 1 : 0) - (a[flag] ? 1 : 0));
  const before = r && t < r.start;
  const todo = before ? pending(10) : pending(6, true);

  root.innerHTML = `<div>
    <div class="section-head">
      <h2>${esc(fmtDate(date))} <span class="muted small">${esc(relDays(date))}</span></h2>
      <div class="date-nav"><button data-act="prev" aria-label="previous day" title="Previous day">${icon('left')}</button><input type="date" value="${date}" data-act="date" aria-label="date"><button data-act="next" aria-label="next day" title="Next day">${icon('right')}</button></div>
    </div>
    ${lede ? `<p class="muted">${lede}</p>` : ''}
    ${isEmpty() || (!trip.days.length && !trip.hotels.length && !trip.tickets.length) ? `<div class="start-steps">
      <a href="#import"><b>Import a spreadsheet</b><span>Bring in a plan you already have as .xlsx or .csv</span></a>
      <a href="#itinerary"><b>Plan day by day</b><span>Add days and the stops on each</span></a>
      <a href="#tickets"><b>Add bookings</b><span>Stays, flights and trains</span></a>
    </div>` : ''}
    <div class="today-grid">
      <div>
        ${todo.length ? `<h3>${before ? 'Before you go' : 'Due now'} <a class="small muted" href="#checklist">checklist</a></h3><ul class="rows compact">${todo.map(checkHTML).join('')}</ul>` : ''}
        ${day ? dayHTML(day, idx, { nowId: nextItemId(day) }) : empty(`Nothing planned for this day. <a href="#itinerary">Open the itinerary</a>`)}
        ${food.length ? `<h3>Still to eat${city ? ` in ${esc(city)}` : ''}</h3><ul class="rows compact">${sorted(food, 'must').slice(0, 8).map((f) => `<li class="row"><span class="name">${f.must ? `<span class="star">${icon('star', 'must try')}</span>` : ''}${esc(f.name)}${f.cuisine ? `<span class="muted"> · ${esc(f.cuisine)}</span>` : ''}</span><span class="links">${placeLinks(f)}</span></li>`).join('')}</ul>` : ''}
        ${spots.length ? `<h3>Still to see${city ? ` in ${esc(city)}` : ''}</h3><ul class="rows compact">${spots.slice(0, 8).map((s) => `<li class="row"><span class="name">${esc(s.name)}${s.tags ? `<span class="muted"> · ${esc(s.tags)}</span>` : ''}</span><span class="links">${placeLinks(s, [['Maps', s.maps], ['Instagram', s.insta], ['TikTok', s.tiktok]])}</span></li>`).join('')}</ul>` : ''}
      </div>
      <aside class="today-side">
        <div class="block"><div class="label">Weather${city ? ` · ${esc(city)}` : ''}</div><div id="wx" class="weather muted small">Checking…</div></div>
        <div class="block"><div class="label">Tonight</div>${hotel ? `
          <div class="name">${esc(hotel.name)}</div>
          ${hotel.address ? `<div class="small">${esc(hotel.address)}</div>` : ''}
          <div class="small muted">${hotel.checkIn === date ? 'Check-in today' : hotel.checkOut === addDays(date, 1) ? 'Check-out tomorrow' : ''}${hotel.confirmation ? ` · <span class="conf">${esc(hotel.confirmation)}</span>` : ''}</div>
          <div class="links small">${placeLinks(hotel)}</div>` : `<div class="muted small">No stay recorded · <a href="#tickets">Add one</a></div>`}
        </div>
        <div class="block"><div class="label">Travel today</div>${tix.length ? tix.map((x) => `
          <div class="mini-ticket"><span class="label">${esc(x.mode)}</span> ${esc(x.from)} to ${esc(x.to)}<br><span class="small muted">${esc(x.depart || '')}${x.arrive ? ` – ${esc(x.arrive)}` : ''}${x.carrier || x.number ? ` · ${esc([x.carrier, x.number].filter(Boolean).join(' '))}` : ''}${x.seat ? ` · seat ${esc(x.seat)}` : ''}${x.confirmation ? ` · <span class="conf">${esc(x.confirmation)}</span>` : ''}</span></div>`).join('') : '<div class="muted small">None</div>'}
        </div>
        ${trip.notes ? `<div class="block"><div class="label">Notes</div><div class="notes small">${linkify(trip.notes)}</div></div>` : ''}
      </aside>
    </div></div>`;

  // Bind to the wrapper, which is replaced on every render, so handlers do not pile up when the date changes.
  const box = root.firstElementChild;
  bind(box);
  bindChecks(box);
  root.querySelector('[data-act=prev]').onclick = () => { viewDate = addDays(date, -1); render(root); };
  root.querySelector('[data-act=next]').onclick = () => { viewDate = addDays(date, 1); render(root); };
  root.querySelector('[data-act=date]').onchange = (e) => { if (e.target.value) { viewDate = e.target.value; render(root); } };

  loadWeather(root, date, day, hotel, city);
}

async function loadWeather(root, date, day, hotel, city) {
  const wx = root.querySelector('#wx');
  const coords = (hotel && hasCoords(hotel) && hotel) || (city && trip.cityCoords[city]) || (day && day.items.find(hasCoords)) || null;
  if (!coords) { wx.innerHTML = 'Needs a stay or city on the map. <a href="#map">Locate places</a>.'; return; }
  const ahead = daysBetween(todayISO(), date);
  if (ahead === null || ahead > 15 || ahead < -1) { wx.textContent = 'Only available within 16 days.'; return; }
  try {
    const w = await weather(coords.lat, coords.lng, date);
    if (!w) { wx.textContent = 'No forecast.'; return; }
    wx.className = 'weather';
    wx.innerHTML = `<span class="big">${Math.round(w.max)}°</span> <span class="muted">/ ${Math.round(w.min)}°</span><div>${esc(w.text)}${w.rain != null ? `, ${w.rain}% chance of rain` : ''}</div><div class="small muted">sun ${esc(w.sunrise)} – ${esc(w.sunset)}</div>`;
  } catch { wx.textContent = 'Forecast unavailable.'; }
}
