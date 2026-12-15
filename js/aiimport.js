// Reads a whole workbook with Claude and turns the answer into trip data.
import { trip, save, blankTrip } from './store.js';
import { uid, todayISO } from './util.js';
import { toISODate, toTime, mergeInto } from './importer.js';
import { GROUPS, KINDS, MODES } from './schema.js';
import { ask } from './ai.js';

const MAX_CHARS = 350000;

function cellText(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) { const d = toISODate(v), t = toTime(v); return d ? `${d}${t ? ` ${t}` : ''}` : t; }
  if (typeof v === 'number') { const t = v > 0 && v < 1 ? toTime(v) : ''; return t || (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))); }
  return String(v).replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim();
}

// Sheets as plain text tables: one line per row, cells separated by " | ", links in angle brackets.
export function serialize(rawGrids, rawLinks = {}) {
  const parts = [];
  let total = 0, skipped = 0;
  for (const [name, grid] of Object.entries(rawGrids)) {
    const links = rawLinks[name] || [];
    const used = new Set();
    grid.forEach((row) => row.forEach((v, c) => { if (v != null && v !== '') used.add(c); }));
    const cols = [...used].sort((a, b) => a - b);
    const lines = [];
    grid.forEach((row, r) => {
      const cells = cols.map((c) => { const t = cellText(row[c]); const l = links[r] && links[r][c]; return l && t ? `${t} <${l}>` : (l || t); });
      if (cells.some(Boolean)) lines.push(`r${r + 1}: ${cells.join(' | ').replace(/(\s\|\s*)+$/, '')}`);
    });
    if (!lines.length) continue;
    const block = `## Sheet "${name}" (${lines.length} rows, ${cols.length} columns)\n${lines.join('\n')}`;
    if (total + block.length > MAX_CHARS) { skipped++; continue; }
    total += block.length;
    parts.push(block);
  }
  return { text: parts.join('\n\n'), chars: total, skipped };
}

const str = { type: 'string' };
const numOrNull = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const obj = (props) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
const list = (props) => ({ type: 'array', items: obj(props) });

export const SCHEMA = obj({
  trip: obj({ name: str, start: str, end: str, notes: str }),
  days: list({
    date: str, city: str, title: str, notes: str,
    items: list({ time: str, title: str, kind: { type: 'string', enum: KINDS }, place: str, hours: numOrNull, address: str, link: str, notes: str }),
  }),
  hotels: list({ name: str, city: str, address: str, checkIn: str, checkOut: str, confirmation: str, price: str, link: str, notes: str }),
  tickets: list({ mode: { type: 'string', enum: MODES }, date: str, from: str, to: str, depart: str, arrive: str, carrier: str, number: str, seat: str, confirmation: str, price: str, link: str, notes: str }),
  food: list({ name: str, city: str, cuisine: str, address: str, link: str, must: { type: 'boolean' }, notes: str }),
  spots: list({ name: str, city: str, tags: str, address: str, maps: str, insta: str, tiktok: str, notes: str }),
  checklist: list({ text: str, group: { type: 'string', enum: GROUPS }, due: str, notes: str }),
});

