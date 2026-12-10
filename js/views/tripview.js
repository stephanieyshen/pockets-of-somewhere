import { trip, save, add, update, remove, cities, exportJSON, replace, shareURL, blankTrip, tripDates } from '../store.js';
import { esc, fmtShort, hasCoords, download, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { geocode, queryFor } from '../geo.js';
import { placeLinks, notesHTML, empty } from '../ui.js';

function targets() {
  const out = [];
  for (const h of trip.hotels) if (!hasCoords(h)) out.push({ o: h, q: queryFor(h) });
  for (const f of trip.food) if (!hasCoords(f)) out.push({ o: f, q: queryFor(f) });
  for (const s of trip.spots) if (!hasCoords(s)) out.push({ o: s, q: queryFor(s) });
  for (const d of trip.days) for (const it of d.items) if (!hasCoords(it) && it.kind !== 'transit') out.push({ o: it, q: queryFor({ ...it, city: d.city }) });
  for (const c of cities()) if (!trip.cityCoords[c]) out.push({ o: null, city: c, q: c });
  return out.filter((t) => t.q);
}

export function render(root) {
  const hotels = [...trip.hotels].sort((a, b) => (a.checkIn || '').localeCompare(b.checkIn || ''));
  const cs = cities();
  const todo = targets();
  root.innerHTML = `
    <div class="section-head"><h2>Trip</h2></div>
    <form class="trip-form fields" data-form>
      <div class="field"><label for="t-name">Name</label><input id="t-name" name="name" value="${esc(trip.name)}" placeholder="e.g. Japan in spring"></div>
      <div class="field half"><label for="t-start">First day</label><input id="t-start" type="date" name="start" value="${esc(trip.start)}"></div>
      <div class="field half"><label for="t-end">Last day</label><input id="t-end" type="date" name="end" value="${esc(trip.end)}"></div>
      <div class="field"><label for="t-notes">Notes shown on Today (addresses, numbers, wifi, phrases, anything you keep looking up)</label><textarea id="t-notes" name="notes" rows="5">${esc(trip.notes)}</textarea></div>
    </form>

    <div class="section-head"><h2>Stays</h2><div class="toolbar"><button class="btn" data-act="add-hotel">Add a stay</button></div></div>
    ${hotels.length ? `<ul class="rows">${hotels.map((h) => `<li class="row" data-id="${h.id}">
        <span class="name">${esc(h.name)}${h.city ? `<span class="muted"> · ${esc(h.city)}</span>` : ''}</span>
        <span class="actions"><button data-act="edit-hotel">edit</button></span>
        <span class="meta">${h.checkIn ? `${fmtShort(h.checkIn)} to ${fmtShort(h.checkOut)}` : 'dates not set'}${h.address ? ` · ${esc(h.address)}` : ''}${h.confirmation ? ` · <span class="conf">${esc(h.confirmation)}</span>` : ''}${h.price ? ` · ${esc(h.price)}` : ''}</span>
        <span class="links">${placeLinks(h)}</span>${h.notes ? notesHTML(h.notes) : ''}
      </li>`).join('')}</ul>` : empty('No stays yet.')}

    <div class="section-head"><h2>Places on the map</h2><div class="toolbar"><button class="btn" data-act="locate-all" ${todo.length ? '' : 'disabled'}>${todo.length ? `Locate ${todo.length} place${todo.length === 1 ? '' : 's'}` : 'Everything is located'}</button><span class="muted small" data-progress></span></div></div>
    <p class="small muted">Looks each place up on OpenStreetMap by name and address, about one per second. Anything it cannot find can be fixed by editing the place and pressing Locate, or by typing coordinates.</p>
    ${cs.length ? `<ul class="rows compact">${cs.map((c) => `<li class="row"><span class="name">${esc(c)}</span><span class="meta">${trip.cityCoords[c] ? `${trip.cityCoords[c].lat.toFixed(3)}, ${trip.cityCoords[c].lng.toFixed(3)}` : 'not located'}</span></li>`).join('')}</ul>` : ''}

    <div class="section-head"><h2>Your data</h2></div>
    <p class="small">Everything lives in this browser only. To get the trip onto your phone, copy the link below and send it to yourself (Messages, AirDrop, email), then open it there. Do this again after big edits. Uploaded moodboard photos do not travel with the link.</p>
    <div class="toolbar">
      <button class="btn" data-act="share">Copy link for another device</button>
      <button class="btn quiet" data-act="export">Download backup</button>
      <label class="btn quiet">Restore backup<input type="file" hidden accept=".json" data-act="restore"></label>
      <button class="btn danger" data-act="clear">Start over</button>
    </div>
    <p class="small muted" data-share></p>`;

  const form = root.querySelector('[data-form]');
  form.addEventListener('change', () => { for (const k of ['name', 'start', 'end', 'notes']) trip[k] = form.elements[k].value.trim(); save(); });
  form.addEventListener('submit', (e) => e.preventDefault());

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const row = btn.closest('[data-id]');
    const h = row ? trip.hotels.find((x) => x.id === row.dataset.id) : null;
    if (act === 'add-hotel' || act === 'edit-hotel') {
      openEditor({ title: h ? 'Edit stay' : 'Add a stay', fields: FIELDS.hotel, values: h || { checkIn: trip.start, checkOut: trip.end }, locate: true,
        onSave: (v) => { if (h) update('hotels', h.id, v); else add('hotels', v); }, onDelete: h ? () => remove('hotels', h.id) : null });
    }
    if (act === 'share') {
      const url = shareURL();
      const out = root.querySelector('[data-share]');
      try { await navigator.clipboard.writeText(url); out.textContent = `Copied. ${(url.length / 1024).toFixed(0)} KB link.`; }
      catch { out.innerHTML = `Copy this: <input value="${esc(url)}" readonly style="width:100%">`; }
    }
    if (act === 'export') download(`${(trip.name || 'trip').replace(/[^\w-]+/g, '-')}-${todayISO()}.json`, exportJSON());
    if (act === 'clear') { if (confirm('Erase this trip from this device? Download a backup first if you want to keep it.')) replace(blankTrip()); }
    if (act === 'locate-all') locateAll(root, btn);
  });
  root.querySelector('[data-act=restore]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { const t = JSON.parse(await f.text()); if (confirm('Replace the current trip with this backup?')) replace(t); }
    catch { alert('That file is not a trip backup.'); }
  };
}

async function locateAll(root, btn) {
  const list = targets();
  const prog = root.querySelector('[data-progress]');
  btn.disabled = true;
  let found = 0, missed = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    prog.textContent = `${i + 1} of ${list.length}: ${t.q}`;
    try {
      const r = await geocode(t.q);
      if (r) { found++; if (t.o) { t.o.lat = r.lat; t.o.lng = r.lng; } else trip.cityCoords[t.city] = { lat: r.lat, lng: r.lng }; }
      else missed.push(t.q);
    } catch (err) { prog.textContent = `Stopped: ${err.message}`; save(); return; }
    if (i % 5 === 4) save(true);
  }
  save(true);
  prog.textContent = `Located ${found}. ${missed.length ? `Not found: ${missed.slice(0, 6).join('; ')}${missed.length > 6 ? '…' : ''}` : ''}`;
  btn.textContent = 'Done';
}
