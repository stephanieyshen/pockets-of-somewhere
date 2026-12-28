import { trip, save, sortedDays } from '../store.js';
import { esc, fmtShort, fmtDate, host, groupBy, localISO } from '../util.js';
import { empty } from '../ui.js';
import * as ai from '../ai.js';
import { review, applyAction, addPlace } from '../advice.js';

let busy = false;
let status = '';
let showDismissed = false;

const KIND_LABEL = { group: 'geography', order: 'order', timing: 'timing', booking: 'booking', closure: 'closed', pace: 'pace', transport: 'transport', warning: 'heads-up', other: 'note' };

function dayLink(date) {
  if (!date) return '';
  const d = sortedDays().find((x) => x.date === date);
  return d ? `<a href="#map/${d.id}">${esc(fmtShort(date))}</a>` : esc(fmtShort(date));
}

function suggestionHTML(s) {
  const act = s.action ? { move: 'Move it', reorder: 'Reorder the day', add_check: 'Add to checklist' }[s.action.type] : '';
  return `<li class="row advice${s.state ? ` ${s.state}` : ''}" data-id="${s.id}">
    <span class="name">${esc(s.title)}<span class="tag">${KIND_LABEL[s.kind] || s.kind}</span>${s.day ? `<span class="muted small day-ref">${dayLink(s.day)}</span>` : ''}</span>
    <span class="actions">${s.state ? `<button data-act="undo">${s.state === 'done' ? 'done' : 'dismissed'} · undo</button>` : `${act ? `<button data-act="apply">${act}</button>` : ''}<button data-act="done">done</button><button data-act="dismiss">dismiss</button>`}</span>
    <span class="meta">${esc(s.detail)}${s.source ? ` <a href="${esc(s.source)}" target="_blank" rel="noopener">${esc(host(s.source))}</a>` : ''}</span>
  </li>`;
}
function placeHTML(p) {
  return `<li class="row advice${p.added ? ' done' : ''}" data-id="${p.id}">
    <span class="name">${esc(p.name)}<span class="tag">${p.type === 'food' ? 'food' : 'spot'}</span>${p.nearDay ? `<span class="muted small day-ref">near ${dayLink(p.nearDay)}</span>` : ''}</span>
    <span class="actions">${p.added ? `<a href="#${p.type === 'food' ? 'food' : 'spots'}">added</a>` : `<button data-act="add">Add to ${p.type === 'food' ? 'Food' : 'Spots'}</button>`}</span>
    <span class="meta">${p.what ? `<b>${esc(p.what)}</b> ` : ''}${esc(p.why)}${p.source ? ` <a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(host(p.source))}</a>` : ''}</span>
  </li>`;
}

