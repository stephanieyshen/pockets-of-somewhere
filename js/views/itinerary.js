import { trip, save, sortedDays, sortedItems, hotelOn, dayById, remove, ensureDay, nextSeq } from '../store.js';
import { esc, roman, fmtDate, fmtShort, hasCoords, haversine, fmtDist, fmtDur, dirLink, mapsLink, uid, addDays, daysBetween, timeToMin, nowMin, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { placeLinks, notesHTML, empty } from '../ui.js';
import { routeDay, dayColor, transitLink, pruneRoutes } from '../routes.js';

export function fmtHours(h) {
  if (!h) return '';
  const whole = Math.floor(h), frac = h - whole;
  const f = frac >= 0.7 ? '¾' : frac >= 0.45 ? '½' : frac >= 0.2 ? '¼' : '';
  return `${whole || ''}${f} h`.trim();
}

export function itemHTML(day, it, j, items, nowId) {
  const prev = items[j - 1];
  let walk = '';
  if (prev && hasCoords(prev) && hasCoords(it)) {
    const cached = it.walk && it.walk.from === prev.id ? it.walk : null;
    const m = cached ? cached.m : haversine(prev, it) * 1.3;
    const s = cached ? cached.s : m / 1.3;
    walk = `<li class="walk">${fmtDur(s)} on foot, ${fmtDist(m)}${cached ? '' : ' (straight-line estimate)'}${s > 40 * 60 ? ` · <a href="${transitLink(prev, it)}" target="_blank" rel="noopener">long walk, transit?</a>` : ''}</li>`;
  }
  const tag = it.kind && it.kind !== 'sight' && it.kind !== 'other' ? `<span class="tag">${esc(it.kind)}</span>` : '';
  const hours = it.hours ? `<span class="muted small hours">${fmtHours(it.hours)}</span>` : '';
  const sub = [it.address ? esc(it.address) : '', it.kind === 'transit' ? '' : placeLinks(it)].filter(Boolean).join(' · ');
  return `${walk}<li class="item${it.done ? ' done' : ''}${nowId === it.id ? ' now' : ''}" data-day="${day.id}" data-item="${it.id}">
    <span class="time">${esc(it.time || '')}</span>
    <span class="title"><input type="checkbox" class="check" data-act="toggle" ${it.done ? 'checked' : ''} aria-label="done"> <span>${esc(it.title)}${tag}${hours}</span></span>
    <span class="actions"><button data-act="up" aria-label="move up" ${j === 0 ? 'disabled' : ''}>↑</button><button data-act="down" aria-label="move down" ${j === items.length - 1 ? 'disabled' : ''}>↓</button><button data-act="edit-item">edit</button></span>
    ${sub ? `<span class="sub">${sub}</span>` : ''}${it.notes ? `<span class="sub">${notesHTML(it.notes)}</span>` : ''}
  </li>`;
}

export function dayHTML(d, i, opts = {}) {
  const items = sortedItems(d);
  const located = items.filter(hasCoords);
  const hotel = hotelOn(d.date);
  const tix = trip.tickets.filter((t) => t.date && t.date === d.date).sort((a, b) => (a.depart || '').localeCompare(b.depart || ''));
  const meta = [];
  let walkTotal = 0;
  for (let k = 1; k < items.length; k++) {
    if (!hasCoords(items[k - 1]) || !hasCoords(items[k])) continue;
    const cached = items[k].walk && items[k].walk.from === items[k - 1].id ? items[k].walk : null;
    walkTotal += cached ? cached.s : (haversine(items[k - 1], items[k]) * 1.3) / 1.3;
  }
  if (walkTotal) meta.push(`<span>About ${fmtDur(walkTotal)} on foot in total</span>`);
  if (hotel) meta.push(`<span>Night at <a href="${mapsLink(hotel)}" target="_blank" rel="noopener">${esc(hotel.name)}</a></span>`);
  for (const t of tix) meta.push(`<span><a href="#tickets">${esc(t.mode)}</a> ${esc(t.from)} to ${esc(t.to)}${t.depart ? `, ${esc(t.depart)}` : ''}</span>`);
  const dateLabel = d.date ? fmtDate(d.date) : 'Undated';
  return `<section class="day" data-day="${d.id}">
    <div class="day-head">
      <div class="day-num">${opts.numeral === false ? '' : roman(i + 1)}<span class="swatch" style="background:${dayColor(i)}"></span></div>
      <div><span class="day-date">${dateLabel}</span>${d.city ? ` <span class="day-city">${esc(d.city)}</span>` : ''}${d.title ? `<div class="ital">${esc(d.title)}</div>` : ''}</div>
      <div class="right toolbar small">
        <button data-act="add-item">Add</button>
        <button data-act="edit-day">Edit</button>
        ${opts.clearItems && items.length ? '<button class="danger" data-act="clear-items" aria-label="Clear the stops of this day">Clear all</button>' : ''}
        ${items.filter((it) => it.time).length >= 2 ? '<button data-act="sort-time">Sort by time</button>' : ''}
        ${located.length >= 2 ? `<a href="${dirLink(located)}" target="_blank" rel="noopener">Route</a><button data-act="walk">Walking times</button>` : ''}
        ${located.length >= 3 ? `<a href="#map/${d.id}">Map, optimise</a>` : located.length ? `<a href="#map/${d.id}">Map</a>` : ''}
      </div>
    </div>
    ${meta.length ? `<div class="day-meta">${meta.join('')}</div>` : ''}
    ${d.notes ? `<div class="day-notes">${notesHTML(d.notes)}</div>` : ''}
    ${items.length ? `<ol class="items">${items.map((it, j) => itemHTML(d, it, j, items, opts.nowId)).join('')}</ol>` : '<p class="empty small">Nothing planned yet.</p>'}
  </section>`;
}

export function render(root) {
  const days = sortedDays();
  const start = trip.start, end = trip.end;
  const canFill = start && end && daysBetween(start, end) >= 0 && daysBetween(start, end) < 90;
  root.innerHTML = `<div class="section-head"><h2>Itinerary</h2><div class="toolbar">
      <button class="btn" data-act="add-day">Add a day</button>
      ${canFill ? `<button class="btn quiet" data-act="fill-days">Create every day, ${fmtShort(start)} to ${fmtShort(end)}</button>` : ''}
      ${days.length ? '<button class="btn danger" data-act="clear-days" aria-label="Clear the whole itinerary">Clear all</button>' : ''}
    </div></div>
    ${days.length ? days.map((d, i) => dayHTML(d, i)).join('') : empty('No days yet. Add one, set the trip dates under <a href="#trip">Settings</a>, or <a href="#import">import a spreadsheet</a>.')}`;
  bind(root);
}

export function bind(root) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (!['toggle', 'add-day', 'fill-days', 'clear-days', 'clear-items', 'edit-day', 'add-item', 'edit-item', 'walk', 'up', 'down', 'sort-time'].includes(act)) return;
    const dayEl = btn.closest('[data-day]');
    if (act === 'toggle' && !dayEl) return;
    const day = dayEl ? dayById(dayEl.dataset.day) : null;
    const itemEl = btn.closest('[data-item]');
    const item = day && itemEl ? day.items.find((x) => x.id === itemEl.dataset.item) : null;
    if (act === 'toggle') { item.done = btn.checked; save(); return; }
    if (act === 'add-day') return editDay(null);
    if (act === 'fill-days') {
      const n = daysBetween(trip.start, trip.end);
      for (let i = 0; i <= n; i++) ensureDay(addDays(trip.start, i));
      save(); return;
    }
    if (act === 'clear-days') {
      const n = trip.days.reduce((k, d) => k + d.items.length, 0);
      const stops = n === 0 ? '' : n === 1 ? ' and the 1 stop' : ` and ${trip.days.length === 1 ? 'its' : 'their'} ${n} stops`;
      if (!confirm(`Remove all ${trip.days.length} day${trip.days.length === 1 ? '' : 's'}${stops} from the itinerary? Stays, tickets, food, spots and the checklist stay.`)) return;
      trip.days = [];
      pruneRoutes();
      save(); return;
    }
    if (act === 'clear-items') {
      const n = day.items.length;
      if (!n || !confirm(`Remove all ${n} stop${n === 1 ? '' : 's'} from ${day.date ? fmtDate(day.date) : 'this day'}? The day itself stays.`)) return;
      day.items = [];
      save(); return;
    }
    if (act === 'edit-day') return editDay(day);
    if (act === 'add-item') return editItem(day, null);
    if (act === 'edit-item') return editItem(day, item);
    if (act === 'walk') return refineWalk(day, btn);
    if (act === 'up' || act === 'down') {
      const items = sortedItems(day);
      const k = items.findIndex((x) => x.id === item.id);
      const other = items[act === 'up' ? k - 1 : k + 1];
      if (!other) return;
      [item.seq, other.seq] = [other.seq, item.seq];
      item.walk = null; other.walk = null;
      save(); return;
    }
    if (act === 'sort-time') {
      const items = sortedItems(day);
      const timed = items.filter((x) => x.time).sort((a, b) => a.time.localeCompare(b.time));
      const untimed = items.filter((x) => !x.time);
      [...timed, ...untimed].forEach((x, i) => { x.seq = i; x.walk = null; });
      save(); return;
    }
  });
}

