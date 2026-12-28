import { trip, save, sortedDays, sortedItems, hotelOn, dayById, remove, ensureDay, nextSeq } from '../store.js';
import { esc, fmtDate, fmtShort, hasCoords, haversine, fmtDist, fmtDur, dirLink, host, uid, addDays, daysBetween, timeToMin, nowMin, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { placeLinks, notesHTML, empty, menu, icon } from '../ui.js';
import { dayColor, transitLink, pruneRoutes } from '../routes.js';

export function fmtHours(h) {
  if (!h) return '';
  const whole = Math.floor(h), frac = h - whole;
  const f = frac >= 0.7 ? '¾' : frac >= 0.45 ? '½' : frac >= 0.2 ? '¼' : '';
  return `${whole || ''}${f} h`.trim();
}

export function itemHTML(day, it, j, items, nowId, links) {
  const prev = items[j - 1];
  let walk = '';
  if (prev && hasCoords(prev) && hasCoords(it)) {
    const cached = it.walk && it.walk.from === prev.id ? it.walk : null;
    const m = cached ? cached.m : haversine(prev, it) * 1.3;
    const s = cached ? cached.s : m / 1.3;
    walk = `<li class="walk">${cached ? '' : 'about '}${fmtDur(s)} walk · ${fmtDist(m)}${s > 40 * 60 ? ` · <a href="${transitLink(prev, it)}" target="_blank" rel="noopener">transit directions</a>` : ''}</li>`;
  }
  const tag = it.kind && it.kind !== 'sight' && it.kind !== 'other' ? `<span class="tag">${esc(it.kind)}</span>` : '';
  const hours = it.hours ? `<span class="muted small hours">${fmtHours(it.hours)}</span>` : '';
  const sub = [it.address ? esc(it.address) : '', it.kind === 'transit' ? '' : links ? placeLinks(it) : it.link ? `<a href="${esc(it.link)}" target="_blank" rel="noopener">${esc(host(it.link))}</a>` : ''].filter(Boolean).join(' · ');
  return `${walk}<li class="item${it.done ? ' done' : ''}${nowId === it.id ? ' now' : ''}" data-day="${day.id}" data-item="${it.id}">
    <span class="time">${esc(it.time || '')}</span>
    <span class="title"><input type="checkbox" class="check" data-act="toggle" ${it.done ? 'checked' : ''} aria-label="done"> <span><span class="text" data-act="edit-item" title="Edit">${esc(it.title)}</span>${tag}${hours}</span></span>
    <span class="actions"><button data-act="up" aria-label="move up" title="Move up" ${j === 0 ? 'disabled' : ''}>${icon('up')}</button><button data-act="down" aria-label="move down" title="Move down" ${j === items.length - 1 ? 'disabled' : ''}>${icon('down')}</button></span>
    ${sub ? `<span class="sub">${sub}</span>` : ''}${it.notes ? `<span class="sub">${notesHTML(it.notes)}</span>` : ''}
  </li>`;
}

export function dayLabel(d, i) { return `Day ${i + 1}${d.date ? ` · ${fmtShort(d.date)}` : ''}${d.city ? ` · ${d.city}` : ''}`; }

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
  for (const t of tix) meta.push(`<span><span class="mode">${esc(t.mode)}</span> ${esc(t.from)} to ${esc(t.to)}${t.depart ? `, ${esc(t.depart)}` : ''}</span>`);
  if (hotel) meta.push(`<span>Night at ${esc(hotel.name)}</span>`);
  if (walkTotal) meta.push(`<span>About ${fmtDur(walkTotal)} of walking</span>`);
  const dateLabel = d.date ? fmtDate(d.date) : 'Undated';
  const more = menu([
    '<button data-act="edit-day">Edit day</button>',
    items.filter((it) => it.time).length >= 2 ? '<button data-act="sort-time">Sort stops by time</button>' : '',
    located.length ? `<a href="#map/${d.id}">Show on the map</a>` : '',
    located.length >= 2 ? `<a href="${dirLink(located)}" target="_blank" rel="noopener">Directions in Google Maps</a>` : '',
    items.length ? '<button class="danger" data-act="clear-items">Remove all stops</button>' : '',
  ], 'More for this day');
  return `<section class="day" data-day="${d.id}" id="day-${d.id}">
    <div class="day-head">
      <div class="day-num" style="background:${dayColor(i)}">${i + 1}</div>
      <div><span class="day-date">${dateLabel}</span>${d.city ? `<span class="day-city">${esc(d.city)}</span>` : ''}${d.title ? `<div class="day-title">${esc(d.title)}</div>` : ''}</div>
      <div class="toolbar">${more}</div>
    </div>
    ${meta.length ? `<div class="day-meta">${meta.join('')}</div>` : ''}
    ${d.notes ? `<div class="day-notes">${notesHTML(d.notes)}</div>` : ''}
    ${items.length ? `<ol class="items">${items.map((it, j) => itemHTML(d, it, j, items, opts.nowId, opts.links)).join('')}</ol>` : '<p class="muted small">Nothing planned yet</p>'}
    <button class="add-row" data-act="add-item">Add a stop</button>
  </section>`;
}

