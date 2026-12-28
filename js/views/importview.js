import { trip, save, isEmpty } from '../store.js';
import { esc, uid, fmtShort } from '../util.js';
import { readWorkbook, readTakeoutJSON, TYPES, FIELD_LABELS, guessMapping, convert, mergeInto, toISODate, toTime } from '../importer.js';
import { extractImages } from '../xlsximg.js';
import { putBlob } from '../idb.js';
import { locateAll, targets } from '../locate.js';
import { routeAll } from '../routes.js';
import * as ai from '../ai.js';
import { readWithClaude, summarize, apply as applyAI } from '../aiimport.js';

let sheets = [];
let images = [];
let imagesDone = false;
let imported = false;   // something from this page went into the trip; shows the links onward
let status = '';
let fileName = '';
let lastRead = null;      // { rawGrids, rawLinks }
let aiResult = null;      // tidy() output awaiting a decision
let aiNote = '';
let aiBusy = false;

function cell(v) {
  if (v == null) return '';
  if (v instanceof Date) return toISODate(v) ? `${toISODate(v)}${toTime(v) ? ` ${toTime(v)}` : ''}` : toTime(v);
  return String(v);
}

function sheetHTML(s, idx) {
  const fields = TYPES[s.type].fields;
  const noFields = !fields.length;
  const unmappedLabel = s.type === 'wide' ? 'activities' : 'skip';
  return `<section class="sheet" data-sheet="${idx}">
    <div class="section-head"><h3>“${esc(s.name)}” <span class="muted small">${s.rows.length} rows</span></h3>
      <div class="toolbar small">
        <label>Read as <select data-act="type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
        ${s.type === 'skip' ? '' : `<button class="btn" data-act="import" ${s.done ? 'disabled' : ''}>${s.done ? 'Imported' : 'Import this sheet'}</button>`}
      </div></div>
    ${s.type === 'wide' ? '<p class="small muted">Each row is a day. Columns not given a role below are read as activities, left to right; a number right after an activity is how many hours it takes. Trains and flights written inside a cell become tickets, and the address column becomes the stay for that night.</p>' : ''}
    <div class="preview-wrap"><table class="preview"><thead><tr>${s.headers.map((h, i) => `<th><span class="orig">${esc(h)}</span>${noFields ? '' : `<select data-col="${i}"><option value="">${unmappedLabel}</option>${fields.map((f) => `<option value="${f}" ${s.mapping[i] === f ? 'selected' : ''}>${FIELD_LABELS[f]}</option>`).join('')}</select>`}</th>`).join('')}</tr></thead>
      <tbody>${s.rows.slice(0, 6).map((r) => `<tr>${s.headers.map((_, i) => `<td>${esc(cell(r[i]))}</td>`).join('')}</tr>`).join('')}${s.rows.length > 6 ? `<tr><td colspan="${s.headers.length}" class="muted ital">… ${s.rows.length - 6} more</td></tr>` : ''}</tbody></table></div>
  </section>`;
}