export function render(root) {
  const a = trip.advice;
  const can = ai.enabled();
  const hasPlan = trip.days.some((d) => d.items.length);
  const open = a ? a.suggestions.filter((s) => !s.state) : [];
  const hidden = a ? a.suggestions.filter((s) => s.state) : [];
  root.innerHTML = `<div class="section-head"><h2>Suggestions</h2><div class="toolbar">
      ${can && hasPlan ? `<button class="btn" data-act="ask" ${busy ? 'disabled' : ''}>${busy ? 'Reviewing…' : a ? 'Review again' : 'Review the itinerary'}</button>` : ''}
      ${a && !busy ? '<button class="btn danger" data-act="clear" aria-label="Clear the review">Clear all</button>' : ''}
    </div></div>
    <p>Claude reads the whole plan, with the map coordinates and walking times, and searches the web for the real dates: which stops belong on the same day, what is closed or needs booking, where the pace is off, and which well-loved places nearby are missing. Each suggestion can be applied, ticked off or dismissed.${can ? ' A review costs up to a couple of dollars in API credit.' : ''}</p>
    ${!can ? '<p class="small muted">Add a Claude API key under <a href="#trip">Settings</a> to use this page.</p>' : !hasPlan ? '<p class="small muted">Nothing to review yet. <a href="#import">Import</a> or <a href="#itinerary">write</a> an itinerary first.</p>' : ''}
    ${can && hasPlan ? `<div class="field"><label for="focus">Anything in particular? (optional)</label><input id="focus" data-focus value="${esc(a ? a.focus : '')}" placeholder="e.g. we care most about food; travelling with a toddler; want a slow last day"></div>` : ''}
    <p class="small" data-status>${esc(status)}</p>
    ${a ? `
      <p class="small muted">Reviewed ${esc(fmtDate(localISO(new Date(a.at))))}${a.usage ? `, ${a.usage.searches} web search${a.usage.searches === 1 ? '' : 'es'}, ${ai.costNote(a.usage)}` : ''}.</p>
      ${a.overview ? `<p class="overview">${esc(a.overview)}</p>` : ''}
      <div class="section-head"><h3>The itinerary</h3>${hidden.length ? `<button class="small quiet-link" data-act="toggle-hidden">${showDismissed ? 'Hide' : 'Show'} ${hidden.length} handled</button>` : ''}</div>
      ${open.length || (showDismissed && hidden.length) ? `<ul class="rows" data-suggestions>${open.map(suggestionHTML).join('')}${showDismissed ? hidden.map(suggestionHTML).join('') : ''}</ul>` : empty('Nothing open.')}
      <div class="section-head"><h3>Worth adding</h3></div>
      ${a.places.length ? [...groupBy(a.places, (p) => p.city || 'Elsewhere')].map(([city, list]) => `<h4 class="city-head">${esc(city)}</h4><ul class="rows" data-places>${list.map(placeHTML).join('')}</ul>`).join('') : empty('No new places suggested.')}
    ` : ''}`;

  const setStatus = (t) => { status = t; root.querySelector('[data-status]').textContent = t; };
  const askBtn = root.querySelector('[data-act=ask]');
  if (askBtn) askBtn.onclick = async () => {
    busy = true; askBtn.disabled = true; askBtn.textContent = 'Reviewing…';
    const focus = (root.querySelector('[data-focus]') || {}).value || '';
    const t0 = Date.now();
    try {
      await review(focus.trim(), (p) => setStatus(`${p} (${Math.round((Date.now() - t0) / 1000)} s)`));
      status = '';
      showDismissed = false;
    } catch (err) { status = err.message; }
    busy = false;
    render(root);
  };
  const clr = root.querySelector('[data-act=clear]');
  if (clr) clr.onclick = () => {
    if (!trip.advice || !confirm('Remove the stored review and all its suggestions? Changes already applied and places already added stay.')) return;
    trip.advice = null; status = ''; showDismissed = false;
    save();
  };
  const tog = root.querySelector('[data-act=toggle-hidden]');
  if (tog) tog.onclick = () => { showDismissed = !showDismissed; render(root); };
  const sl = root.querySelector('[data-suggestions]');
  if (sl) sl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const s = trip.advice.suggestions.find((x) => x.id === b.closest('[data-id]').dataset.id);
    if (!s) return;
    if (b.dataset.act === 'apply') {
      try { const note = applyAction(s); s.state = 'done'; save(true); setStatus(note); }
      catch (err) { setStatus(err.message); return; }
    } else if (b.dataset.act === 'done') s.state = 'done';
    else if (b.dataset.act === 'dismiss') s.state = 'dismissed';
    else if (b.dataset.act === 'undo') s.state = '';
    save(true);
    render(root);
  });
  root.querySelectorAll('[data-places]').forEach((pl) => pl.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act=add]');
    if (!b) return;
    const p = trip.advice.places.find((x) => x.id === b.closest('[data-id]').dataset.id);
    if (!p) return;
    b.disabled = true; b.textContent = 'Adding…';
    const o = await addPlace(p);
    setStatus(`Added ${o.name}${o.lat ? ' and put it on the map' : ' (not found on the map yet; open it and press Locate)'}.`);
    render(root);
  }));
}
