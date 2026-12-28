import { trip, add, update, remove, save } from '../store.js';
import { esc, fmtDate, fmtShort, relDays, host, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { notesHTML, empty, placeLinks } from '../ui.js';

function ticketHTML(t, isNext) {
  const line2 = [t.carrier, t.number].filter(Boolean).join(' ');
  return `<li class="ticket${isNext ? ' now' : ''}" data-id="${t.id}">
    <span class="mode">${esc(t.mode || '')}${isNext ? '<br>next' : ''}</span>
    <span>
      <div class="route">${esc(t.from)} <span class="arrow">to</span> ${esc(t.to)}</div>
      <div class="times">${esc(t.depart || '')}${t.arrive ? ` – ${esc(t.arrive)}` : ''}${line2 ? ` <span class="muted">· ${esc(line2)}</span>` : ''}${t.seat ? ` <span class="muted">· seat ${esc(t.seat)}</span>` : ''}</div>
      <div class="small muted">${t.confirmation ? `<span class="conf">${esc(t.confirmation)}</span>` : ''}${t.price ? ` · ${esc(t.price)}` : ''}${t.link ? ` · <a href="${esc(t.link)}" target="_blank" rel="noopener">${esc(host(t.link))}</a>` : ''}</div>
      ${t.notes ? notesHTML(t.notes) : ''}
    </span>
    <span class="actions"><button data-act="edit">edit</button></span>
  </li>`;
}

export function render(root) {
  const list = [...trip.tickets].sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.depart || '').localeCompare(b.depart || ''));
  const today = todayISO();
  const next = list.find((t) => t.date && (t.date > today || (t.date === today && (t.depart || '23:59') >= new Date().toTimeString().slice(0, 5))));
  const byDate = [];
  for (const t of list) { const last = byDate[byDate.length - 1]; if (last && last.date === t.date) last.items.push(t); else byDate.push({ date: t.date, items: [t] }); }
  const hotels = [...trip.hotels].sort((a, b) => (a.checkIn || '').localeCompare(b.checkIn || ''));
  root.innerHTML = `<div class="section-head"><h2>Stays</h2><div class="toolbar"><button class="btn" data-act="add-hotel">Add a stay</button>${hotels.length ? '<button class="btn danger" data-act="clear-hotels" aria-label="Clear all stays">Clear all</button>' : ''}</div></div>
    ${hotels.length ? `<ul class="rows">${hotels.map((h) => `<li class="row" data-hotel="${h.id}">
        <span class="name">${esc(h.name)}${h.city ? `<span class="muted"> · ${esc(h.city)}</span>` : ''}</span>
        <span class="actions"><button data-act="edit-hotel">edit</button></span>
        <span class="meta">${h.checkIn ? `${fmtShort(h.checkIn)} to ${fmtShort(h.checkOut)}` : 'dates not set'}${h.address ? ` · ${esc(h.address)}` : ''}${h.confirmation ? ` · <span class="conf">${esc(h.confirmation)}</span>` : ''}${h.price ? ` · ${esc(h.price)}` : ''}</span>
        <span class="links">${placeLinks(h)}</span>${h.notes ? notesHTML(h.notes) : ''}
      </li>`).join('')}</ul>` : empty('No stays yet.')}
    <div class="section-head"><h2>Tickets</h2><div class="toolbar"><button class="btn" data-act="add">Add a ticket</button>${list.length ? '<button class="btn danger" data-act="clear" aria-label="Clear all tickets">Clear all</button>' : ''}</div></div>
    ${list.length ? byDate.map((g) => `<h3>${g.date ? `${esc(fmtDate(g.date))} <span class="muted small ital">${esc(relDays(g.date))}</span>` : 'Undated'}</h3><ul class="rows">${g.items.map((t) => ticketHTML(t, t === next)).join('')}</ul>`).join('') : empty('No tickets yet. Add trains, flights, buses and ferries.')}`;
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const row = btn.closest('[data-id]');
    const t = row ? trip.tickets.find((x) => x.id === row.dataset.id) : null;
    const hrow = btn.closest('[data-hotel]');
    const h = hrow ? trip.hotels.find((x) => x.id === hrow.dataset.hotel) : null;
    if (act === 'add') edit(null);
    if (act === 'clear') {
      if (!confirm(`Remove all ${trip.tickets.length} ticket${trip.tickets.length === 1 ? '' : 's'}? Nothing else is affected.`)) return;
      trip.tickets = [];
      save(); return;
    }
    if (act === 'edit') edit(t);
    if (act === 'add-hotel' || act === 'edit-hotel') {
      openEditor({ title: h ? 'Edit stay' : 'Add a stay', fields: FIELDS.hotel, values: h || { checkIn: trip.start, checkOut: trip.end }, locate: true,
        onSave: (v) => { if (h) update('hotels', h.id, v); else add('hotels', v); }, onDelete: h ? () => remove('hotels', h.id) : null });
    }
    if (act === 'clear-hotels') {
      const n = trip.hotels.length;
      if (!n || !confirm(`Remove all ${n} stay${n === 1 ? '' : 's'}? Nothing else is affected.`)) return;
      trip.hotels = [];
      save();
    }
  });
}

function edit(t) {
  openEditor({
    title: t ? 'Edit ticket' : 'Add a ticket', fields: FIELDS.ticket, values: t || { mode: 'train', date: trip.start || '' },
    onSave: (v) => { if (t) update('tickets', t.id, v); else add('tickets', v); },
    onDelete: t ? () => remove('tickets', t.id) : null,
  });
}