export const SYSTEM = `You turn a traveller's planning spreadsheet, however messy, into a clean structured trip for their travel planner. Read every sheet and every cell. Answer with JSON only, matching the schema.

What to keep: every plan, booking, place, time, price, link and useful tip the traveller wrote. Do not invent bookings, prices, times, confirmation codes or places that are not in the sheets. You may correct spelling to a place's official name (casa batlo → Casa Batlló, retiro → Parque del Retiro), expand obvious shorthand, and rewrite notes as tidy sentences with capital letters and punctuation. Keep the traveller's voice in notes, just cleaned up. Use an empty string for anything unknown.

Dates are YYYY-MM-DD; take the year from the sheets or the file name, else the nearest future date. Times are 24-hour HH:MM. In a day plan, a bare hour from 1 to 6 with no am/pm is afternoon. Use the same spelling of each city everywhere (city, not region or country).

Itinerary: one entry per date, in order; 'city' is where the traveller is that day; 'title' a short theme if the sheet gives one. Each activity becomes a stop, in the order written, including the sheet's times. Split a cell holding several activities into several stops. A stop's 'title' is short (the place or the activity, with its own capitalisation); hints like ticket colour, where the ticket is, what to see inside go to 'notes'. 'place' is the exact name a map search would find, with the city ("Mercado de San Miguel, Madrid"), or "" when the stop is not a place (rest, pack, check out, free time, buy tickets). 'hours' is how long the sheet says it takes, else null. 'kind': food for meals, markets, cafés, bars; transit for trains, flights, buses, drives and transfers; hotel for check-in, check-out and dropping bags; sight for everything to see or do; other otherwise.

Tickets: every train, flight, bus or ferry between places, with from, to, times, number, carrier, seat, confirmation and price when given; a day trip is two tickets. Also keep a transit stop for it on that day. Flights to and from home count. 'mode' from context (airport codes and flight numbers mean flight).

Stays: hotels and apartments with the nights they cover. Consecutive nights at one address are one stay; checkOut is the morning after the last night. Keep booking links, prices, confirmation codes and the address exactly.

Food: restaurants, cafés, bars, bakeries, markets anywhere in the workbook, each once, with 'cuisine' holding the type or what to order, must=true when the traveller marks it as a must, priority or favourite, and 'link' the Instagram, TikTok or Maps link if there is one. Spots: sights the traveller lists as options or wishes but has not put on a specific day (do not duplicate the day's stops). 'tags' is a few comma-separated words.

Checklist: things to book, buy, print, reserve, pack or remember, with group Bookings (book or buy a ticket or table), Before leaving (do before the trip), Packing (bring something), During the trip (on the road), and 'due' the day before it is needed when that is clear, else "".

Trip notes: addresses, wifi, phone numbers, emergency and insurance details, exchange tips, general advice not tied to one day, as short lines.`;

export async function readWithClaude({ rawGrids, rawLinks, fileName, onProgress }) {
  const ser = serialize(rawGrids, rawLinks);
  if (!ser.text) throw new Error('Nothing to read in that file.');
  const user = `File name: ${fileName || 'pasted rows'}\nToday: ${todayISO()}\n${trip.start ? `The planner already has trip dates ${trip.start} to ${trip.end}.\n` : ''}\n${ser.text}`;
  const r = await ask({ system: SYSTEM, messages: [{ role: 'user', content: user }], schema: SCHEMA, maxTokens: 48000, effort: 'high', onProgress });
  return { result: tidy(r.json), usage: r.usage, chars: ser.chars, skipped: ser.skipped };
}

const s = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));
const d = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(s(v)) ? s(v) : '');
const t = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(s(v)); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };

