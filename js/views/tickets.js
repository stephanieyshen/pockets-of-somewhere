import { trip, add, update, remove, save } from '../store.js';
import { esc, fmtDate, relDays, host, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { notesHTML, empty } from '../ui.js';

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
  root.innerHTML = `<div class="section-head"><h2>Tickets</h2><div class="toolbar"><button class="btn" data-act="add">Add</button>${list.length ? '<button class="btn danger" data-act="clear" aria-label="Clear all tickets">Clear all</button>' : ''}</div></div>
    ${list.length ? byDate.map((g) => `<h3>${g.date ? `${esc(fmtDate(g.date))} <span class="muted small ital">${esc(relDays(g.date))}</span>` : 'Undated'}</h3><ul class="rows">${g.items.map((t) => ticketHTML(t, t === next)).join('')}</ul>`).join('') : empty('No tickets yet. Add trains, flights, buses and ferries, or <a href="#import">import a spreadsheet</a>.')}`;
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('[data-id]');
    const t = row ? trip.tickets.find((x) => x.id === row.dataset.id) : null;
    if (btn.dataset.act === 'add') edit(null);
    if (btn.dataset.act === 'clear') {
      if (!confirm(`Remove all ${trip.tickets.length} ticket${trip.tickets.length === 1 ? '' : 's'}? Nothing else is affected.`)) return;
      trip.tickets = [];
      save(); return;
    }
    if (btn.dataset.act === 'edit') edit(t);
  });
}

function edit(t) {
  openEditor({
    title: t ? 'Edit ticket' : 'Add a ticket', fields: FIELDS.ticket, values: t || { mode: 'train', date: trip.start || '' },
    onSave: (v) => { if (t) update('tickets', t.id, v); else add('tickets', v); },
    onDelete: t ? () => remove('tickets', t.id) : null,
  });
}
