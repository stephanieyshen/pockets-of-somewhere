import { trip, save, cities } from './store.js';
import { hasCoords } from './util.js';
import { locate, queryFor, regionFor, inRegion } from './geo.js';

// Places still to locate: those without coordinates, and those whose pin sits outside the part of the world
// the trip happens in (a wrong geocoder hit), unless the pin was dragged there by hand. Cities come first,
// since they define that region.
export function targets() {
  const out = [];
  for (const c of cities()) if (!trip.cityCoords[c]) out.push({ o: null, city: c, info: { name: c }, q: c });
  const regions = {};
  const off = (o, city) => !hasCoords(o) || (!o.pinned && !inRegion(regions[city] ??= regionFor(city), o));
  for (const h of trip.hotels) if (!hasCoords(h)) out.push({ o: h, info: h, q: queryFor(h) });
  for (const f of trip.food) if (off(f, f.city)) out.push({ o: f, info: f, q: queryFor(f), near: f.city });
  for (const s of trip.spots) if (off(s, s.city)) out.push({ o: s, info: s, q: queryFor(s), near: s.city });
  for (const d of trip.days) for (const it of d.items) if (off(it, d.city) && it.kind !== 'transit' && !('place' in it && !it.place) && !/^(drop off|check.?in|check.?out|buy ticket|may need|free time|rest)/i.test(it.title)) { const info = it.place ? { name: it.place, address: it.address, city: '' } : { name: cleanTitle(it.title), address: it.address, city: it.near || d.city }; const alts = it.near && !it.place ? [{ ...info, city: d.city }] : []; const hint = it.place ? '' : placeHint(it.notes); if (hint) alts.push({ name: hint, address: '', city: it.near || d.city }); out.push({ o: it, info, q: queryFor(info), near: d.city, day: d, alts }); }
  return out.filter((t) => t.q);
}

// A place named at the start of a stop's notes, tried when the title finds nothing:
// "Medieval Streets" with the note "Plaza de Zocodover, Jewish Quarter" -> "Plaza de Zocodover".
export function placeHint(notes) {
  const h = String(notes || '').split(/[\n;,]/)[0].trim();
  return h.length >= 4 && h.length <= 40 && /^[A-ZÀ-Ý]/.test(h) && /[a-zà-ÿ]/.test(h) && !/\d/.test(h) && /\s/.test(h)
    && !/\b(tickets?|book(ing|ed)?|closed?|open|only|free|outdoor|indoor|enter|entry|buy|need|yes|no|not|the|with|for|and|see|go)\b/i.test(h) ? h : '';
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
      const region = t.o && 'near' in t ? regionFor(t.near) : null;
      let r = await locate(t.info, region);
      for (const alt of t.alts || []) if (!r) r = await locate(alt, region);
      if (t.o && hasCoords(t.o) && (!r || r.lat !== t.o.lat || r.lng !== t.o.lng)) { t.o.lat = null; t.o.lng = null; if (t.day) for (const it of t.day.items) it.walk = null; }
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
