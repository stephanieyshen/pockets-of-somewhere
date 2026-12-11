import { esc, hasCoords } from './util.js';
import { locate, queryFor } from './geo.js';

const dlg = document.getElementById('editor');

function fieldHTML(f, v) {
  const id = `f-${f.key}`;
  const cls = `field${f.half ? ' half' : ''}${f.type === 'checkbox' ? ' check-field' : ''}`;
  if (f.type === 'checkbox') {
    return `<div class="${cls}"><input type="checkbox" class="check" id="${id}" name="${f.key}" ${v ? 'checked' : ''}><label for="${id}">${esc(f.label)}</label></div>`;
  }
  if (f.type === 'textarea') {
    return `<div class="${cls}"><label for="${id}">${esc(f.label)}</label><textarea id="${id}" name="${f.key}" placeholder="${esc(f.placeholder || '')}">${esc(v ?? '')}</textarea></div>`;
  }
  if (f.type === 'select') {
    const opts = f.options.map((o) => {
      const [val, lab] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(lab)}</option>`;
    }).join('');
    return `<div class="${cls}"><label for="${id}">${esc(f.label)}</label><select id="${id}" name="${f.key}">${opts}</select></div>`;
  }
  const type = f.type || 'text';
  return `<div class="${cls}"><label for="${id}">${esc(f.label)}</label><input type="${type}" id="${id}" name="${f.key}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || '')}" ${f.req ? 'required' : ''} ${f.step ? `step="${f.step}"` : ''} ${type === 'url' ? 'inputmode="url" autocapitalize="off"' : ''}></div>`;
}

function collect(form, fields, locate) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.key];
    if (!el) continue;
    if (f.type === 'checkbox') out[f.key] = el.checked;
    else if (f.type === 'number') out[f.key] = el.value === '' ? null : Number(el.value);
    else out[f.key] = el.value.trim();
  }
  if (locate) {
    const m = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/.exec(form.elements.coords.value || '');
    if (m) { out.lat = +m[1]; out.lng = +m[2]; } else { out.lat = null; out.lng = null; }
  }
  return out;
}

export function openEditor({ title, fields, values = {}, onSave, onDelete, locate = false, saveLabel = 'Save' }) {
  dlg.innerHTML = `<form class="editor" novalidate>
    <h2>${esc(title)}</h2>
    <div class="fields">${fields.map((f) => fieldHTML(f, values[f.key])).join('')}
    ${locate ? `<div class="field coords"><label for="f-coords">Coordinates</label>
      <div class="coords-row"><input id="f-coords" name="coords" value="${hasCoords(values) ? `${values.lat}, ${values.lng}` : ''}" placeholder="latitude, longitude" inputmode="decimal">
      <button type="button" class="btn quiet" data-act="locate">Locate</button></div><span class="hint" data-hint></span></div>` : ''}
    </div>
    <div class="editor-actions">
      ${onDelete ? '<button type="button" class="btn danger" data-act="delete">Delete</button>' : ''}
      <span class="spacer"></span>
      <button type="button" class="btn quiet" data-act="cancel">Cancel</button>
      <button type="submit" class="btn">${esc(saveLabel)}</button>
    </div></form>`;
  const form = dlg.querySelector('form');
  let hit = null;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    for (const f of fields) if (f.req && !form.elements[f.key].value.trim()) { form.elements[f.key].focus(); return; }
    const out = collect(form, fields, locate);
    if (hit && out.lat === +hit.lat.toFixed(5) && out.lng === +hit.lng.toFixed(5)) {
      if (hit.mapsUrl) { if ('maps' in out && !out.maps) out.maps = hit.mapsUrl; else if ('link' in out && !out.link) out.link = hit.mapsUrl; }
      if (hit.rating != null && 'rating' in out && (out.rating == null || out.rating === '')) out.rating = hit.rating;
      if (hit.address && 'address' in out && !out.address) out.address = hit.address;
    }
    dlg.close();
    onSave(out);
  });
  dlg.querySelector('[data-act=cancel]').onclick = () => dlg.close();
  const del = dlg.querySelector('[data-act=delete]');
  if (del) del.onclick = () => { if (confirm('Delete this?')) { dlg.close(); onDelete(); } };
  const loc = dlg.querySelector('[data-act=locate]');
  if (loc) loc.onclick = async () => {
    const vals = collect(form, fields, false);
    const q = queryFor({ ...values, ...vals });
    const hint = dlg.querySelector('[data-hint]');
    if (!q) { hint.textContent = 'Give it a name or address first.'; return; }
    hint.textContent = `Looking up “${q}”…`;
    try {
      const r = await locate({ ...values, ...vals });
      if (r) { hit = r; form.elements.coords.value = `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}`; hint.textContent = `${r.label}${r.mapsUrl ? ' (Google Maps link will be saved too)' : ''}`; }
      else hint.textContent = 'Nothing found. Try adding a street address or the city.';
    } catch { hint.textContent = 'Lookup failed. Are you offline?'; }
  };
  dlg.showModal();
  const first = form.querySelector('input:not([type=checkbox]), textarea, select');
  if (first) first.focus();
}