function previewHTML(r) {
  const li = (arr, fn) => (arr.length ? `<ul class="rows compact">${arr.map((x) => `<li class="row">${fn(x)}</li>`).join('')}</ul>` : '');
  const kindTag = (it) => (it.kind && it.kind !== 'sight' && it.kind !== 'other' ? ` <span class="tag">${esc(it.kind)}</span>` : '');
  return `<section class="ai-preview">
    <div class="section-head"><h3>What Claude read</h3><span class="muted small">${esc(summarize(r))}</span></div>
    ${r.trip.name || r.trip.start ? `<p><b>${esc(r.trip.name || 'Trip')}</b>${r.trip.start ? `, ${esc(r.trip.start)}${r.trip.end ? ` to ${esc(r.trip.end)}` : ''}` : ''}</p>` : ''}
    ${r.days.map((d) => `<div class="ai-day"><div class="ai-day-head"><b>${d.date ? esc(fmtShort(d.date)) : 'Undated'}</b>${d.city ? ` <span class="day-city">${esc(d.city)}</span>` : ''}${d.title ? ` <span class="ital muted">${esc(d.title)}</span>` : ''}</div>
      ${d.items.length ? `<ol class="ai-items">${d.items.map((it) => `<li><span class="time">${esc(it.time)}</span><span>${esc(it.title)}${kindTag(it)}${it.notes ? `<span class="small muted"> — ${esc(it.notes)}</span>` : ''}</span></li>`).join('')}</ol>` : ''}
      ${d.notes ? `<div class="small muted ai-notes">${esc(d.notes)}</div>` : ''}</div>`).join('')}
    ${r.hotels.length ? '<h4>Stays</h4>' : ''}${li(r.hotels, (h) => `<span class="name">${esc(h.name)}</span><span class="meta">${h.checkIn ? `${esc(fmtShort(h.checkIn))} to ${esc(fmtShort(h.checkOut))}` : ''}${h.address ? ` · ${esc(h.address)}` : ''}${h.price ? ` · ${esc(h.price)}` : ''}</span>`)}
    ${r.tickets.length ? '<h4>Tickets</h4>' : ''}${li(r.tickets, (k) => `<span class="name">${esc(k.mode)} ${esc(k.from)} → ${esc(k.to)}</span><span class="meta">${k.date ? esc(fmtShort(k.date)) : ''}${k.depart ? ` ${esc(k.depart)}` : ''}${k.arrive ? `–${esc(k.arrive)}` : ''}${k.number ? ` · ${esc(k.number)}` : ''}${k.price ? ` · ${esc(k.price)}` : ''}</span>`)}
    ${r.food.length ? '<h4>Food</h4>' : ''}${li(r.food, (f) => `<span class="name">${f.must ? '<span class="star">★</span> ' : ''}${esc(f.name)}</span><span class="meta">${[f.city, f.cuisine].filter(Boolean).map(esc).join(' · ')}</span>`)}
    ${r.spots.length ? '<h4>Spots</h4>' : ''}${li(r.spots, (p) => `<span class="name">${esc(p.name)}</span><span class="meta">${[p.city, p.tags].filter(Boolean).map(esc).join(' · ')}</span>`)}
    ${r.checklist.length ? '<h4>Checklist</h4>' : ''}${li(r.checklist, (c) => `<span class="name">${esc(c.text)}</span><span class="meta">${esc(c.group)}${c.due ? ` · by ${esc(fmtShort(c.due))}` : ''}</span>`)}
    ${r.trip.notes ? `<h4>Trip notes</h4><p class="small muted ai-notes">${esc(r.trip.notes)}</p>` : ''}
    <div class="toolbar">
      ${isEmpty() ? '<button class="btn" data-act="ai-add">Put this in the planner</button>' : '<button class="btn" data-act="ai-replace">Replace the current trip with this</button><button class="btn quiet" data-act="ai-add">Add to the current trip</button>'}
      <button class="btn quiet" data-act="ai-discard">Discard</button>
    </div>
  </section>`;
}

