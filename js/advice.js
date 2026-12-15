// Itinerary review by Claude with web search: regrouping by geography, timing, closures, bookings, and popular places not yet on the plan.
import { trip, save, sortedDays, sortedItems, hotelOn, ensureDay, nextSeq, cities } from './store.js';
import { uid, todayISO, hasCoords, fmtDur, fmtDist } from './util.js';
import { legsOf, dayIndex } from './routes.js';
import { ask } from './ai.js';
import { locate } from './geo.js';
import { GROUPS } from './schema.js';

const ll = (o) => (hasCoords(o) ? ` (${o.lat.toFixed(4)}, ${o.lng.toFixed(4)})` : '');

// The whole plan as compact text, with coordinates and walking legs so distances can be reasoned about.
export function describeTrip() {
  const out = [];
  out.push(`Trip: ${trip.name || 'untitled'}${trip.start ? `, ${trip.start} to ${trip.end}` : ''}. Today is ${todayISO()}.`);
  if (trip.notes) out.push(`Trip notes: ${trip.notes.replace(/\s+/g, ' ').slice(0, 600)}`);
  if (trip.hotels.length) out.push(`Stays:\n${trip.hotels.map((h) => `- ${h.name}${h.city ? `, ${h.city}` : ''}${h.address ? `, ${h.address}` : ''}${h.checkIn ? `, ${h.checkIn} to ${h.checkOut}` : ''}${ll(h)}`).join('\n')}`);
  if (trip.tickets.length) out.push(`Tickets (fixed):\n${trip.tickets.map((t) => `- ${t.date || 'undated'} ${t.mode} ${t.from} to ${t.to}${t.depart ? ` ${t.depart}` : ''}${t.arrive ? `–${t.arrive}` : ''}${t.number ? ` ${t.number}` : ''}`).join('\n')}`);
  const days = sortedDays();
  for (const d of days) {
    const i = dayIndex(d);
    const items = sortedItems(d);
    const legs = legsOf(d);
    const hotel = hotelOn(d.date);
    const lines = [`Day ${i + 1}, ${d.date || 'undated'}${d.city ? `, ${d.city}` : ''}${d.title ? ` — ${d.title}` : ''}${hotel ? ` (night at ${hotel.name})` : ''}${d.notes ? `. Notes: ${d.notes.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`];
    items.forEach((it, k) => {
      lines.push(`  ${k + 1}. ${it.time ? `${it.time} ` : ''}${it.title}${it.kind && it.kind !== 'sight' ? ` [${it.kind}]` : ''}${it.hours ? ` ${it.hours}h` : ''}${ll(it)}${it.done ? ' (done)' : ''}${it.notes ? ` — ${it.notes.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`);
      const leg = legs.find((l) => l.from === it);
      if (leg) lines.push(`     → ${fmtDur(leg.s)} walk, ${fmtDist(leg.m)}${leg.routed ? '' : ' (straight-line estimate)'}`);
    });
    if (!items.length) lines.push('  (nothing planned)');
    out.push(lines.join('\n'));
  }
  if (trip.food.length) out.push(`Food list already planned:\n${trip.food.map((f) => `- ${f.name}${f.city ? `, ${f.city}` : ''}${f.cuisine ? ` (${f.cuisine})` : ''}${f.must ? ' MUST' : ''}${f.tried ? ' tried' : ''}${ll(f)}`).join('\n')}`);
  if (trip.spots.length) out.push(`Spots list already planned:\n${trip.spots.map((s) => `- ${s.name}${s.city ? `, ${s.city}` : ''}${s.tags ? ` (${s.tags})` : ''}${s.visited ? ' visited' : ''}${ll(s)}`).join('\n')}`);
  const open = trip.checklist.filter((c) => !c.done);
  if (open.length) out.push(`Open checklist: ${open.map((c) => c.text).join('; ')}`);
  return out.join('\n\n');
}

