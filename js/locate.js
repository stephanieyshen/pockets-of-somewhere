import { trip, save, cities } from './store.js';
import { hasCoords, haversine } from './util.js';
import { locate, queryFor, regionFor, inRegion } from './geo.js';

// Stops that sit away from the rest of their day: more than 25 km from the middle of the day's stops, when most
// of the day's stops are within 25 km of it. A stop within 25 km of the day's own city is where the day says it
// is and is left alone. Each stray comes with a box around that middle to search again in.
// Pins dragged by hand and stops already checked once (kept) are not questioned.
const FAR = 25e3;
function middle(stops) {
  const mid = (k) => { const v = stops.map((x) => x[k]).sort((a, b) => a - b), n = v.length; return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
  return { lat: mid('lat'), lng: mid('lng') };
}
export function strays() {
  const out = [];
  for (const d of trip.days) {
    const stops = d.items.filter((it) => hasCoords(it) && it.kind !== 'transit');
    if (stops.length < 3) continue;
    const c = middle(stops);
    const home = trip.cityCoords[(d.city || '').trim()];
    const far = stops.filter((x) => haversine(x, c) > FAR && !(home && haversine(x, home) <= FAR));
    if (!far.length || far.length * 2 >= stops.length) continue;
    const dLat = 0.25, dLng = 0.25 / Math.cos((c.lat * Math.PI) / 180);
    for (const it of far) if (!it.pinned && !it.kept) out.push({ o: it, day: d, box: { w: c.lng - dLng, s: c.lat - dLat, e: c.lng + dLng, n: c.lat + dLat } });
  }
  return out;
}
const infoOf = (it, d) => (it.place ? { name: it.place, address: it.address, city: '' } : { name: cleanTitle(it.title), address: it.address, city: it.near || d.city });

// Second and third things to search for when a stop's own name finds nothing: the day's city instead of the
// day-trip town, then a place named in its notes.
function altsOf(it, d, info) {
  const alts = it.near && !it.place ? [{ ...info, city: d.city }] : [];
  const hint = it.place ? '' : placeHint(it.notes);
  if (hint) alts.push({ name: hint, address: '', city: it.near || d.city });
  return alts;
}

// Searches again for places that already have a pin: the stops of the given days, plus food and spots when
// asked. A pin moves only when the search now lands more than 200 m away and nearer to the middle of the
// day's stops (the city, for food, spots and days with fewer than three stops) than it was; otherwise it
// stays, since the same name searched under the day's city can be a different place. Pins dragged or placed
// by hand are skipped. Ends with the check of each stop against the rest of its day.
export async function recheckAll(days, withPlaces, progressEl) {
  const list = [];
  const cityOf = (c) => trip.cityCoords[(c || '').trim()] || null;
  for (const d of days) {
    const stops = d.items.filter((it) => hasCoords(it) && it.kind !== 'transit');
    const ref = stops.length >= 3 ? middle(stops) : cityOf(d.city);
    for (const it of stops) if (!it.pinned) { const info = infoOf(it, d); list.push({ o: it, info, alts: altsOf(it, d, info), near: d.city, day: d, ref }); }
  }
  if (withPlaces) for (const o of [...trip.food, ...trip.spots]) if (hasCoords(o) && !o.pinned) list.push({ o, info: o, alts: [], near: o.city, ref: cityOf(o.city) });
  const moved = [];
  try {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (progressEl) progressEl.textContent = `Checking ${i + 1} of ${list.length}: ${queryFor(t.info)}`;
      const region = regionFor(t.near);
      let r = await locate(t.info, region);
      for (const alt of t.alts) if (!r) r = await locate(alt, region);
      t.o.kept = false;
      if (r && t.ref && haversine(r, t.o) > 200 && haversine(r, t.ref) < haversine(t.o, t.ref)) { t.o.lat = r.lat; t.o.lng = r.lng; moved.push(t.o); if (t.day) for (const it of t.day.items) it.walk = null; }
    }
    for (const st of strays()) if (days.includes(st.day) && await recheck(st) && !moved.includes(st.o)) moved.push(st.o);
  } catch (err) { save(true); if (progressEl) progressEl.textContent = `Stopped: ${err.message}`; return { checked: list.length, moved, stopped: true }; }
  save(true);
  const names = moved.map((o) => o.name || o.title);
  if (progressEl) progressEl.textContent = `Checked ${list.length} pin${list.length === 1 ? '' : 's'}. ${names.length ? `Moved: ${names.slice(0, 8).join('; ')}${names.length > 8 ? '…' : ''}.` : 'None moved.'}`;
  return { checked: list.length, moved };
}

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
  for (const d of trip.days) for (const it of d.items) if (off(it, d.city) && it.kind !== 'transit' && !('place' in it && !it.place) && !/^(drop off|check.?in|check.?out|buy ticket|may need|free time|rest)/i.test(it.title)) { const info = infoOf(it, d); out.push({ o: it, info, q: queryFor(info), near: d.city, day: d, alts: altsOf(it, d, info) }); }
  for (const st of strays()) if (!out.some((t) => t.o === st.o)) { const info = infoOf(st.o, st.day); out.push({ ...st, info, q: queryFor(info), stray: true }); }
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

// Searches a stray stop again inside the box around its day. Found there, it moves; otherwise it stays where it
// is and is marked as checked, since a stop can really be elsewhere (dinner back in the city after a day trip).
async function recheck(st) {
  const it = st.o;
  const info = infoOf(it, st.day);
  let r = await locate(info, st.box);
  if (!r && !it.place) { const hint = placeHint(it.notes); if (hint) r = await locate({ name: hint, address: '', city: info.city }, st.box); }
  if (!r) { it.kept = true; return false; }
  it.lat = r.lat; it.lng = r.lng;
  if (r.mapsUrl) it.link = r.mapsUrl;
  for (const x of st.day.items) x.walk = null;
  return true;
}

export async function locateAll(progressEl, btn) {
  const all = targets();
  const list = all.filter((t) => !t.stray);
  if (btn) btn.disabled = true;
  let found = 0, moved = 0; const missed = [];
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
  // second look: stops now on the map but away from the rest of their day
  try {
    for (const st of strays()) {
      if (progressEl) progressEl.textContent = `Checking ${cleanTitle(st.o.title)} against the rest of its day`;
      if (await recheck(st)) moved++;
    }
  } catch (err) { if (progressEl) progressEl.textContent = `Stopped: ${err.message}`; save(true); return { found, missed, moved, stopped: true }; }
  save(true);
  if (progressEl) progressEl.textContent = list.length || moved ? `Located ${found} of ${list.length}.${moved ? ` Moved ${moved} to where the rest of the day is.` : ''}${missed.length ? ` Not found: ${missed.slice(0, 6).join('; ')}${missed.length > 6 ? '…' : ''}` : ''}` : 'Nothing to locate.';
  if (btn) btn.textContent = 'Done';
  return { found, missed, moved };
}
