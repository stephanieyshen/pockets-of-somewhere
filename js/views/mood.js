import { trip, save, add, update, remove } from '../store.js';
import { esc, uid } from '../util.js';
import { openEditor } from '../editor.js';
import { FIELDS } from '../schema.js';
import { putBlob, getBlob, delBlob } from '../idb.js';
import { empty } from '../ui.js';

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
      <button class="btn" data-act="add-url">Add image link</button>
      <label class="btn quiet">Upload photos<input type="file" accept="image/*" multiple hidden data-act="upload"></label>
      <button class="btn quiet" data-act="add-note">Add a note</button>
      ${list.length ? '<button class="btn danger" data-act="clear" aria-label="Clear the whole moodboard">Clear all</button>' : ''}
    </div></div>
    ${list.length ? `<div class="mood">${list.map((m) => m.text
      ? `<figure data-id="${m.id}"><div class="note">${esc(m.text)}</div><figcaption><span></span><button data-act="edit">edit</button></figcaption></figure>`
      : `<figure data-id="${m.id}"><img alt="${esc(m.caption || '')}" loading="lazy"><figcaption><span>${esc(m.caption || '')}</span><button data-act="edit">edit</button></figcaption></figure>`).join('')}</div>`
      : empty('Paste image links, upload photos, or pin a line of text. Uploaded photos stay on this device only; links travel with the share link.')}
    <p class="small muted">Tip: on Instagram or Pinterest, long-press an image and copy its address, then add it here.</p>`;

  root.querySelectorAll('figure img').forEach(async (img) => {
    const m = trip.mood.find((x) => x.id === img.closest('figure').dataset.id);
    const s = await srcFor(m);
    if (s) img.src = s; else img.closest('figure').classList.add('broken');
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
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