const str = { type: 'string' };
const obj = (props) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
export const KINDS = ['group', 'order', 'timing', 'booking', 'closure', 'pace', 'transport', 'warning', 'other'];
export const SCHEMA = obj({
  overview: str,
  suggestions: { type: 'array', items: obj({
    kind: { type: 'string', enum: KINDS }, day: str, title: str, detail: str, source: str,
    action: obj({ type: { type: 'string', enum: ['none', 'move', 'reorder', 'add_check'] }, item: str, to_day: str, order: { type: 'array', items: str }, text: str, due: str }),
  }) },
  places: { type: 'array', items: obj({ city: str, type: { type: 'string', enum: ['food', 'spot'] }, name: str, what: str, why: str, near_day: str, source: str, search: str }) },
});

export const SYSTEM = `You are a seasoned trip planner reviewing a traveller's itinerary. You have the whole plan with coordinates and walking times between consecutive stops. Use web search to check facts for the actual dates and to find what is popular right now. Answer with JSON only, matching the schema. Be concrete and brief: each suggestion is something the traveller can act on in one go, with the reason in a sentence or two. Do not pad; five sharp suggestions beat fifteen vague ones. Never suggest moving or reordering anything that is fixed: tickets, timed entries, trains and flights, check-in and check-out.

Look for, in this order of importance:
1. Geography. Stops on one day that are far apart while another day in the same city passes right by them; long walks that should be transit; a better order within a day (the walking legs are given, coordinates let you judge the rest). Use action 'move' (item title and to_day) or 'reorder' (the day's stop titles in the new order, every stop included).
2. Timing and closures on the real dates: weekly closing days, public holidays in that country and city, siesta hours, last entry times, seasonal hours, sunset time for viewpoints, how long things really take. Search for the specific place and date when it matters. Kind 'closure' or 'timing'.
3. Bookings: things on the plan that sell out or need a timed ticket or reservation (and when they open), restaurants that need booking. Kind 'booking' with action 'add_check' (text and due date) when a checklist item would help.
4. Pace: days that are overloaded or nearly empty, arrival-day jet lag, a sensible last day before a flight.
5. Transport and warnings: strikes, closures, big events, scams or pickpocket hot spots at planned stops, what transit pass to buy.

Then 'places': for each city, three to six popular food places and sights that are not already on the plan and fit its neighbourhoods and days, favouring current favourites in the food press, Google reviews, Reddit threads and Instagram or TikTok, each with what to order or see, why it is worth it, the nearest day, the source URL you relied on, and 'search' as the exact name plus city for a map lookup. Skip tourist traps and chains. 'overview' is three or four sentences on how the plan looks overall.`;

export async function review(focus, onProgress) {
  const user = `${focus ? `What matters to the traveller: ${focus}\n\n` : ''}${describeTrip()}`;
  const r = await ask({
    system: SYSTEM, messages: [{ role: 'user', content: user }], schema: SCHEMA, maxTokens: 24000, effort: 'high', onProgress,
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 15 }],
  });
  const j = r.json || {};
  const s = (v) => (typeof v === 'string' ? v.trim() : '');
  const d = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(s(v)) ? s(v) : '');
  const url = (v) => (/^https?:\/\//.test(s(v)) ? s(v) : '');
  const advice = {
    at: new Date().toISOString(), focus: focus || '', overview: s(j.overview), usage: r.usage,
    suggestions: (j.suggestions || []).filter((x) => s(x.title)).map((x) => ({
      id: uid(), kind: KINDS.includes(x.kind) ? x.kind : 'other', day: d(x.day), title: s(x.title), detail: s(x.detail), source: url(x.source), state: '',
      action: x.action && x.action.type && x.action.type !== 'none' ? { type: x.action.type, item: s(x.action.item), to_day: d(x.action.to_day), order: Array.isArray(x.action.order) ? x.action.order.map(s).filter(Boolean) : [], text: s(x.action.text), due: d(x.action.due) } : null,
    })),
    places: (j.places || []).filter((x) => s(x.name)).map((x) => ({ id: uid(), city: s(x.city), type: x.type === 'food' ? 'food' : 'spot', name: s(x.name), what: s(x.what), why: s(x.why), nearDay: d(x.near_day), source: url(x.source), search: s(x.search) || `${s(x.name)}, ${s(x.city)}`, added: false })),
  };
  trip.advice = advice;
  save(true);
  return advice;
}

