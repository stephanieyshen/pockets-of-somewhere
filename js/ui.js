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
  return count ? `<span class="muted small">${count} place${count === 1 ? '' : 's'} without coordinates. <a href="#trip">Locate them</a>.</span>` : '';
}
export function cityOptions(cities, current, allLabel = 'All cities') {
  return `<option value="">${allLabel}</option>` + cities.map((c) => `<option value="${esc(c)}" ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('');
}
export function missingCoords(list) { return list.filter((o) => !hasCoords(o)).length; }
