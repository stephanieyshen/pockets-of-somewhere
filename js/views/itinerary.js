import { trip, save, sortedDays, sortedItems, hotelOn, dayById, add, update, remove, ensureDay } from '../store.js';
import { esc, roman, fmtDate, fmtShort, hasCoords, haversine, fmtDist, fmtDur, dirLink, mapsLink, uid, addDays, daysBetween, timeToMin, nowMin, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { placeLinks, notesHTML, empty } from '../ui.js';
import { walkRoute } from '../geo.js';

export function itemHTML(day, it, j, items, nowId) {
  const prev = items[j - 1];
  let walk = '';
  if (prev && hasCoords(prev) && hasCoords(it)) {
    const cached = it.walk && it.walk.from === prev.id ? it.walk : null;
    const m = cached ? cached.m : haversine(prev, it) * 1.3;
    const s = cached ? cached.s : m / 1.3;
    walk = `<li class="walk">${fmtDur(s)} on foot, ${fmtDist(m)}${cached ? '' : ' (straight-line estimate)'}</li>`;
  }
  const tag = it.kind && it.kind !== 'sight' && it.kind !== 'other' ? `<span class="tag">${esc(it.kind)}</span>` : '';
  const sub = [it.address ? esc(it.address) : '', placeLinks(it)].filter(Boolean).join(' · ');
  return `${walk}<li class="item${it.done ? ' done' : ''}${nowId === it.id ? ' now' : ''}" data-day="${day.id}" data-item="${it.id}">
    <span class="time">${esc(it.time || '')}</span>
    <span class="title"><input type="checkbox" class="check" data-act="toggle" ${it.done ? 'checked' : ''} aria-label="done"> ${esc(it.title)}${tag}</span>
    <span class="actions"><button data-act="edit-item">edit</button></span>
    ${sub ? `<span class="sub">${sub}</span>` : ''}${it.notes ? `<span class="sub">${notesHTML(it.notes)}</span>` : ''}
  </li>`;
}

export function dayHTML(d, i, opts = {}) {
  const items = sortedItems(d);
  const located = items.filter(hasCoords);
  const hotel = hotelOn(d.date);
  const tix = trip.tickets.filter((t) => t.date && t.date === d.date).sort((a, b) => (a.depart || '').localeCompare(b.depart || ''));
  const meta = [];
  if (hotel) meta.push(`<span>Night at <a href="${mapsLink(hotel)}" target="_blank" rel="noopener">${esc(hotel.name)}</a></span>`);
  for (const t of tix) meta.push(`<span><a href="#tickets">${esc(t.mode)}</a> ${esc(t.from)} to ${esc(t.to)}${t.depart ? `, ${esc(t.depart)}` : ''}</span>`);
  const dateLabel = d.date ? fmtDate(d.date) : 'Undated';
  return `<section class="day" data-day="${d.id}">
    <div class="day-head">
      <div class="day-num">${opts.numeral === false ? '' : roman(i + 1)}</div>
      <div><span class="day-date">${dateLabel}</span>${d.city ? ` <span class="day-city">${esc(d.city)}</span>` : ''}${d.title ? `<div class="ital">${esc(d.title)}</div>` : ''}</div>
      <div class="right toolbar small">
        <button data-act="add-item">Add</button>
        <button data-act="edit-day">Edit</button>
        ${located.length >= 2 ? `<a href="${dirLink(located)}" target="_blank" rel="noopener">Route</a><button data-act="walk">Walking times</button>` : ''}
        ${located.length ? `<a href="#map/${d.id}">Map</a>` : ''}
      </div>
    </div>
    ${meta.length ? `<div class="day-meta">${meta.join('')}</div>` : ''}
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
    </div></div>
    ${days.length ? days.map((d, i) => dayHTML(d, i)).join('') : empty('No days yet. Add one, set the trip dates under <a href="#trip">Trip</a>, or <a href="#import">import a spreadsheet</a>.')}`;
  bind(root);
}

export function bind(root) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const dayEl = btn.closest('[data-day]');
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
    if (act === 'edit-day') return editDay(day);
    if (act === 'add-item') return editItem(day, null);
    if (act === 'edit-item') return editItem(day, item);
    if (act === 'walk') return refineWalk(day, btn);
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
      else day.items.push({ id: uid(), done: false, ...v });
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
    const r = await walkRoute(items);
    for (let i = 1; i < items.length; i++) items[i].walk = { from: items[i - 1].id, ...r.legs[i - 1] };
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