export function render(root) {
  const days = sortedDays();
  const start = trip.start, end = trip.end;
  const span = start && end ? daysBetween(start, end) : null;
  const missing = span !== null && span >= 0 && span < 90 ? Array.from({ length: span + 1 }, (_, i) => addDays(start, i)).filter((x) => !days.some((d) => d.date === x)).length : 0;
  const t = todayISO();
  root.innerHTML = `<div class="section-head"><h2>Itinerary</h2><div class="toolbar">
      <button class="btn" data-act="add-day">Add a day</button>
      ${menu([
        missing ? `<button data-act="fill-days">Add the ${missing} missing day${missing === 1 ? '' : 's'} of the trip</button>` : '',
        '<a href="#import">Import a spreadsheet</a>',
        days.length ? '<button class="danger" data-act="clear-days">Clear the itinerary</button>' : '',
      ], 'More for the itinerary')}
    </div></div>
    ${days.length > 1 ? `<div class="day-strip">${days.map((d, i) => `<button class="day-chip${d.date === t ? ' today' : ''}" data-jump="${d.id}"><b><span class="swatch" style="background:${dayColor(i)}"></span>Day ${i + 1}</b>${d.date ? esc(fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })) : 'undated'}${d.city ? ` · ${esc(d.city)}` : ''}</button>`).join('')}</div>` : ''}
    ${days.length ? days.map((d, i) => dayHTML(d, i)).join('') : empty('No days yet. Add a day, or <a href="#import">import a spreadsheet</a>')}`;
  root.querySelectorAll('[data-jump]').forEach((b) => { b.onclick = () => { const el = root.querySelector(`#day-${CSS.escape(b.dataset.jump)}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
  bind(root);
}

export function bind(root) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (!['toggle', 'add-day', 'fill-days', 'clear-days', 'clear-items', 'edit-day', 'add-item', 'edit-item', 'up', 'down', 'sort-time'].includes(act)) return;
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

// Editing an existing stop also offers the day it sits on, so a stop can be moved to another day.
export function editItem(day, item) {
  const days = sortedDays();
  const fields = item && days.length > 1 ? [...FIELDS.item.slice(0, 3), { key: 'onDay', label: 'Day', type: 'select', options: days.map((d, i) => [d.id, dayLabel(d, i)]) }, ...FIELDS.item.slice(3)] : FIELDS.item;
  openEditor({
    title: item ? 'Edit stop' : `Add to ${day.date ? fmtShort(day.date) : 'this day'}`, fields, values: item ? { ...item, onDay: day.id } : { kind: 'sight' }, locate: true,
    onSave: ({ onDay, ...v }) => {
      const target = onDay && onDay !== day.id ? dayById(onDay) : null;
      if (item && target) {
        day.items = day.items.filter((x) => x.id !== item.id);
        for (const x of day.items) if (x.walk && x.walk.from === item.id) x.walk = null;
        target.items.push(Object.assign(item, v, { walk: null, seq: nextSeq(target) }));
      } else if (item) Object.assign(item, v, { walk: null });
      else day.items.push({ id: uid(), done: false, seq: nextSeq(day), ...v });
      save();
    },
    onDelete: item ? () => { day.items = day.items.filter((x) => x.id !== item.id); save(); } : null,
  });
}

export function nextItemId(day) {
  if (!day || day.date !== todayISO()) return null;
  const n = nowMin();
  const pending = sortedItems(day).filter((it) => !it.done);
  const upcoming = pending.find((it) => timeToMin(it.time) !== null && timeToMin(it.time) >= n - 30);
  return (upcoming || pending[0] || {}).id || null;
}