// Defensive clean-up of the model's answer so bad values never reach the store.
export function tidy(j) {
  j = j || {};
  const out = { trip: { name: s(j.trip?.name), start: d(j.trip?.start), end: d(j.trip?.end), notes: s(j.trip?.notes) }, days: [], hotels: [], tickets: [], food: [], spots: [], checklist: [] };
  for (const day of j.days || []) {
    const items = (day.items || []).filter((it) => s(it.title)).map((it) => ({
      time: t(it.time), title: s(it.title), kind: KINDS.includes(it.kind) ? it.kind : 'sight', place: s(it.place),
      hours: typeof it.hours === 'number' && it.hours > 0 && it.hours < 24 ? it.hours : undefined,
      address: s(it.address), link: s(it.link), notes: s(it.notes),
    }));
    if (!items.length && !s(day.notes) && !s(day.title)) continue;
    out.days.push({ date: d(day.date), city: s(day.city), title: s(day.title), notes: s(day.notes), items });
  }
  for (const h of j.hotels || []) if (s(h.name)) out.hotels.push({ name: s(h.name), city: s(h.city), address: s(h.address), checkIn: d(h.checkIn), checkOut: d(h.checkOut), confirmation: s(h.confirmation), price: s(h.price), link: s(h.link), notes: s(h.notes) });
  for (const k of j.tickets || []) if (s(k.from) || s(k.to)) out.tickets.push({ mode: MODES.includes(k.mode) ? k.mode : 'train', date: d(k.date), from: s(k.from), to: s(k.to), depart: t(k.depart), arrive: t(k.arrive), carrier: s(k.carrier), number: s(k.number), seat: s(k.seat), confirmation: s(k.confirmation), price: s(k.price), link: s(k.link), notes: s(k.notes) });
  for (const f of j.food || []) if (s(f.name)) out.food.push({ name: s(f.name), city: s(f.city), cuisine: s(f.cuisine), address: s(f.address), link: s(f.link), must: !!f.must, tried: false, notes: s(f.notes) });
  for (const p of j.spots || []) if (s(p.name)) out.spots.push({ name: s(p.name), city: s(p.city), tags: s(p.tags), address: s(p.address), maps: s(p.maps), insta: s(p.insta), tiktok: s(p.tiktok), rating: null, visited: false, notes: s(p.notes) });
  for (const c of j.checklist || []) if (s(c.text)) out.checklist.push({ text: s(c.text), group: GROUPS.includes(c.group) ? c.group : 'Before leaving', due: d(c.due), notes: s(c.notes), done: false });
  return out;
}

export function summarize(r) {
  const stops = r.days.reduce((n, day) => n + day.items.length, 0);
  const parts = [];
  if (r.days.length) parts.push(`${stops} stops over ${r.days.length} day${r.days.length === 1 ? '' : 's'}`);
  if (r.hotels.length) parts.push(`${r.hotels.length} stay${r.hotels.length === 1 ? '' : 's'}`);
  if (r.tickets.length) parts.push(`${r.tickets.length} ticket${r.tickets.length === 1 ? '' : 's'}`);
  if (r.food.length) parts.push(`${r.food.length} food spot${r.food.length === 1 ? '' : 's'}`);
  if (r.spots.length) parts.push(`${r.spots.length} spot${r.spots.length === 1 ? '' : 's'}`);
  if (r.checklist.length) parts.push(`${r.checklist.length} checklist item${r.checklist.length === 1 ? '' : 's'}`);
  return parts.join(', ');
}

// Puts the result into the trip. replace=true clears the planned data first (keys, moodboard and located cities stay).
export function apply(r, replace) {
  if (replace) {
    const keep = { gmapsKey: trip.gmapsKey, aiKey: trip.aiKey, mood: trip.mood, cityCoords: trip.cityCoords };
    Object.assign(trip, blankTrip(), keep);
  }
  const converted = {
    hotels: r.hotels.map((h) => ({ ...h })),
    tickets: r.tickets.map((k) => ({ ...k })),
    food: r.food.map((f) => ({ ...f })),
    spots: r.spots.map((p) => ({ ...p })),
    days: r.days.map((day) => ({ ...day, items: day.items.map((it) => ({ id: uid(), done: false, ...it })) })),
    notes: '',
  };
  const hadDates = !!(trip.start || trip.end);
  const counts = mergeInto(converted);
  for (const c of r.checklist) if (!trip.checklist.some((x) => x.text.toLowerCase() === c.text.toLowerCase())) { trip.checklist.push({ id: uid(), ...c }); counts.checklist = (counts.checklist || 0) + 1; }
  if (r.trip.name && (!trip.name || replace)) trip.name = r.trip.name;
  if (r.trip.start && (!hadDates || replace)) trip.start = r.trip.start;
  if (r.trip.end && (!hadDates || replace)) trip.end = r.trip.end;
  if (r.trip.notes) trip.notes = replace || !trip.notes ? r.trip.notes : `${trip.notes}\n\n${r.trip.notes}`;
  save(true);
  return counts;
}