function norm(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim(); }
function findItem(title, day) {
  const want = norm(title);
  const pool = day ? [day] : trip.days;
  let best = null, score = 0;
  for (const d of pool) for (const it of d.items) {
    const have = norm(it.title);
    const sc = have === want ? 3 : have.includes(want) || want.includes(have) ? 2 : 0;
    if (sc > score) { score = sc; best = { day: d, item: it }; }
  }
  return best;
}

// Applies a suggestion's action to the trip. Returns a short note of what happened, or throws.
export function applyAction(sug) {
  const a = sug.action;
  if (!a) throw new Error('Nothing to apply.');
  if (a.type === 'move') {
    const hit = findItem(a.item, sug.day ? trip.days.find((d) => d.date === sug.day) : null) || findItem(a.item);
    if (!hit) throw new Error(`Could not find “${a.item}” on the itinerary.`);
    if (!a.to_day) throw new Error('No day to move it to.');
    const to = ensureDay(a.to_day, hit.day.city);
    hit.day.items = hit.day.items.filter((x) => x !== hit.item);
    hit.item.seq = nextSeq(to); hit.item.walk = null;
    to.items.push(hit.item);
    for (const it of to.items) if (it.walk && it.walk.from === hit.item.id) it.walk = null;
    save();
    return `Moved “${hit.item.title}” to ${a.to_day}.`;
  }
  if (a.type === 'reorder') {
    const day = trip.days.find((d) => d.date === sug.day);
    if (!day) throw new Error('That day is not on the itinerary.');
    const items = sortedItems(day);
    const placed = [];
    for (const t of a.order) { const hit = findItem(t, day); if (hit && !placed.includes(hit.item)) placed.push(hit.item); }
    if (placed.length < 2) throw new Error('Could not match the stops to reorder.');
    const rest = items.filter((it) => !placed.includes(it));
    [...placed, ...rest].forEach((it, i) => { it.seq = i; it.walk = null; });
    save();
    return `Reordered ${placed.length} stops on ${sug.day}.`;
  }
  if (a.type === 'add_check') {
    const text = a.text || sug.title;
    if (!trip.checklist.some((c) => norm(c.text) === norm(text))) trip.checklist.push({ id: uid(), text, group: GROUPS[0], due: a.due || '', notes: sug.detail, done: false });
    save();
    return 'Added to the checklist.';
  }
  throw new Error('Unknown action.');
}

// Adds a suggested place to Food or Spots and tries to locate it.
export async function addPlace(p) {
  const notes = [p.what, p.why].filter(Boolean).join(' ');
  const coll = p.type === 'food' ? 'food' : 'spots';
  const exists = trip[coll].find((x) => norm(x.name) === norm(p.name));
  if (exists) { p.added = true; save(true); return exists; }
  const o = p.type === 'food'
    ? { id: uid(), name: p.name, city: p.city, cuisine: p.what, address: '', link: p.source, must: false, tried: false, notes: p.why }
    : { id: uid(), name: p.name, city: p.city, tags: p.what, address: '', maps: '', insta: /instagram\.com/.test(p.source) ? p.source : '', tiktok: /tiktok\.com/.test(p.source) ? p.source : '', rating: null, visited: false, notes };
  if (p.type === 'spot' && !o.insta && !o.tiktok && p.source) o.notes = `${notes} ${p.source}`.trim();
  trip[coll].push(o);
  p.added = true;
  save();
  try {
    const r = await locate({ name: p.search || p.name, city: p.city });
    if (r) { o.lat = r.lat; o.lng = r.lng; if (r.mapsUrl) { if (coll === 'spots') o.maps = o.maps || r.mapsUrl; else if (!o.link) o.link = r.mapsUrl; } if (r.rating != null && 'rating' in o) o.rating = r.rating; if (r.address && !o.address) o.address = r.address; save(); }
  } catch {}
  return o;
}

export function cityList() { return cities(); }
