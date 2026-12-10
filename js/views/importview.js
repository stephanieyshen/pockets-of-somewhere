import { trip, save } from '../store.js';
import { esc } from '../util.js';
import { readWorkbook, TYPES, FIELD_LABELS, guessMapping, convert, mergeInto, toISODate, toTime } from '../importer.js';

let sheets = [];
let status = '';

function cell(v) {
  if (v == null) return '';
  if (v instanceof Date) return toISODate(v) ? `${toISODate(v)}${toTime(v) ? ` ${toTime(v)}` : ''}` : toTime(v);
  return String(v);
}

function sheetHTML(s, idx) {
  const fields = TYPES[s.type].fields;
  return `<section class="sheet" data-sheet="${idx}">
    <div class="section-head"><h3>“${esc(s.name)}” <span class="muted small">${s.rows.length} rows</span></h3>
      <div class="toolbar small">
        <label>Import as <select data-act="type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
        <button class="btn" data-act="import" ${s.done ? 'disabled' : ''}>${s.done ? 'Imported' : 'Import this sheet'}</button>
      </div></div>
    <div class="preview-wrap"><table class="preview"><thead><tr>${s.headers.map((h, i) => `<th><span class="orig">${esc(h)}</span><select data-col="${i}"><option value="">skip</option>${fields.map((f) => `<option value="${f}" ${s.mapping[i] === f ? 'selected' : ''}>${FIELD_LABELS[f]}</option>`).join('')}</select></th>`).join('')}</tr></thead>
      <tbody>${s.rows.slice(0, 6).map((r) => `<tr>${s.headers.map((_, i) => `<td>${esc(cell(r[i]))}</td>`).join('')}</tr>`).join('')}${s.rows.length > 6 ? `<tr><td colspan="${s.headers.length}" class="muted ital">… ${s.rows.length - 6} more</td></tr>` : ''}</tbody></table></div>
  </section>`;
}

export function render(root) {
  root.innerHTML = `<div class="section-head"><h2>Import</h2></div>
    <p>Drop in the spreadsheet you have been planning in. Each sheet is read separately: the kind of thing it holds and which column is which are guessed from the headers, and you can correct both before importing. Excel, Numbers exported to Excel, Google Sheets downloaded as .xlsx, and CSV all work.</p>
    <div class="import-controls">
      <label class="btn">Choose a file<input type="file" hidden data-act="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt,.ods"></label>
      <span class="muted small">or paste rows below (copied straight from a sheet)</span>
    </div>
    <textarea data-act="paste" class="paste" placeholder="Paste cells here, then press Read"></textarea>
    <div class="toolbar"><button class="btn quiet" data-act="read-paste">Read pasted rows</button><span class="muted small" data-status>${esc(status)}</span></div>
    <details class="small muted"><summary>What the importer understands</summary>
      <ul>
        <li>Hotels: name, city, address, check-in, check-out, confirmation, price, link, notes.</li>
        <li>Trains and flights: from, to, date, departure, arrival, carrier, number, seat, confirmation, price. The mode is guessed from the words in the row if there is no column for it.</li>
        <li>Itinerary: one row per activity with a date column (blank dates carry down from the row above), an optional time column and an activity column. Several lines in one cell become several items. “Day 3” works as a date if the trip start is set.</li>
        <li>Food and tourist spots: name, city, address, links, cuisine or tags, a must-try or rating column, notes.</li>
      </ul></details>
    <div data-sheets>${sheets.map(sheetHTML).join('')}</div>`;

  const setStatus = (t) => { status = t; root.querySelector('[data-status]').textContent = t; };
  root.querySelector('[data-act=file]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { sheets = await readWorkbook(f); setStatus(sheets.length ? `Read ${sheets.length} sheet${sheets.length === 1 ? '' : 's'} from ${f.name}.` : 'No usable rows found.'); }
    catch (err) { setStatus(`Could not read that file: ${err.message}`); }
    render(root);
  };
  root.querySelector('[data-act=read-paste]').onclick = async () => {
    const text = root.querySelector('[data-act=paste]').value;
    if (!text.trim()) return;
    try { sheets = await readWorkbook(text, true); if (sheets[0]) sheets[0].name = 'Pasted rows'; setStatus(sheets.length ? 'Read the pasted rows.' : 'Nothing recognisable there.'); }
    catch (err) { setStatus(`Could not read that: ${err.message}`); }
    render(root);
  };
  root.querySelector('[data-sheets]').addEventListener('change', (e) => {
    const sec = e.target.closest('[data-sheet]');
    if (!sec) return;
    const s = sheets[+sec.dataset.sheet];
    if (e.target.dataset.act === 'type') { s.type = e.target.value; s.mapping = guessMapping(s.type, s.headers); render(root); }
    else if (e.target.dataset.col !== undefined) {
      const i = +e.target.dataset.col;
      if (e.target.value) { for (const k of Object.keys(s.mapping)) if (s.mapping[k] === e.target.value) delete s.mapping[k]; s.mapping[i] = e.target.value; }
      else delete s.mapping[i];
      render(root);
    }
  });
  root.querySelector('[data-sheets]').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act=import]');
    if (!btn) return;
    const s = sheets[+btn.closest('[data-sheet]').dataset.sheet];
    const counts = mergeInto(convert(s));
    s.done = true;
    save(true);
    const parts = [];
    if (counts.hotels) parts.push(`${counts.hotels} stays`);
    if (counts.tickets) parts.push(`${counts.tickets} tickets`);
    if (counts.items) parts.push(`${counts.items} itinerary items across ${counts.days} new days`);
    if (counts.food) parts.push(`${counts.food} food spots`);
    if (counts.spots) parts.push(`${counts.spots} spots`);
    setStatus(parts.length ? `Imported ${parts.join(', ')}. Next: locate them under Trip so they show on the map.` : 'Nothing was imported. Check the column mapping, especially the name or activity column.');
    render(root);
  });
}
