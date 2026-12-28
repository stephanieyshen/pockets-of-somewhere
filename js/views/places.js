import { trip, save, add, update, remove, cities, sortedDays, nextSeq } from '../store.js';
import { esc, groupBy, hasCoords, fmtShort, uid } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { placeLinks, notesHTML, empty, cityOptions, unlocatedNote, menu, icon } from '../ui.js';

const filter = { food: '', spots: '' };

const CFG = {
  food: { title: 'Food', schema: FIELDS.food, doneKey: 'tried', doneLabel: 'tried', flagKey: 'must',
    discover: (c) => [
      ['Google Maps, best rated', `https://www.google.com/maps/search/${encodeURIComponent(`best restaurants in ${c}`)}`],
      ['TikTok', `https://www.tiktok.com/search?q=${encodeURIComponent(`${c} food`)}`],
      ['Instagram', `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(`${c}food`)}`],
      ['Reddit', `https://www.reddit.com/search/?q=${encodeURIComponent(`${c} where to eat`)}`],
    ] },
  spots: { title: 'Spots', schema: FIELDS.spot, doneKey: 'visited', doneLabel: 'visited', flagKey: null,
    discover: (c) => [
      ['Google Maps, top attractions', `https://www.google.com/maps/search/${encodeURIComponent(`top attractions in ${c}`)}`],
      ['TikTok', `https://www.tiktok.com/search?q=${encodeURIComponent(`${c} things to do`)}`],
      ['Instagram', `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(c.replace(/\s+/g, ''))}`],
      ['Atlas Obscura', `https://www.atlasobscura.com/search?q=${encodeURIComponent(c)}`],
    ] },
};

function rowHTML(coll, o) {
  const cfg = CFG[coll];
  const done = o[cfg.doneKey];
  const flag = cfg.flagKey && o[cfg.flagKey] ? `<span class="star">${icon('star', 'must try')}</span>` : '';
  const meta = [o.cuisine, o.tags, o.rating != null && o.rating !== '' ? `rated ${o.rating}` : '', o.address].filter(Boolean).map(esc).join(' · ');
  const links = coll === 'spots' ? placeLinks(o, [['Google Maps', o.maps], ['Instagram', o.insta], ['TikTok', o.tiktok]]) : placeLinks(o);
  return `<li class="row${done ? ' done' : ''}" data-id="${o.id}">
    <span class="name"><input type="checkbox" class="check" data-act="toggle" ${done ? 'checked' : ''} aria-label="${cfg.doneLabel}"> ${flag}<span class="text" data-act="edit" title="Edit">${esc(o.name)}</span></span>
    <span class="actions"><button data-act="plan" title="Put this on a day of the itinerary">Add to a day</button></span>
    ${meta ? `<span class="meta">${meta}</span>` : ''}
    <span class="links">${links}</span>
    ${o.notes ? notesHTML(o.notes) : ''}
  </li>`;
}

