import { trip, save, cities } from './store.js';
import { hasCoords } from './util.js';
import { locate, queryFor } from './geo.js';

export function targets() {
  const out = [];
  for (const h of trip.hotels) if (!hasCoords(h)) out.push({ o: h, info: h, q: queryFor(h) });
  for (const f of trip.food) if (!hasCoords(f)) out.push({ o: f, info: f, q: queryFor(f) });
  for (const s of trip.spots) if (!hasCoords(s)) out.push({ o: s, info: s, q: queryFor(s) });
  for (const d of trip.days) for (const it of d.items) if (!hasCoords(it) && it.kind !== 'transit' && !('place' in it && !it.place) && !/^(drop off|check.?in|check.?out|buy ticket|may need|free time|rest)/i.test(it.title)) { const info = it.place ? { name: it.place, address: it.address, city: '' } : { name: cleanTitle(it.title), address: it.address, city: d.city }; out.push({ o: it, info, q: queryFor(info) }); }
  for (const c of cities()) if (!trip.cityCoords[c]) out.push({ o: null, city: c, info: { name: c }, q: c });
  return out.filter((t) => t.q);
}

// "Casa Batlo; 2:30 blue ticket (TICKET IN GARAGE)" -> "Casa Batlo"
export function cleanTitle(t) {
  return String(t || '').split(/[;:(\n]|\s[-–]\s|\s\d{1,2}[:.]\d{2}/)[0].replace(/\b(ticket|tickets|entry|enter|guided tour|tour|reserved|booked|exterior only|outdoor|indoor)\b.*$/i, '').trim();
}

export async function locateAll(progressEl, btn) {
  const list = targets();
  if (btn) btn.disabled = true;
  let found = 0; const missed = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (progressEl) progressEl.textContent = `${i + 1} of ${list.length}: ${t.q}`;
    try {
      const r = await locate(t.info);
      if (r) {
        found++;
        if (t.o) {
          t.o.lat = r.lat; t.o.lng = r.lng;
          if (r.mapsUrl) { if ('maps' in t.o || 'tags' in t.o) { if (!t.o.maps) t.o.maps = r.mapsUrl; } else if (!t.o.link) t.o.link = r.mapsUrl; }
          if (r.rating != null && 'rating' in t.o && t.o.rating == null) t.o.rating = r.rating;
          if (r.address && !t.o.address && 'address' in t.o) t.o.address = r.address;
        } else trip.cityCoords[t.city] = { lat: r.lat, lng: r.lng };
      }
      else missed.push(t.q);
    } catch (err) { if (progressEl) progressEl.textContent = `Stopped: ${err.message}`; save(); return { found, missed, stopped: true }; }
    if (i % 5 === 4) save(true);
  }
  save(true);
  if (progressEl) progressEl.textContent = list.length ? `Located ${found} of ${list.length}.${missed.length ? ` Not found: ${missed.slice(0, 6).join('; ')}${missed.length > 6 ? '…' : ''}` : ''}` : 'Nothing to locate.';
  if (btn) btn.textContent = 'Done';
  return { found, missed };
}
