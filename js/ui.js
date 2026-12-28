import { esc, mapsLink, linkify, host, hasCoords } from './util.js';

export function placeLinks(o, extra = []) {
  const links = [`<a href="${mapsLink(o)}" target="_blank" rel="noopener">Maps</a>`];
  if (o.link) links.push(`<a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(host(o.link))}</a>`);
  for (const [label, url] of extra) if (url) links.push(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`);
  return links.join('');
}
export function notesHTML(text) {
  return text ? `<div class="notes small muted">${linkify(text)}</div>` : '';
}
export function empty(text) { return `<p class="empty">${text}</p>`; }
export function unlocatedNote(count) {
  return count ? `<span class="muted small">${count} not on the map yet. <a href="#map">Locate</a></span>` : '';
}
export function cityOptions(cities, current, allLabel = 'All cities') {
  return `<option value="">${allLabel}</option>` + cities.map((c) => `<option value="${esc(c)}" ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('');
}
export function missingCoords(list) { return list.filter((o) => !hasCoords(o)).length; }
// A "more" button that opens a small list of secondary actions. Entries are HTML strings; falsy ones are skipped.
export function menu(entries, label = 'More actions') {
  const list = entries.filter(Boolean);
  return list.length ? `<details class="menu"><summary aria-label="${label}" title="${label}">⋯</summary><div class="menu-list">${list.join('')}</div></details>` : '';
}