function renderPlaces(root, coll) {
  const cfg = CFG[coll];
  const all = trip[coll];
  const cs = cities();
  if (filter[coll] && !cs.includes(filter[coll])) filter[coll] = '';   // the filtered city is gone, show everything
  const city = filter[coll];
  const list = all.filter((o) => !city || (o.city || '').trim() === city);
  const sorter = (a, b) => ((a[cfg.doneKey] ? 1 : 0) - (b[cfg.doneKey] ? 1 : 0)) || ((b[cfg.flagKey] ? 1 : 0) - (a[cfg.flagKey] ? 1 : 0)) || (b.rating || 0) - (a.rating || 0) || (a.name || '').localeCompare(b.name || '');
  const groups = city ? [[city, list]] : [...groupBy(list, (o) => (o.city || '').trim() || 'Anywhere').entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const doneCount = all.filter((o) => o[cfg.doneKey]).length;
  const discoverCities = city ? [city] : cs;
  root.innerHTML = `<div class="tabs">${Object.keys(CFG).map((k) => `<a href="#${k}" class="${k === coll ? 'current' : ''}">${CFG[k].title} <span class="count">${trip[k].length}</span></a>`).join('')}</div>
    <div class="section-head"><h2>${cfg.title} <span class="muted small">${all.length ? `${doneCount} of ${all.length} ${cfg.doneLabel}` : ''}</span></h2>
    <div class="toolbar small">
      ${cs.length ? `<select data-act="city" aria-label="city">${cityOptions(cs, city)}</select>` : ''}
      ${unlocatedNote(all.filter((o) => !hasCoords(o)).length)}
      <button class="btn" data-act="add">Add ${coll === 'food' ? 'food' : 'a spot'}</button>
      ${menu([all.length ? `<button class="danger" data-act="clear">Clear all ${cfg.title.toLowerCase()}</button>` : ''])}
    </div></div>
    ${list.length ? groups.map(([c, items]) => `${groups.length > 1 || !city ? `<h3>${esc(c)}</h3>` : ''}<ul class="rows">${items.sort(sorter).map((o) => rowHTML(coll, o)).join('')}</ul>`).join('') : empty('Nothing here yet')}
    ${discoverCities.length ? `<details class="find-more"><summary>Find more places</summary><ul class="discover">${discoverCities.map((c) => `<li><span>${esc(c)}</span> ${cfg.discover(c).map(([l, u]) => `<a href="${u}" target="_blank" rel="noopener">${l}</a>`).join('')}</li>`).join('')}</ul></details>` : ''}`;

  const sel = root.querySelector('[data-act=city]');
  if (sel) sel.onchange = () => { filter[coll] = sel.value; renderPlaces(root, coll); };
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.dataset.act === 'city') return;
    const row = btn.closest('[data-id]');
    const o = row ? trip[coll].find((x) => x.id === row.dataset.id) : null;
    const act = btn.dataset.act;
    if (act === 'toggle') { o[cfg.doneKey] = btn.checked; save(); }
    else if (act === 'add') editPlace(coll, null);
    else if (act === 'clear') {
      if (!trip[coll].length || !confirm(`Remove all ${trip[coll].length} entr${trip[coll].length === 1 ? 'y' : 'ies'} from ${cfg.title}? Nothing else is affected.`)) return;
      trip[coll] = [];
      save();
    }
    else if (act === 'edit') editPlace(coll, o);
    else if (act === 'plan') planPlace(coll, o);
  });
}

function editPlace(coll, o) {
  const cfg = CFG[coll];
  openEditor({
    title: o ? `Edit ${o.name}` : `Add to ${cfg.title.toLowerCase()}`, fields: cfg.schema, values: o || { city: filter[coll] }, locate: true,
    onSave: (v) => { if (o) update(coll, o.id, v); else add(coll, v); },
    onDelete: o ? () => remove(coll, o.id) : null,
  });
}

export function planPlace(coll, o) {
  const days = sortedDays();
  if (!days.length) { alert('Add a day to the itinerary first.'); return; }
  openEditor({
    title: `Put “${o.name}” on a day`, saveLabel: 'Add',
    fields: [
      { key: 'day', label: 'Day', type: 'select', options: days.map((d, i) => [d.id, `Day ${i + 1} · ${d.date ? fmtShort(d.date) : 'undated'}${d.city ? ` · ${d.city}` : ''}`]) },
      { key: 'time', label: 'Time', type: 'time', half: true },
    ],
    values: { day: (days.find((d) => (d.city || '').trim() === (o.city || '').trim()) || days[0]).id },
    onSave: (v) => {
      const day = days.find((d) => d.id === v.day);
      day.items.push({ id: uid(), seq: nextSeq(day), time: v.time, title: o.name, kind: coll === 'food' ? 'food' : 'sight', address: o.address || '', lat: o.lat ?? null, lng: o.lng ?? null, link: o.link || o.maps || '', notes: o.cuisine || o.tags || '', done: false });
      save();
    },
  });
}

export const food = { render: (root) => renderPlaces(root, 'food') };
export const spots = { render: (root) => renderPlaces(root, 'spots') };
