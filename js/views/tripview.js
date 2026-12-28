import { trip, save, add, update, remove, cities, exportJSON, replace, shareURL, currentId, deleteTrip } from '../store.js';
import { esc, fmtShort, hasCoords, download, todayISO } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { locateAll, targets } from '../locate.js';
import { placeLinks, notesHTML, empty } from '../ui.js';
import { delBlob } from '../idb.js';

// Uploaded moodboard photos live in IndexedDB on this device; drop the ones the incoming trip does not reference.
function dropPhotos(next) {
  const keep = new Set((next.mood || []).map((m) => m.blob).filter(Boolean));
  for (const m of trip.mood) if (m.blob && !keep.has(m.blob)) delBlob(m.blob);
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
      <div class="field"><label for="t-notes">Notes shown on Today (addresses, numbers, wifi, phrases, anything you keep looking up)</label><textarea id="t-notes" name="notes" rows="5">${esc(trip.notes)}</textarea>${trip.notes ? '<div><button type="button" class="btn danger" data-act="clear-notes" aria-label="Clear the trip notes">Clear all</button></div>' : ''}</div>
      <div class="field half"><label for="t-gmaps">Google Maps API key (optional)</label><input id="t-gmaps" name="gmapsKey" value="${esc(trip.gmapsKey || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza…"></div>
      <div class="field half"><label for="t-ai">Claude API key (optional)</label><input id="t-ai" name="aiKey" value="${esc(trip.aiKey || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></div>
    </form>
    <details class="small muted gmaps-help"><summary>Setting up the Claude key</summary>
      <ol>
        <li>Create a key at <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com, API keys</a> (a Claude Console account with credits; this is separate from a claude.ai subscription).</li>
        <li>Paste it here. With it, Import can read a whole workbook in one go and clean it up, and the Suggestions page can review the itinerary. Calls go straight from this browser to Anthropic; nothing passes through a server of ours.</li>
        <li>Reading a workbook costs roughly ten to fifty cents; a round of suggestions, which searches the web, up to a couple of dollars. The key is saved on this device and travels with the share link, like the Maps key.</li>
      </ol></details>
    <details class="small muted gmaps-help"><summary>Setting up the Google Maps key</summary>
      <ol>
        <li>Open <a href="https://console.cloud.google.com/google/maps-apis/api-list" target="_blank" rel="noopener">Google Cloud Console, Maps APIs</a>, pick or create a project with billing on, and enable <b>Maps JavaScript API</b> and <b>Places API (New)</b>.</li>
        <li>Under <a href="https://console.cloud.google.com/google/maps-apis/credentials" target="_blank" rel="noopener">Keys &amp; Credentials</a> create an API key. Restrict it: application restriction “Websites”, allowed referrers <span class="conf">${esc(location.origin)}/*</span> and <span class="conf">http://localhost:8000/*</span>; API restriction to the two APIs above.</li>
        <li>Paste the key here. It is saved on this device and travels with the share link, not in the site's code. With it, the map is Google's, pins come from Google Places (with the place's Google Maps link and rating), and “Locate” uses Google first.</li>
        <li>Bookmarking into your Google Maps account itself has no public API. Each pin's “Open in Google Maps” link lands on the exact place, where Save is one tap. The other way round works: export your saved lists with <a href="https://takeout.google.com/" target="_blank" rel="noopener">Google Takeout</a> (Maps, your places) and drop the CSV or Saved Places JSON on the Import page.</li>
      </ol></details>

    <div class="section-head"><h2>Stays</h2><div class="toolbar"><button class="btn" data-act="add-hotel">Add a stay</button>${hotels.length ? '<button class="btn danger" data-act="clear-hotels" aria-label="Clear all stays">Clear all</button>' : ''}</div></div>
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
      <button class="btn danger" data-act="clear">Delete this trip</button>
    </div>
    <p class="small muted" data-share></p>`;

  const form = root.querySelector('[data-form]');
  form.addEventListener('change', () => { for (const k of ['name', 'start', 'end', 'notes', 'gmapsKey', 'aiKey']) trip[k] = form.elements[k].value.trim(); save(); });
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
    if (act === 'clear-notes') {
      if (!trip.notes || !confirm('Clear the trip notes? Nothing else is affected.')) return;
      trip.notes = '';
      save();
    }
    if (act === 'clear-hotels') {
      const n = trip.hotels.length;
      if (!n || !confirm(`Remove all ${n} stay${n === 1 ? '' : 's'}? Nothing else is affected.`)) return;
      trip.hotels = [];
      save();
    }
    if (act === 'share') {
      const url = shareURL();
      const out = root.querySelector('[data-share]');
      try { await navigator.clipboard.writeText(url); out.textContent = `Copied. ${(url.length / 1024).toFixed(0)} KB link.`; }
      catch { out.innerHTML = `Copy this: <input value="${esc(url)}" readonly style="width:100%">`; }
    }
    if (act === 'export') download(`${(trip.name || 'trip').replace(/[^\w-]+/g, '-')}-${todayISO()}.json`, exportJSON());
    if (act === 'clear') {
      if (!confirm(`Delete ${trip.name ? `“${trip.name}”` : 'this trip'} from this device, including its uploaded photos? Other trips stay. Download a backup first if you want to keep it.`)) return;
      dropPhotos({}); deleteTrip(currentId);
      location.hash = '#home'; location.reload();
    }
    if (act === 'locate-all') locateAll(root.querySelector('[data-progress]'), btn);
  });
  root.querySelector('[data-act=restore]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const t = JSON.parse(await f.text());
      // Any valid JSON used to pass and replace the trip with a blank one; only an object with trip fields counts as a backup.
      if (!t || typeof t !== 'object' || Array.isArray(t) || !['days', 'hotels', 'food', 'spots', 'tickets', 'mood', 'checklist', 'name'].some((k) => k in t)) throw new Error('not a trip');
      const days = Array.isArray(t.days) ? t.days.length : 0;
      const what = `${t.name ? `"${t.name}"` : 'this backup'} (${days} day${days === 1 ? '' : 's'})`;
      if (confirm(`Replace the current trip with ${what}?`)) { dropPhotos(t); replace(t); }
    } catch { alert('That file is not a trip backup.'); }
  };
}
