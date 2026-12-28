import { trip, save, add, update, remove } from '../store.js';
import { esc, uid } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { putBlob, getBlob, delBlob } from '../idb.js';
import { empty, menu } from '../ui.js';

const urls = new Map();

async function srcFor(m) {
  if (m.src) return m.src;
  if (!m.blob) return '';
  if (urls.has(m.blob)) return urls.get(m.blob);
  const b = await getBlob(m.blob);
  if (!b) return '';
  const u = URL.createObjectURL(b);
  urls.set(m.blob, u);
  return u;
}

export function render(root) {
  const list = trip.mood;
  root.innerHTML = `<div class="section-head"><h2>Moodboard</h2><div class="toolbar small">
      <label class="btn">Upload photos<input type="file" accept="image/*" multiple hidden data-act="upload"></label>
      ${menu(['<button data-act="add-url">Add an image by link</button>', '<button data-act="add-note">Pin a note</button>', list.length ? '<button class="danger" data-act="clear">Clear the moodboard</button>' : ''])}
    </div></div>
    ${list.length ? `<div class="mood">${list.map((m) => m.text
      ? `<figure data-id="${m.id}" data-act="edit" title="Edit"><div class="note">${esc(m.text)}</div></figure>`
      : `<figure data-id="${m.id}" data-act="edit" title="Edit"><img alt="${esc(m.caption || '')}" loading="lazy">${m.caption ? `<figcaption><span>${esc(m.caption)}</span></figcaption>` : ''}</figure>`).join('')}</div>`
      : empty('Upload photos, or use the menu beside the button to add an image by link or pin a note. Uploaded photos stay on this device only')}`;

  root.querySelectorAll('figure img').forEach(async (img) => {
    const m = trip.mood.find((x) => x.id === img.closest('figure').dataset.id);
    const s = await srcFor(m);
    if (s) img.src = s; else img.closest('figure').classList.add('broken');
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.dataset.act === 'upload') return;
    const fig = btn.closest('[data-id]');
    const m = fig ? trip.mood.find((x) => x.id === fig.dataset.id) : null;
    const act = btn.dataset.act;
    if (act === 'add-url') openEditor({ title: 'Add an image', fields: FIELDS.mood, onSave: (v) => { if (v.src) add('mood', v); } });
    if (act === 'add-note') openEditor({ title: 'Pin a note', fields: FIELDS.note, onSave: (v) => add('mood', v) });
    if (act === 'clear') {
      const n = trip.mood.length;
      if (!n || !confirm(`Remove all ${n} moodboard item${n === 1 ? '' : 's'}? Uploaded photos are deleted from this device. Nothing else is affected.`)) return;
      const items = trip.mood;
      trip.mood = [];
      save();
      for (const x of items) if (x.blob) { delBlob(x.blob); if (urls.has(x.blob)) { URL.revokeObjectURL(urls.get(x.blob)); urls.delete(x.blob); } }
    }
    if (act === 'edit' && m) {
      const fields = m.text ? FIELDS.note : (m.blob ? [FIELDS.mood[1]] : FIELDS.mood);
      openEditor({ title: 'Edit', fields, values: m, onSave: (v) => update('mood', m.id, v), onDelete: async () => { if (m.blob) { await delBlob(m.blob); urls.delete(m.blob); } remove('mood', m.id); } });
    }
  });
  root.querySelector('[data-act=upload]').onchange = async (e) => {
    for (const f of e.target.files) {
      const key = uid();
      await putBlob(key, f);
      trip.mood.push({ id: uid(), blob: key, caption: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') });
    }
    save();
  };
}
