import { trip, save, add, update, remove, tripDates } from '../store.js';
import { esc, fmtShort, relDays, todayISO, addDays, daysBetween, uid } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS, GROUPS } from '../schema.js';
import { notesHTML, empty, menu } from '../ui.js';

let hideDone = false;

const PACKING = ['Passport and a photo of it', 'Phone charger and a power bank', 'Plug adapter', 'Cards, some cash, and a second card kept separately', 'Any medication, plus painkillers and plasters', 'Comfortable walking shoes already broken in', 'Layers and a rain jacket', 'Sunglasses', 'Small day bag that closes', 'Reusable water bottle', 'Toiletries in travel sizes', 'Earplugs and eye mask for the flight', 'Downloaded offline maps for each city', 'Tickets and confirmations saved offline', 'Travel insurance details'];
const BEFORE = ['Tell the bank about the trip', 'Set up roaming or an eSIM', 'Check passport validity and entry rules', 'Copy itinerary to the phone (Trip, Copy link)', 'Arrange the airport ride', 'Empty the fridge, take out the bins', 'Set an out-of-office'];

export function pending(limit = 8, onlyDue = false) {
  const t = todayISO();
  return trip.checklist.filter((c) => !c.done && (!onlyDue || (c.due && c.due <= t)))
    .sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)).slice(0, limit);
}

export function itemHTML(c) {
  const t = todayISO();
  const late = c.due && !c.done && c.due < t;
  const soon = c.due && !c.done && c.due >= t && daysBetween(t, c.due) <= 2;
  return `<li class="row check-row${c.done ? ' done' : ''}${late ? ' late' : ''}" data-id="${c.id}">
    <span class="name"><input type="checkbox" class="check" data-act="toggle" ${c.done ? 'checked' : ''} aria-label="done"> <span class="text" data-act="edit" title="Edit">${esc(c.text)}</span></span>
    <span class="actions">${c.due ? `<span class="due${late ? ' star' : soon ? ' ital' : ''}">${late ? 'overdue, ' : ''}${esc(fmtShort(c.due))}</span>` : ''}</span>
    ${c.notes ? notesHTML(c.notes) : ''}
  </li>`;
}

export function render(root) {
  const list = trip.checklist;
  const done = list.filter((c) => c.done).length;
  const r = tripDates();
  const t = todayISO();
  const countdown = r ? (t < r.start ? `${daysBetween(t, r.start)} days to go` : t <= r.end ? 'On the trip' : 'Trip over') : '';
  const unconfirmed = [...trip.tickets.filter((x) => !x.confirmation), ...trip.hotels.filter((h) => !h.confirmation)].length;
  const groups = GROUPS.map((g) => [g, list.filter((c) => c.group === g && (!hideDone || !c.done)).sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.due || '9').localeCompare(b.due || '9'))]);
  const other = list.filter((c) => !GROUPS.includes(c.group) && (!hideDone || !c.done));
  if (other.length) groups.push(['Other', other]);
  root.innerHTML = `<div class="section-head"><h2>Checklist <span class="muted small">${list.length ? `${done} of ${list.length} done` : ''}${countdown ? ` · ${countdown}` : ''}</span></h2>
    <div class="toolbar small">
      <button class="btn" data-act="add">Add an item</button>
      ${menu([
        unconfirmed ? `<button data-act="seed-bookings">Add ${unconfirmed} booking${unconfirmed === 1 ? '' : 's'} still to confirm</button>` : '',
        list.some((c) => c.group === 'Packing') ? '' : '<button data-act="seed-packing">Add packing basics</button>',
        list.some((c) => c.group === 'Before leaving') ? '' : '<button data-act="seed-before">Add before-leaving basics</button>',
        done ? `<button data-act="hide">${hideDone ? 'Show' : 'Hide'} done items</button>` : '',
        list.length ? '<button class="danger" data-act="clear">Clear the checklist</button>' : '',
      ])}
    </div></div>
    ${list.length ? groups.filter(([, items]) => items.length).map(([g, items]) => `<h3>${esc(g)} <span class="muted small">${items.filter((c) => c.done).length} of ${items.length}</span></h3><ul class="rows">${items.map(itemHTML).join('')}</ul>`).join('') : empty('Nothing on the list yet. The ⋯ menu adds booking reminders and packing basics in one go.')}`;

  bind(root);
}

export function bind(root) {
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const row = el.closest('[data-id]');
    const c = row ? trip.checklist.find((x) => x.id === row.dataset.id) : null;
    if (act === 'toggle' && c) { c.done = el.checked; c.doneAt = el.checked ? todayISO() : ''; save(); }
    else if (act === 'hide') { hideDone = !hideDone; save(); }
    else if (act === 'add') edit(null);
    else if (act === 'clear') {
      if (!trip.checklist.length || !confirm(`Remove all ${trip.checklist.length} checklist item${trip.checklist.length === 1 ? '' : 's'}? Nothing else is affected.`)) return;
      trip.checklist = [];
      save();
    }
    else if (act === 'edit' && c) edit(c);
    else if (act === 'seed-packing') { for (const text of PACKING) trip.checklist.push({ id: uid(), text, group: 'Packing', due: '', done: false, notes: '' }); save(); }
    else if (act === 'seed-before') { const r = tripDates(); for (const text of BEFORE) trip.checklist.push({ id: uid(), text, group: 'Before leaving', due: r ? addDays(r.start, -1) : '', done: false, notes: '' }); save(); }
    else if (act === 'seed-bookings') {
      for (const x of trip.tickets.filter((x) => !x.confirmation)) {
        const text = `Book ${x.mode}: ${x.from} to ${x.to}${x.date ? `, ${fmtShort(x.date)}` : ''}`;
        if (!trip.checklist.some((c) => c.text === text)) trip.checklist.push({ id: uid(), text, group: 'Bookings', due: x.date ? addDays(x.date, -3) : '', done: false, notes: 'Add the confirmation code to the ticket once booked.' });
      }
      for (const h of trip.hotels.filter((h) => !h.confirmation)) {
        const text = `Confirm stay: ${h.name}${h.checkIn ? `, ${fmtShort(h.checkIn)}` : ''}`;
        if (!trip.checklist.some((c) => c.text === text)) trip.checklist.push({ id: uid(), text, group: 'Bookings', due: h.checkIn ? addDays(h.checkIn, -7) : '', done: false, notes: 'Add the confirmation code to the stay once booked.' });
      }
      save();
    }
  });
}

function edit(c) {
  openEditor({
    title: c ? 'Edit' : 'Add to the checklist', fields: FIELDS.check, values: c || { group: 'Bookings' },
    onSave: (v) => { if (c) update('checklist', c.id, v); else add('checklist', { done: false, ...v }); },
    onDelete: c ? () => remove('checklist', c.id) : null,
  });
}