export function render(root) {
  const pending = targets().length;
  const canAI = ai.enabled();
  const loaded = sheets.length || images.length || aiResult || lastRead || status;
  root.innerHTML = `<div class="section-head"><h2>Import</h2></div>
    <p class="muted">${canAI ? 'Choose the spreadsheet you planned in. Claude reads the whole workbook and shows what it found before anything goes into the trip.' : 'Choose the spreadsheet you planned in. Each sheet is read separately; check the guessed column roles, then import it.'}</p>
    <div class="import-controls">
      <label class="btn">Choose a file<input type="file" hidden data-act="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt,.ods,.json"></label>
      ${loaded ? '<button class="btn quiet" data-act="clear">Start again</button>' : ''}
    </div>
    <details class="small"><summary class="muted">Or paste rows copied from a sheet</summary>
      <textarea data-act="paste" class="paste" placeholder="Paste cells here, then press Read"></textarea>
      <div class="toolbar"><button class="btn quiet" data-act="read-paste">Read pasted rows</button></div>
    </details>
    ${imported ? '<div class="map-banner"><span>The import is in the trip.</span><a class="btn" href="#itinerary">Open the itinerary</a><a class="btn quiet" href="#map">Open the map</a></div>' : ''}
    <p class="small" data-status>${status}</p>
    ${lastRead && !aiResult ? (canAI
      ? `<div class="toolbar"><button class="btn" data-act="ai-read" ${aiBusy ? 'disabled' : ''}>${aiBusy ? 'Reading…' : 'Read everything with Claude'}</button><span class="muted small" data-ai-note>${esc(aiNote)}</span></div>`
      : '<p class="small muted">Add a Claude API key under <a href="#trip">Settings</a> to have the whole workbook read and cleaned up in one go. Without it, import sheet by sheet below.</p>') : ''}
    ${aiResult ? previewHTML(aiResult) : ''}
    <div class="toolbar small" data-after>
      ${pending ? `<button class="btn" data-act="locate">Locate ${pending} place${pending === 1 ? '' : 's'} on the map</button><span class="muted" data-progress></span>` : ''}
      ${images.length && !imagesDone ? `<button class="btn quiet" data-act="images">Add ${images.length} picture${images.length === 1 ? '' : 's'} from the workbook to the moodboard</button>` : ''}
    </div>
    <details class="small muted"><summary>What the importer understands</summary>
      <ul>
        <li>With a Claude key: any layout. The sheets are sent as text, with hyperlinks, and come back as a cleaned-up trip: proper names and punctuation, dates and 24-hour times, trains and flights as tickets, nights grouped into stays, meals and markets as food spots, wish lists as spots, things to book as checklist items, and a map-search name for every stop. You see the result before it goes in, and can replace the current trip or add to it. Places are then located and walking times worked out.</li>
        <li>Without a key, itinerary with one row per day: a date in each row, activities spread across the columns (a number next to an activity is hours), the hotel name and address at the end of the row, notes and the price. Consecutive rows with the same address become one stay. Cells like “Train Barcelona to Madrid 10:36-1:53” or “Flight Seville to Lisbon 4pm” become tickets as well as stops.</li>
        <li>Itinerary, one row per activity: date column (blank dates carry down), optional time column, activity column. Several lines in one cell become several items.</li>
        <li>Hotels, trains and flights, food and tourist spots as tables with one row per thing. Hyperlinks on cells are kept. Pictures embedded in the workbook can be added to the moodboard. Sheets of free text are skipped unless you choose otherwise.</li>
        <li>Google Maps saved lists: export with Google Takeout (Maps, your places). A list's CSV (Title, Note, URL, Tags) or the Saved Places JSON becomes spots with their Google Maps links and, from the JSON, coordinates.</li>
      </ul></details>
    ${sheets.length && canAI ? `<details class="manual-import"><summary class="small muted">Import sheet by sheet instead (${sheets.length} sheet${sheets.length === 1 ? '' : 's'})</summary><div data-sheets>${sheets.map(sheetHTML).join('')}</div></details>` : `<div data-sheets>${sheets.map(sheetHTML).join('')}</div>`}`;

  const setStatus = (t, html = false) => { status = html ? t : esc(t); root.querySelector('[data-status]').innerHTML = status; };
  const afterRead = async (res, label) => {
    sheets = res.sheets;
    lastRead = Object.keys(res.rawGrids || {}).length ? { rawGrids: res.rawGrids, rawLinks: res.rawLinks || {} } : null;
    aiResult = null; aiNote = '';
    imagesDone = false;
    images = [];
    if (res.buf) {
      try {
        images = await extractImages(res.buf, (sheetName, row) => labelNear(res.rawGrids[sheetName], row));
      } catch (err) { console.warn('images', err); }
    }
    const kinds = sheets.filter((s) => s.type !== 'skip').length;
    const n = Object.keys(res.rawGrids).length || sheets.length;
    setStatus(n ? `Read ${n} sheet${n === 1 ? '' : 's'} from ${label}${images.length ? `, plus ${images.length} picture${images.length === 1 ? '' : 's'}` : ''}.${ai.enabled() ? ' Next, let Claude read it.' : ` ${kinds < sheets.length ? `${sheets.length - kinds} look like free text and are set to skip. ` : ''}Check the roles below, then import each sheet.`}` : 'No usable rows found.');
    render(root);
  };
  root.querySelector('[data-act=file]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    fileName = f.name;
    try {
      if (/\.json$/i.test(f.name)) {
        const sheet = readTakeoutJSON(await f.text());
        if (!sheet) { setStatus('That JSON is not a Google Maps export. A trip backup is restored under Settings.'); return; }
        await afterRead({ sheets: [sheet], rawGrids: {}, buf: null }, f.name);
      } else await afterRead(await readWorkbook(f), f.name);
    }
    catch (err) { setStatus(`Could not read that file: ${err.message}`); }
  };
  root.querySelector('[data-act=read-paste]').onclick = async () => {
    const text = root.querySelector('[data-act=paste]').value;
    if (!text.trim()) return;
    fileName = '';
    try { const res = await readWorkbook(text, true); if (res.sheets[0]) res.sheets[0].name = 'Pasted rows'; await afterRead(res, 'the pasted rows'); }
    catch (err) { setStatus(`Could not read that: ${err.message}`); }
  };

  const clearBtn = root.querySelector('[data-act=clear]');
  if (clearBtn) clearBtn.onclick = () => {
    if (aiBusy || !confirm('Clear the loaded workbook, its pictures and what Claude read from this page? Nothing already imported into the trip is affected.')) return;
    sheets = []; images = []; imagesDone = false; status = ''; fileName = ''; lastRead = null; aiResult = null; aiNote = ''; imported = false;
    render(root);
  };
  const aiBtn = root.querySelector('[data-act=ai-read]');
  if (aiBtn) aiBtn.onclick = async () => {
    aiBusy = true; aiBtn.disabled = true; aiBtn.textContent = 'Reading…';
    const note = root.querySelector('[data-ai-note]');
    const t0 = Date.now();
    try {
      const { result, usage, skipped } = await readWithClaude({ ...lastRead, fileName, onProgress: (p) => { note.textContent = `${p} (${Math.round((Date.now() - t0) / 1000)} s)`; } });
      aiResult = result;
      aiNote = '';
      setStatus(`Claude read it in ${Math.round((Date.now() - t0) / 1000)} s (${ai.costNote(usage)})${skipped ? `; ${skipped} sheet${skipped === 1 ? ' was' : 's were'} too large and left out` : ''}. Check below, then put it in the planner.`);
    } catch (err) { aiNote = ''; setStatus(err.message); }
    aiBusy = false;
    render(root);
  };
  const pv = root.querySelector('.ai-preview');
  if (pv) pv.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=ai-replace],[data-act=ai-add],[data-act=ai-discard]');
    if (!b || !aiResult) return;
    if (b.dataset.act === 'ai-discard') { aiResult = null; render(root); return; }
    const replace = b.dataset.act === 'ai-replace';
    if (replace && !confirm('Replace the itinerary, stays, tickets, food, spots and checklist on this device with what Claude read? Moodboard and keys stay.')) return;
    const counts = applyAI(aiResult, replace);
    aiResult = null; imported = true;
    if (!trip.name && fileName) trip.name = fileName.replace(/\.[^.]+$/, '').replace(/[_-]?\s*\d{1,2}[._-]\d{1,2}[._-]\d{2,4}\s*$/, '').replace(/[_-]+/g, ' ').trim();
    save(true);
    setStatus(`${replace ? 'Replaced' : 'Added'}: ${describe(counts)}. Locating the places…`);
    render(root);
    const prog = root.querySelector('[data-progress]');
    const lb = root.querySelector('[data-act=locate]');
    if (lb) {
      const r = await locateAll(prog, lb);
      const w = await routeAll((t) => { prog.textContent = t; });
      setStatus(`${replace ? 'Replaced' : 'Added'}: ${describe(counts)}. Located ${r.found} place${r.found === 1 ? '' : 's'}${r.missed.length ? `, ${r.missed.length} not found (fix them from the Itinerary with Locate)` : ''}${w.done ? `, walking times for ${w.done} day${w.done === 1 ? '' : 's'}` : ''}. The <a href="#map">Map</a> and <a href="#itinerary">Itinerary</a> are ready.`, true);
      render(root);
    }
  });

  root.querySelector('[data-sheets]').addEventListener('change', (e) => {
    const sec = e.target.closest('[data-sheet]');
    if (!sec) return;
    const s = sheets[+sec.dataset.sheet];
    if (e.target.dataset.act === 'type') { s.type = e.target.value; s.mapping = guessMapping(s.type, s.headers, s.rows); render(root); }
    else if (e.target.dataset.col !== undefined) {
      const i = +e.target.dataset.col;
      if (e.target.value) { if (e.target.value !== 'ignore') for (const k of Object.keys(s.mapping)) if (s.mapping[k] === e.target.value) delete s.mapping[k]; s.mapping[i] = e.target.value; }
      else delete s.mapping[i];
      render(root);
    }
  });
  root.querySelector('[data-sheets]').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act=import]');
    if (!btn) return;
    const s = sheets[+btn.closest('[data-sheet]').dataset.sheet];
    const counts = mergeInto(convert(s));
    s.done = true; imported = imported || !!describe(counts);
    if (!trip.name && fileName) trip.name = fileName.replace(/\.[^.]+$/, '').replace(/[_-]?\s*\d{1,2}[._-]\d{1,2}[._-]\d{2,4}\s*$/, '').replace(/[_-]+/g, ' ').trim();
    save(true);
    const d = describe(counts);
    setStatus(d ? `Imported ${d}. Locating the places so they show on the map…` : 'Nothing was imported. Check the column roles, especially the name or activity column.');
    render(root);
    const next = root.querySelector('[data-act=locate]');
    if (d && next && navigator.onLine) next.click();   // same as after a Claude import: places go on the map without a second button
  });
  const lb = root.querySelector('[data-act=locate]');
  if (lb) lb.onclick = async () => { await locateAll(root.querySelector('[data-progress]'), lb); };
  const ib = root.querySelector('[data-act=images]');
  if (ib) ib.onclick = async () => {
    ib.disabled = true;
    for (const im of images) { const key = uid(); await putBlob(key, im.blob); trip.mood.push({ id: uid(), blob: key, caption: im.caption }); }
    imagesDone = true;
    save(true);
    setStatus(`Added ${images.length} pictures to the moodboard. They live on this device only.`);
    render(root);
  };
}

