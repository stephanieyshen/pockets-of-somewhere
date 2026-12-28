import { esc, mapsLink, linkify, host, hasCoords } from './util.js';
import { dayColor } from './routes.js';

// Line icons from lucide (ISC licence): one size, one stroke, the colour of the text around them.
const ICONS = {
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
};
export function icon(name, label = '') {
  return `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${ICONS[name]}</svg>`;
}

export function placeLinks(o, extra = []) {
  const links = [`<a href="${mapsLink(o)}" target="_blank" rel="noopener">Maps</a>`];
  if (o.link) links.push(`<a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(host(o.link))}</a>`);
  for (const [label, url] of extra) if (url) links.push(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`);
  return links.join('');
}
export function notesHTML(text) {
  return text ? `<div class="notes small muted">${linkify(text)}</div>` : '';
}
// Empty state: three stops of a route in the day colours, then one sentence.
export function empty(text) {
  return `<div class="empty"><svg viewBox="0 0 120 40" width="120" height="40" aria-hidden="true"><path d="M12 28 Q36 2 60 20 T108 12" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="1 6" stroke-linecap="round"/><circle cx="12" cy="28" r="5" fill="${dayColor(0)}"/><circle cx="60" cy="20" r="5" fill="${dayColor(1)}"/><circle cx="108" cy="12" r="5" fill="${dayColor(2)}"/></svg><p>${text}</p></div>`;
}
export function unlocatedNote(count) {
  return count ? `<span class="muted small">${count} not on the map yet · <a href="#map">Locate</a></span>` : '';
}
export function cityOptions(cities, current, allLabel = 'All cities') {
  return `<option value="">${allLabel}</option>` + cities.map((c) => `<option value="${esc(c)}" ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('');
}
export function missingCoords(list) { return list.filter((o) => !hasCoords(o)).length; }
// A "more" button that opens a small list of secondary actions. Entries are HTML strings; falsy ones are skipped.
export function menu(entries, label = 'More actions') {
  const list = entries.filter(Boolean);
  return list.length ? `<details class="menu"><summary aria-label="${label}" title="${label}">${icon('more')}</summary><div class="menu-list">${list.join('')}</div></details>` : '';
}