export function editDay(day) {
  openEditor({
    title: day ? 'Edit day' : 'Add a day', fields: FIELDS.day, values: day || { date: trip.start || todayISO() },
    onSave: (v) => { if (day) Object.assign(day, v); else trip.days.push({ id: uid(), items: [], ...v }); save(); },
    onDelete: day ? () => remove('days', day.id) : null,
  });
}

export function editItem(day, item) {
  openEditor({
    title: item ? 'Edit' : `Add to ${day.date ? fmtShort(day.date) : 'this day'}`, fields: FIELDS.item, values: item || { kind: 'sight' }, locate: true,
    onSave: (v) => {
      if (item) Object.assign(item, v, { walk: null });
      else day.items.push({ id: uid(), done: false, seq: nextSeq(day), ...v });
      save();
    },
    onDelete: item ? () => { day.items = day.items.filter((x) => x.id !== item.id); save(); } : null,
  });
}

async function refineWalk(day, btn) {
  const items = sortedItems(day).filter(hasCoords);
  if (items.length < 2) return;
  btn.textContent = 'Asking the router…';
  try {
    await routeDay(day);
    save();
  } catch (err) {
    btn.textContent = 'Router unavailable';
    setTimeout(() => { btn.textContent = 'Walking times'; }, 2500);
  }
}

export function nextItemId(day) {
  if (!day || day.date !== todayISO()) return null;
  const n = nowMin();
  const pending = sortedItems(day).filter((it) => !it.done);
  const upcoming = pending.find((it) => timeToMin(it.time) !== null && timeToMin(it.time) >= n - 30);
  return (upcoming || pending[0] || {}).id || null;
}