function describe(counts) {
  const parts = [];
  if (counts.items) parts.push(`${counts.items} stops across ${counts.days} day${counts.days === 1 ? '' : 's'}`);
  if (counts.hotels) parts.push(`${counts.hotels} stay${counts.hotels === 1 ? '' : 's'}`);
  if (counts.tickets) parts.push(`${counts.tickets} ticket${counts.tickets === 1 ? '' : 's'}`);
  if (counts.food) parts.push(`${counts.food} food spot${counts.food === 1 ? '' : 's'}`);
  if (counts.spots) parts.push(`${counts.spots} spot${counts.spots === 1 ? '' : 's'}`);
  if (counts.checklist) parts.push(`${counts.checklist} checklist item${counts.checklist === 1 ? '' : 's'}`);
  if (counts.notes) parts.push('notes');
  return parts.join(', ');
}

// caption for a picture anchored at a row: a short lone text cell within a few rows
function labelNear(grid, row) {
  if (!grid) return '';
  for (const off of [0, 1, 2, -1, -2, 3, -3]) {
    const r = grid[row + off];
    if (!r) continue;
    const cells = r.filter((v) => v != null && v !== '');
    const text = cells.filter((v) => typeof v === 'string' && v.length <= 40 && !/\d{3,}/.test(v));
    if (cells.length <= 3 && text.length >= 1 && text.length === cells.filter((v) => typeof v === 'string').length) return text.join(' · ');
  }
  return '';
}
