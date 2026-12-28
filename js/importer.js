import { localISO, pad, addDays, uid, hasCoords, fmtShort } from './util.js';
import { trip, ensureDay, findDay, save, TRIP_V, currentId } from './store.js';
import { cleanTitle } from './locate.js';

export const TYPES = {
  wide: { label: 'Itinerary, one row per day', fields: ['date', 'city', 'hotel', 'address', 'notes', 'price', 'ignore'] },
  days: { label: 'Itinerary, one row per activity', fields: ['date', 'city', 'time', 'title', 'kind', 'address', 'link', 'notes'] },
  hotels: { label: 'Hotels / stays', fields: ['name', 'city', 'address', 'checkIn', 'checkOut', 'confirmation', 'price', 'link', 'notes'] },
  tickets: { label: 'Trains / flights', fields: ['mode', 'date', 'from', 'to', 'depart', 'arrive', 'carrier', 'number', 'seat', 'confirmation', 'price', 'link', 'notes'] },
  food: { label: 'Food spots', fields: ['name', 'city', 'cuisine', 'address', 'link', 'must', 'tried', 'notes'] },
  spots: { label: 'Tourist spots', fields: ['name', 'city', 'tags', 'address', 'maps', 'insta', 'tiktok', 'rating', 'visited', 'notes'] },
  notes: { label: 'Free text, add to trip notes', fields: [] },
  skip: { label: 'Skip this sheet', fields: [] },
};
export const FIELD_LABELS = {
  name: 'Name', city: 'City', address: 'Address', checkIn: 'Check-in', checkOut: 'Check-out', confirmation: 'Confirmation', price: 'Price', link: 'Link', notes: 'Notes',
  mode: 'Mode', date: 'Date', from: 'From', to: 'To', depart: 'Departs', arrive: 'Arrives', carrier: 'Carrier', number: 'Number', seat: 'Seat',
  time: 'Time', title: 'Activity', kind: 'Type', cuisine: 'Cuisine', must: 'Must try', tried: 'Tried', tags: 'Tags', maps: 'Google Maps', insta: 'Instagram', tiktok: 'TikTok', rating: 'Rating', visited: 'Visited',
  hotel: 'Hotel name', ignore: 'Ignore',
};

const common = {
  confirmation: ['confirmation', 'confirmation number', 'confirmation code', 'booking', 'booking number', 'booking ref', 'reference', 'ref', 'conf', 'pnr', 'reservation', 'record locator'],
  price: ['price', 'cost', 'rate', 'total', 'amount', 'fare', 'paid', 'budget'],
  link: ['link', 'url', 'website', 'web', 'site', 'booking link'],
  notes: ['notes', 'note', 'comments', 'comment', 'remarks', 'details', 'info', 'tips', 'misc'],
  address: ['address', 'addr', 'street', 'full address'],
  city: ['city', 'town', 'location', 'area', 'region', 'destination', 'where', 'base', 'neighborhood', 'neighbourhood'],
  hotel: ['hotel', 'hotel name', 'apartment', 'apartments', 'stay', 'stays', 'accommodation', 'accomodation', 'airbnb', 'lodging', 'ryokan', 'hostel', 'sleeping', 'where we sleep'],
};
const SYN = {
  hotels: {
    name: [...common.hotel, 'property', 'name', 'place'],
    city: common.city, address: common.address,
    checkIn: ['check in', 'checkin', 'check in date', 'arrival', 'arrive', 'from', 'start', 'date in', 'in'],
    checkOut: ['check out', 'checkout', 'check out date', 'departure', 'depart', 'to', 'end', 'date out', 'until', 'out'],
    confirmation: common.confirmation, price: common.price, link: common.link, notes: common.notes,
  },
  tickets: {
    mode: ['mode', 'type', 'transport', 'transportation', 'by', 'method', 'means'],
    from: ['from', 'origin', 'departure city', 'depart from', 'leaving', 'leaving from', 'start', 'departure station', 'from station'],
    to: ['to', 'destination', 'arrive at', 'arriving', 'end', 'dest', 'arrival station', 'to station'],
    date: ['date', 'day', 'travel date', 'departure date'],
    depart: ['depart', 'departure', 'departs', 'dep', 'leave', 'leaves', 'time', 'departure time', 'leaving at', 'dep time'],
    arrive: ['arrive', 'arrival', 'arrives', 'arr', 'arrival time', 'arr time', 'eta'],
    carrier: ['carrier', 'airline', 'operator', 'company', 'train', 'line', 'railway', 'train company', 'provider'],
    number: ['number', 'no', 'flight', 'train no', 'flight no', 'service', 'train number', 'flight number', 'train name', 'flight code'],
    seat: ['seat', 'seats', 'car', 'coach', 'class', 'seat number', 'car seat'],
    confirmation: common.confirmation, price: common.price, link: common.link, notes: common.notes,
  },
  days: {
    date: ['date', 'day', 'when', 'dates'],
    city: common.city,
    time: ['time', 'hour', 'at', 'start', 'start time', 'when'],
    title: ['activity', 'activities', 'plan', 'plans', 'what', 'title', 'event', 'item', 'place', 'name', 'description', 'todo', 'to do', 'schedule', 'things to do', 'sight', 'attraction', 'agenda', 'itinerary', 'morning', 'afternoon', 'evening', 'stop', 'stops'],
    kind: ['type', 'category', 'kind'],
    address: common.address, link: [...common.link, 'maps', 'google maps'], notes: common.notes,
  },
  food: {
    name: ['restaurant', 'name', 'place', 'spot', 'cafe', 'café', 'food', 'eat', 'where', 'shop', 'bar', 'bakery', 'restaurant name', 'eatery', 'izakaya'],
    city: common.city,
    cuisine: ['cuisine', 'type', 'food type', 'kind', 'what', 'dish', 'order', 'what to order', 'specialty', 'speciality', 'category', 'style', 'meal'],
    address: common.address,
    link: [...common.link, 'maps', 'google maps', 'instagram', 'tiktok', 'ig', 'source'],
    must: ['must', 'priority', 'must try', 'rank', 'star', 'starred', 'top', 'favourite', 'favorite', 'essential', 'must go', 'tier'],
    tried: ['tried', 'done', 'visited', 'been', 'went'],
    notes: [...common.notes, 'why', 'hours', 'price', 'budget', 'reservation'],
  },
  spots: {
    name: ['spot', 'attraction', 'sight', 'place', 'name', 'poi', 'site', 'landmark', 'where', 'activity', 'thing', 'place name', 'sights', 'title'],
    city: common.city, address: common.address,
    maps: ['google maps', 'maps', 'map', 'map link', 'google', 'gmaps', 'url', 'link'],
    insta: ['instagram', 'insta', 'ig'],
    tiktok: ['tiktok', 'tik tok', 'tt'],
    rating: ['rating', 'stars', 'score', 'reviews', 'google rating', 'review'],
    tags: ['tags', 'category', 'type', 'famous for', 'kind', 'vibe', 'theme', 'tag'],
    visited: ['visited', 'done', 'been', 'went', 'seen'],
    notes: [...common.notes, 'why', 'hours', 'price', 'cost', 'duration', 'opening hours', 'tickets', 'comment'],
  },
  wide: {
    date: ['date', 'day', 'dates', 'when'],
    city: common.city,
    hotel: common.hotel,
    address: common.address,
    notes: [...common.notes, 'check in', 'checkin', 'check in notes'],
    price: common.price,
    ignore: [],
  },
};
const SHEET_HINTS = {
  hotels: /hotel|stay|accom|lodg|airbnb|sleep|ryokan/i,
  tickets: /train|flight|plane|transport|ticket|travel|transit|rail|shinkansen|bus|ferry|between/i,
  days: /itinerar|plan|schedule|day|agenda|overview|daily/i,
  wide: /itinerar|plan|schedule|overview|daily|calendar/i,
  food: /food|eat|restaurant|cafe|dining|drink|snack/i,
  spots: /spot|sight|place|attraction|see|visit|poi|todo|to do|things/i,
};

const norm = (h) => String(h ?? '').toLowerCase().replace(/[_\-\/()\[\]:?]/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const isBlankHeader = (h) => /^Column \d+$/.test(h);

function matchScore(header, synonyms) {
  let best = 0;
  for (const s of synonyms) {
    if (header === s) best = Math.max(best, 3 + s.length / 100);
    else if (new RegExp(`(^| )${s}( |$)`).test(header)) best = Math.max(best, 2 + s.length / 100);
  }
  return best;
}

function isDateValue(v) {
  if (v instanceof Date) return !isNaN(v) && v.getFullYear() >= 1905;
  if (typeof v === 'number') return v > 20000 && v < 80000;
  if (typeof v !== 'string') return false;
  if (/^\d{1,2}$/.test(v.trim())) return false;
  return !!toISODate(v, 2000);
}
function looksLikeTime(v) { return v instanceof Date ? v.getFullYear() < 1905 : (typeof v === 'number' ? v > 0 && v < 1 : /^\s*\d{1,2}[:.]\d{2}\s*(am|pm)?\s*$|^\s*\d{1,2}\s*(am|pm)\s*$/i.test(String(v))); }
function looksLikeDate(v) { return v instanceof Date ? v.getFullYear() >= 1905 : /^\d{4}-\d{2}-\d{2}|^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|^(mon|tue|wed|thu|fri|sat|sun)/i.test(String(v)); }
const isText = (v) => typeof v === 'string' && v.trim().length > 2 && !looksLikeDate(v) && !looksLikeTime(v) && !/^[\d.\s-]+$/.test(v);

export function guessMapping(type, headers, rows = []) {
  if (type === 'wide') return guessWide(headers, rows);
  const syn = SYN[type];
  if (!syn) return {};
  const cands = [];
  headers.forEach((h, i) => {
    const n = norm(h);
    if (!n || isBlankHeader(h)) return;
    for (const field of TYPES[type].fields) {
      const sc = matchScore(n, syn[field] || []);
      if (sc) cands.push({ i, field, sc });
    }
  });
  cands.sort((a, b) => b.sc - a.sc);
  const map = {}, used = new Set();
  for (const c of cands) {
    if (map[c.i] !== undefined || used.has(c.field)) continue;
    map[c.i] = c.field; used.add(c.field);
  }
  return map;
}

// Wide layout: one row per day. Roles are read mostly from the cell contents, since such sheets rarely have headers.
function guessWide(headers, rows) {
  const n = headers.length, map = {};
  const col = (i) => rows.map((r) => r[i]).filter((v) => v != null && v !== '');
  const taken = (i) => map[i] !== undefined;
  const has = (role) => Object.values(map).includes(role);
  const byHeader = (role, syn, exact = false) => {
    for (let i = 0; i < n; i++) { if (taken(i) || isBlankHeader(headers[i])) continue; const sc = matchScore(norm(headers[i]), syn); if (sc >= (exact ? 3 : 2)) { map[i] = role; return true; } }
    return false;
  };
  // date: the column with the most date values
  let best = -1, bestN = 0;
  for (let i = 0; i < n; i++) { const c = col(i); const k = c.filter(isDateValue).length; if (k > bestN && k >= Math.max(2, c.length * 0.6)) { best = i; bestN = k; } }
  if (best >= 0) map[best] = 'date'; else byHeader('date', SYN.wide.date);
  // day numbers and weekday names carry nothing
  for (let i = 0; i < n; i++) {
    if (taken(i)) continue;
    const c = col(i);
    if (c.length < 2) continue;
    if (c.every((v) => (typeof v === 'number' ? Number.isInteger(v) && v > 0 && v < 60 : /^\d{1,2}$/.test(String(v).trim())))) map[i] = 'ignore';
    else if (c.every((v) => /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?$/i.test(String(v).trim()))) map[i] = 'ignore';
  }
  // address: header, else a column of long comma-and-digit strings
  if (!byHeader('address', SYN.wide.address)) {
    for (let i = 0; i < n; i++) { if (taken(i)) continue; const c = col(i).map(String); if (c.length >= 2 && c.filter((v) => /,/.test(v) && /\d/.test(v) && v.split(/\s+/).length >= 4).length >= c.length * 0.7) { map[i] = 'address'; break; } }
  }
  const addrCol = Object.keys(map).map(Number).find((i) => map[i] === 'address');
  // city: an exact header first, else the leftmost short, repeated, digit-free text column
  if (!byHeader('city', SYN.wide.city, true)) {
    for (let i = 0; i < n; i++) {
      if (taken(i) || (addrCol !== undefined && i > addrCol)) continue;
      const c = col(i).map((v) => String(v).trim());
      if (c.length < Math.max(2, rows.length * 0.5)) continue;
      const words = c.reduce((s, v) => s + v.split(/\s+/).length, 0) / c.length;
      const distinct = new Set(c.map((v) => v.toLowerCase())).size;
      if (words <= 2.5 && distinct / c.length <= 0.75 && !c.some((v) => /\d/.test(v)) && c.every((v) => v.length <= 30)) { map[i] = 'city'; break; }
    }
  }
  // hotel name: header, else the text column just left of the address with repeated values
  if (!byHeader('hotel', SYN.wide.hotel) && addrCol !== undefined && addrCol > 0 && !taken(addrCol - 1)) {
    const c = col(addrCol - 1).map(String);
    if (c.length >= 2 && new Set(c).size < c.length && c.every((v) => v.length <= 60)) map[addrCol - 1] = 'hotel';
  }
  byHeader('notes', SYN.wide.notes);
  byHeader('price', SYN.wide.price);
  // right of the address: text is hotel notes, numbers are the price
  if (addrCol !== undefined) {
    for (let i = addrCol + 1; i < n; i++) {
      if (taken(i)) continue;
      const c = col(i);
      if (!c.length) continue;
      if (c.every((v) => typeof v === 'number' || /^[\d.,$€£¥\s]+$/.test(String(v)))) { if (!has('price')) map[i] = 'price'; else map[i] = 'ignore'; }
      else if (!has('notes')) map[i] = 'notes';
    }
  }
  return map;
}

// a Google Maps list exported with Takeout: Title, Note, URL, Tags
function takeoutLike(headers, rows) {
  const u = headers.findIndex((h) => /^(url|link)$/i.test(h.trim()));
  return u >= 0 && rows.slice(0, 10).filter((r) => /google\.[a-z.]+\/maps|maps\.app\.goo\.gl/.test(String(r[u] || ''))).length >= Math.min(2, rows.length);
}
export function guessType(sheetName, headers, rows) {
  const nonEmptyCols = headers.filter((_, i) => rows.some((r) => r[i] != null && r[i] !== '')).length;
  const strings = rows.flatMap((r) => r.filter((v) => typeof v === 'string'));
  const avgLen = strings.length ? strings.reduce((s, v) => s + v.length, 0) / strings.length : 0;
  const lonely = rows.filter((r) => r.filter((v) => v != null && v !== '').length === 1).length;
  if (nonEmptyCols <= 2 && rows.length >= 4 && (avgLen > 40 || lonely >= rows.length * 0.6) && !rows.some((r) => r.some(isDateValue) && r.filter(isText).length >= 2)) return 'skip';

  const scores = {};
  for (const t of ['hotels', 'tickets', 'days', 'food', 'spots']) {
    const m = guessMapping(t, headers);
    const fields = new Set(Object.values(m));
    let s = fields.size;
    if (SHEET_HINTS[t].test(sheetName)) s += 3;
    if (t === 'tickets' && fields.has('from') && fields.has('to')) s += 3;
    if (t === 'hotels' && fields.has('checkIn') && fields.has('checkOut')) s += 3;
    if (t === 'days' && fields.has('date') && fields.has('title')) s += 2;
    if (t === 'spots' && (fields.has('insta') || fields.has('tiktok') || fields.has('rating'))) s += 2;
    if (t === 'spots' && takeoutLike(headers, rows)) s += 6;
    if (t === 'food' && fields.has('cuisine')) s += 2;
    if (t === 'hotels' && !fields.has('checkIn') && !fields.has('checkOut') && !SHEET_HINTS.hotels.test(sheetName + ' ' + headers.join(' '))) s -= 1;
    scores[t] = s;
  }
  const cols = headers.map((_, i) => rows.slice(0, 15).map((r) => r[i]).filter((v) => v != null && v !== ''));
  if (cols.some((c) => c.length && c.every(looksLikeTime)) && cols.some((c) => c.length && c.filter(looksLikeDate).length >= 1)) scores.days += 2;
  // wide: several rows that each hold a date plus three or more pieces of text, under mostly blank headers
  const dateRows = rows.filter((r) => r.some(isDateValue));
  const wideRows = dateRows.filter((r) => r.filter(isText).length >= 3);
  const blank = headers.filter(isBlankHeader).length;
  scores.wide = wideRows.length >= 3 && wideRows.length >= dateRows.length * 0.5 ? 4 + (blank >= headers.length / 2 ? 4 : 0) + (SHEET_HINTS.wide.test(sheetName) ? 1 : 0) : 0;
  const pref = ['wide', 'spots', 'food', 'days', 'tickets', 'hotels'];
  const [best, bestScore] = Object.entries(scores).sort((a, b) => b[1] - a[1] || pref.indexOf(a[0]) - pref.indexOf(b[0]))[0];
  if (bestScore <= 0) return nonEmptyCols <= 2 ? 'skip' : 'spots';
  return best;
}

function sheetGrid(ws) {
  const range = XLSX.utils.decode_range(ws['!ref']);
  const grid = [], links = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = [], lrow = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      let v = cell ? cell.v : null;
      if (typeof v === 'string') { v = v.trim(); if (!v) v = null; }
      if (cell && cell.t === 'd' && !(v instanceof Date)) v = new Date(v);
      row.push(v ?? null);
      lrow.push(cell && cell.l && cell.l.Target ? cell.l.Target : null);
    }
    grid.push(row); links.push(lrow);
  }
  return { grid, links };
}

export async function readWorkbook(fileOrText, isText = false) {
  const buf = isText ? null : await fileOrText.arrayBuffer();
  const wb = isText ? XLSX.read(fileOrText, { type: 'string', cellDates: true }) : XLSX.read(buf, { type: 'array', cellDates: true });
  const sheets = [], rawGrids = {}, rawLinks = {};
  wb.SheetNames.forEach((name, idx) => {
    const ws = wb.Sheets[name];
    if (!ws || !ws['!ref']) return;
    if (wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[idx] && wb.Workbook.Sheets[idx].Hidden) return;
    const { grid, links } = sheetGrid(ws);
    rawGrids[name] = grid; rawLinks[name] = links;
    const parsed = splitHeader(grid, links);
    if (!parsed) return;
    const type = guessType(name, parsed.headers, parsed.rows);
    sheets.push({ name, ...parsed, type, mapping: guessMapping(type, parsed.headers, parsed.rows) });
  });
  return { sheets, rawGrids, rawLinks, buf };
}

function splitHeader(grid, links) {
  const nonEmpty = (r) => r.filter((v) => v != null && String(v).trim() !== '');
  let hi = -1;
  for (let i = 0; i < Math.min(grid.length, 12); i++) {
    const cells = nonEmpty(grid[i]);
    if (cells.length < 2 || !grid[i + 1] || !nonEmpty(grid[i + 1]).length) continue;
    const strings = cells.filter((v) => typeof v === 'string' && !looksLikeDate(v) && !looksLikeTime(v));
    const avg = strings.reduce((s, v) => s + v.length, 0) / (strings.length || 1);
    if (strings.length >= Math.ceil(cells.length * 0.6) && avg <= 28 && !cells.some((v) => v instanceof Date)) { hi = i; break; }
  }
  const dataStart = hi + 1;
  let headers = hi >= 0 ? grid[hi].map((h) => (h == null ? '' : String(h).trim())) : grid[0].map(() => '');
  const idx = [];
  for (let i = dataStart; i < grid.length; i++) if (nonEmpty(grid[i]).length) idx.push(i);
  const rows = idx.map((i) => grid[i]);
  const rowLinks = idx.map((i) => links[i]);
  const keep = headers.map((h, i) => h !== '' || rows.some((r) => r[i] != null && r[i] !== ''));
  headers = headers.filter((_, i) => keep[i]).map((h, i) => h || `Column ${i + 1}`);
  if (!headers.length) return null;
  return { headers, rows: rows.map((r) => r.filter((_, i) => keep[i])), rowLinks: rowLinks.map((r) => r.filter((_, i) => keep[i])) };
}

// --- value normalisers ---
function excelToDate(serial) {
  const d = new Date((serial - 25569) * 864e5);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
}
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
// SheetJS hands back pure dates as UTC midnight; anything else is a local date-time.
function utcMidnight(d) { return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && (d.getHours() || d.getMinutes()); }
function dateOf(d) { return utcMidnight(d) ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : d; }
export function toISODate(v, ctxYear = new Date().getFullYear()) {
  if (v == null || v === '') return '';
  if (v instanceof Date) { if (isNaN(v)) return ''; const d = dateOf(v); return d.getFullYear() < 1905 ? '' : localISO(d); }
  if (typeof v === 'number') return v > 20000 && v < 80000 ? localISO(excelToDate(v)) : '';
  const s = String(v).trim();
  let m;
  if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/.exec(s))) {
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    const [mo, d] = a > 12 ? [b, a] : [a, b];
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})$/.exec(s))) {
    const a = +m[1], b = +m[2];
    const [mo, d] = a > 12 ? [b, a] : [a, b];
    if (mo > 12 || d > 31) return '';
    return `${ctxYear}-${pad(mo)}-${pad(d)}`;
  }
  if ((m = /^day\s*(\d+)\b/i.exec(s))) return trip.start ? addDays(trip.start, +m[1] - 1) : '';
  if ((m = /(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,})\.?,?\s*(\d{4})?/i.exec(s)) && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) {
    return `${m[3] || ctxYear}-${pad(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1)}-${pad(m[1])}`;
  }
  if ((m = /([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?/i.exec(s)) && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) {
    return `${m[3] || ctxYear}-${pad(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}-${pad(m[2])}`;
  }
  return '';
}
export function toTime(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) { if (isNaN(v) || utcMidnight(v)) return ''; const h = v.getHours(), mi = v.getMinutes(); return (h || mi || v.getFullYear() < 1905) ? `${pad(h)}:${pad(mi)}` : ''; }
  if (typeof v === 'number') { const f = v - Math.floor(v); if (f === 0 && v >= 1) return ''; const mins = Math.round(f * 1440); return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`; }
  const m = /(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/i.exec(String(v));
  if (!m || (!m[2] && !m[3])) return '';
  let h = +m[1]; const mi = +(m[2] || 0);
  const ap = (m[3] || '').toLowerCase().replace(/\./g, '');
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || mi > 59) return '';
  return `${pad(h)}:${pad(mi)}`;
}
// A time written in a day plan without am/pm: "2:30" means half past two in the afternoon, "9:45" the morning.
export function guessTime(token, allowBareHour = false) {
  const s = String(token || '').trim();
  const hasAP = /am|pm|a\.m|p\.m/i.test(s);
  let t = toTime(s);
  if (!t && allowBareHour && /^\d{1,2}$/.test(s) && +s <= 23) t = `${pad(+s)}:00`;
  if (!t) return '';
  const h = +t.slice(0, 2);
  if (!hasAP && h >= 1 && h <= 6) return `${pad(h + 12)}${t.slice(2)}`;
  return t;
}
const str = (v) => (v == null ? '' : v instanceof Date ? (toISODate(v) || toTime(v)) : String(v).trim());
const truthy = (v) => { const s = str(v).toLowerCase(); return !!s && !/^(no|n|false|0|-|x|nope|later)$/.test(s); };
const asUrl = (v) => { const s = str(v); return /^https?:\/\//i.test(s) ? s : (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s) ? `https://${s}` : ''); };
const cleanCity = (v) => { const s = str(v); return /\b(fly|flight|flying|home|travel|depart|leave|airport)\b/i.test(s) && s.split(/\s+/).length <= 3 ? '' : s; };

export function guessMode(text) {
  const s = ` ${String(text || '').toLowerCase()} `;
  if (/shinkansen|rail|trains?\b|metro|tgv|eurostar|\bice\b|\bjr\b|\bave\b|renfe|iryo|ouigo/.test(s)) return 'train';
  if (/flight|\bfly|flying|plane|\bair\b|airline|airport|terminal|\b(jfk|lax|lhr|cdg|hnd|nrt|kix|sfo|ord|ewr|icn|hkg|sin|bkk|iah|dfw|atl|bos|sea|mia|yyz|bcn|mad|lis|fco|ams|fra|muc|zrh|dub)\b|\b[a-z]{2}\s?\d{1,4}\b/.test(s)) return 'flight';
  if (/ferry|boat|cruise/.test(s)) return 'ferry';
  if (/\bbus\b|coach/.test(s)) return 'bus';
  if (/\bcar\b|drive|driving|rental|taxi/.test(s)) return 'car';
  return '';
}
export function guessKind(title) {
  const s = String(title || '').toLowerCase();
  if (/breakfast|lunch|dinner|brunch|cafe|café|coffee|eat|restaurant|ramen|sushi|izakaya|market|food|bakery|dessert|drinks|bar\b|tea\b|snack|tapas|mercado/.test(s)) return 'food';
  if (/train|flight|airport|station|shinkansen|bus|ferry|transfer|depart|arrive|fly|drive|day ?trip/.test(s)) return 'transit';
  if (/check.?in|check.?out|hotel|luggage|bags|airbnb|apartment/.test(s)) return 'hotel';
  return 'sight';
}

// "Train Barcelona to Madrid\n10:36-1:53 Sants - Atocha" -> { from, to, mode, ranges, dayTrip }
const TIME_TOKEN = '\\d{1,2}(?::\\d{2})?\\s*(?:am|pm|a\\.m\\.|p\\.m\\.)?';
const RANGE_RE = new RegExp(`(${TIME_TOKEN})\\s*[-–—]\\s*(${TIME_TOKEN})`, 'gi');
export function parseTransit(text, rowCity = '') {
  const lines = String(text || '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return null;
  const first = lines[0];
  if (first.length > 90) return null;
  const stripTimes = (s) => s.replace(RANGE_RE, ' ').replace(new RegExp(`\\b${TIME_TOKEN}\\b`, 'gi'), ' ').replace(/[\s,;:(-]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  let from = '', to = '', dayTrip = false;
  let m;
  if ((m = /^(?:day\s*trip|trip|excursion)\s+to\s+(.+)$/i.exec(first))) { from = rowCity; to = stripTimes(m[1]); dayTrip = true; }
  else if ((m = /^(?:(?:train|flight|fly|flying|plane|bus|ferry|drive|driving|day\s*trip|trip)\b[^A-Za-z0-9]*)?(?:from\s+)?([A-Z][\w'’.\- ]{1,40}?)\s+to\s+(.+)$/i.exec(first)) && !/^(walk|head|go|get|return|back|taxi|metro|uber|take|then|up|down|over|next|how|day\s*trip)\b/i.test(m[1])) { from = stripTimes(m[1]); to = stripTimes(m[2]); }
  else return null;
  if (!to || !/^[A-Z0-9]/.test(to) || to.split(/\s+/).length > 5 || /^(the|a|an|my|our|your)\b/i.test(to)) return null;
  if (!from || /^(the|a|an|my|our)\b/i.test(from)) return null;
  if (/^day\s*trip/i.test(first)) dayTrip = true;
  const ranges = [];
  for (const r of text.matchAll(RANGE_RE)) {
    const dep = guessTime(r[1], true);
    let arr = guessTime(r[2], true);
    if (!dep || !arr) continue;
    if (arr < dep && !/am|pm/i.test(r[2]) && !/am|pm/i.test(r[1])) { const h = +arr.slice(0, 2); if (h + 12 < 24) arr = `${pad(h + 12)}${arr.slice(2)}`; }
    ranges.push({ dep, arr });
  }
  let single = '';
  if (!ranges.length) { const t = new RegExp(`\\b(${TIME_TOKEN})\\b`, 'i').exec(text.replace(/\d{1,2}\/\d{1,2}/g, '')); if (t && (/:/.test(t[1]) || /am|pm/i.test(t[1]))) single = guessTime(t[1]); }
  const mode = guessMode(`${first} ${from} ${to}`) || (dayTrip ? 'train' : '') || (/\b[A-Z]{3}\b/.test(`${from} ${to}`) ? 'flight' : 'train');
  return { from, to, mode, ranges, single, dayTrip, notes: lines.slice(1).join('\n') };
}

// --- clean-up of stops that came from sheet cells ---
const URL_RE = /https?:\/\/\S+/g;
// "buy ticket 5 days before the trip…", "need to book a table": something to do, not somewhere to go
export const isTask = (t) => /^((may|might|will|we|you)\s+)?(need to\s+)?(buy|book|reserve|purchase)\b.*\b(tickets?|pass(es)?|entry|entrance|reservations?|tables?|seats?|online|in advance|ahead|before)\b/i.test(t);
// a cell that is a remark on the cell before it: a task, a bare link, "note: …", "may need …"
export const isNote = (t) => isTask(t) || /^https?:\/\//i.test(t) || /^(notes?|tips?|reminder|nb|ps|fyi)\s*[:\-–]/i.test(t) || /^may need\b/i.test(t);
function taskFrom(text, date, tripStart, about) {
  const body = text.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim();
  const m = /(\d+)\s*(day|week)s?\s+(before|ahead|in advance|prior)/i.exec(body);
  const base = /before (the|our) trip/i.test(body) && tripStart ? tripStart : date;
  const due = base ? addDays(base, m ? -(+m[1]) * (/week/i.test(m[2]) ? 7 : 1) : -1) : '';
  const notes = [about ? `For ${about}${date ? `, ${fmtShort(date)}` : ''}` : (date ? `For ${fmtShort(date)}` : ''), ...(text.match(URL_RE) || [])].filter(Boolean).join('\n');
  return { text: body.charAt(0).toUpperCase() + body.slice(1), group: 'Bookings', due, notes, done: false };
}
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
// Stops on a day with a train or day trip are searched for in the town they happen in, not the day's city:
// after "Day trip Barcelona to Montserrat" the stops get near = "Montserrat"; before "Train Seville to Lisbon"
// on a day filed under Lisbon they get near = "Seville".
function setNear(day, items) {
  const city = day.city || '';
  const isStop = (it) => it.kind !== 'transit' && it.kind !== 'hotel';
  let start = 0, near = '';
  items.forEach((it, i) => {
    const tr = it.kind === 'transit' ? parseTransit(it.title, city) : null;
    if (!tr) { if (near && isStop(it) && !it.near) it.near = near; return; }
    if (tr.mode !== 'flight') {
      if (!tr.dayTrip && tr.from && !sameName(tr.from, city)) for (const p of items.slice(start, i)) if (isStop(p) && !p.near) p.near = tr.from;
      near = sameName(tr.to, city) ? '' : tr.to;
    } else near = '';
    start = i + 1;
  });
}
// "Alcázar of Toledo(closed on Monday) EXTERIOR ONLY" -> title "Alcázar of Toledo", rest "closed on Monday; EXTERIOR ONLY".
// The title ends at the first bracket, semicolon or time, or at a closing run of two or more words in capitals
// when the name before it is not itself in capitals.
export function splitTitle(title) {
  const t = String(title || '').trim();
  const caps = t.search(/\s(?=[A-Z0-9]*[A-Z]{2}[A-Z0-9]*(\s+[A-Z0-9]{2,})+[.!]?$)/);
  const cuts = [t.search(/\(/), t.search(/;/), t.search(/\s\d{1,2}[:.]\d{2}/), caps > 0 && /[a-z]/.test(t.slice(0, caps)) ? caps : -1].filter((i) => i > 0);
  if (!cuts.length) return { title: t, rest: '' };
  const cut = Math.min(...cuts);
  const head = t.slice(0, cut).replace(/[\s,:;–-]+$/, '').trim();
  if (head.length < 3) return { title: t, rest: '' };
  const rest = t.slice(cut).split(/[();]/).map((x) => x.replace(/^[\s,–-]+|[\s,]+$/g, '')).filter(Boolean).join('; ');
  return { title: head, rest };
}

// Tidies one day in place. Note cells are folded into the stop before them (tasks are also returned for the
// checklist), "(train ride)" in brackets no longer makes a place a journey, remarks leave the title for the
// notes, and stops get their town.
// Stops read by Claude (they carry 'place') are left as they are.
export function tidyDay(day, tripStart = '') {
  const items = [...day.items].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const tasks = [], kept = [];
  let last = null;
  for (const it of items) {
    if ('place' in it) { kept.push(it); last = it; continue; }
    if (isNote(it.title) && !hasCoords(it)) {
      let whole = [it.title, it.notes].filter(Boolean).join('\n');
      if (it.link && !whole.includes(it.link)) whole += `\n${it.link}`;
      if (isTask(it.title)) tasks.push(taskFrom(whole, day.date, tripStart, last ? last.title : ''));
      if (last) last.notes = [last.notes, whole].filter(Boolean).join('\n'); else day.notes = [day.notes, whole].filter(Boolean).join('\n');
      continue;
    }
    if (it.kind === 'transit' && /\(/.test(it.title) && !parseTransit(it.title, day.city)) it.kind = guessKind(it.title.replace(/\([^)]*\)?/g, ' '));
    if (it.kind !== 'transit') { const sp = splitTitle(it.title); if (sp.rest) { it.title = sp.title; it.notes = [sp.rest, it.notes].filter(Boolean).join('\n'); } }
    kept.push(it); last = it;
  }
  const removed = day.items.length - kept.length;
  day.items = day.items.filter((it) => kept.includes(it));
  setNear(day, kept.filter((it) => !('place' in it)));
  return { tasks, removed };
}
function addTasks(tasks) {
  let n = 0;
  for (const c of tasks) if (!trip.checklist.some((x) => x.text.toLowerCase() === c.text.toLowerCase())) { trip.checklist.push({ id: uid(), ...c }); n++; }
  return n;
}
// Trips imported before this clean-up existed get it once.
export function retidy() {
  if (!currentId || (trip.v || 1) >= TRIP_V) return;
  for (const d of trip.days) addTasks(tidyDay(d, trip.start).tasks);
  trip.v = TRIP_V;
  save(true);
}

function itemFromText(text, link) {
  const lines = String(text).split(/\n+/).map((s) => s.trim()).filter(Boolean);
  let title = lines[0] || '', notes = lines.slice(1).join('\n');
  let time = '';
  let m = /^(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s*[-–:]?\s+(.+)$/i.exec(title);
  if (m && (/[:.]/.test(m[1]) || /am|pm/i.test(m[1]))) { time = guessTime(m[1]); title = m[2]; }
  if (!time) { const t = /\b(\d{1,2}:\d{2}\s*(?:am|pm)?|\d{1,2}\s*(?:am|pm))\b/i.exec(text); if (t) time = guessTime(t[1]); }
  return { id: uid(), time, title, kind: guessKind(title), address: '', link: link || '', notes, done: false };
}

function ctxYear() {
  const d = trip.start || trip.end;
  return d ? +d.slice(0, 4) : new Date().getFullYear();
}

export function convert(sheet) {
  const { type, mapping, rows } = sheet;
  const rowLinks = sheet.rowLinks || [];
  const get = (row, field) => { for (const [i, f] of Object.entries(mapping)) if (f === field) return row[i]; return undefined; };
  const year = ctxYear();
  const out = { hotels: [], tickets: [], days: [], food: [], spots: [], notes: '' };
  if (type === 'skip') return out;
  if (type === 'notes') { out.notes = rows.map((r) => r.filter((v) => v != null && v !== '').map(str).join(' ')).filter(Boolean).join('\n'); return out; }
  if (type === 'wide') return { ...convertWide(sheet, year), tidy: true };
  if (type === 'days') {
    out.tidy = true;
    let date = '', city = '';
    rows.forEach((row, ri) => {
      const dv = get(row, 'date');
      const d = toISODate(dv, year);
      if (d) date = d;
      const c = str(get(row, 'city'));
      if (c) city = c;
      const titleRaw = str(get(row, 'title'));
      if (!titleRaw) { if (c || d) out.days.push({ date, city, title: str(get(row, 'notes')) || '', items: [] }); return; }
      const time = toTime(get(row, 'time')) || (dv instanceof Date ? toTime(dv) : '');
      const pieces = titleRaw.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      pieces.forEach((p, idx) => {
        let t = idx === 0 ? time : '';
        const m = /^(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s*[-–:]?\s+(.+)$/i.exec(p);
        let title = p;
        if (m && toTime(m[1])) { t = toTime(m[1]); title = m[2]; }
        const linkCol = Object.keys(mapping).find((k) => mapping[k] === 'link');
        const item = { id: uid(), time: t, title, kind: str(get(row, 'kind')) || guessKind(title), address: idx === 0 ? str(get(row, 'address')) : '', link: idx === 0 ? (asUrl(get(row, 'link')) || (linkCol && rowLinks[ri] ? rowLinks[ri][linkCol] : '') || '') : '', notes: idx === 0 ? str(get(row, 'notes')) : '', done: false };
        out.days.push({ date, city, title: '', items: [item] });
      });
    });
    return out;
  }
  rows.forEach((row, ri) => {
    const linkFor = (field) => { const col = Object.keys(mapping).find((k) => mapping[k] === field); return col && rowLinks[ri] ? rowLinks[ri][col] : ''; };
    if (type === 'hotels') {
      const name = str(get(row, 'name')); if (!name) return;
      out.hotels.push({ name, city: str(get(row, 'city')), address: str(get(row, 'address')), checkIn: toISODate(get(row, 'checkIn'), year), checkOut: toISODate(get(row, 'checkOut'), year), confirmation: str(get(row, 'confirmation')), price: str(get(row, 'price')), link: asUrl(get(row, 'link')) || linkFor('name') || '', notes: str(get(row, 'notes')) });
    } else if (type === 'tickets') {
      const from = str(get(row, 'from')), to = str(get(row, 'to'));
      if (!from && !to) return;
      const modeText = str(get(row, 'mode')), carrier = str(get(row, 'carrier')), number = str(get(row, 'number'));
      const mode = guessMode(modeText) || guessMode(`${carrier} ${number} ${from} ${to}`) || guessMode(sheet.name) || 'train';
      const dv = get(row, 'date'), dep = get(row, 'depart');
      out.tickets.push({ mode, date: toISODate(dv, year) || (dep instanceof Date ? toISODate(dep, year) : ''), from, to, depart: toTime(dep) || (dv instanceof Date ? toTime(dv) : ''), arrive: toTime(get(row, 'arrive')), carrier, number, seat: str(get(row, 'seat')), confirmation: str(get(row, 'confirmation')), price: str(get(row, 'price')), link: asUrl(get(row, 'link')) || linkFor('number') || '', notes: str(get(row, 'notes')) });
    } else if (type === 'food') {
      const name = str(get(row, 'name')); if (!name) return;
      out.food.push({ name, city: str(get(row, 'city')), cuisine: str(get(row, 'cuisine')), address: str(get(row, 'address')), link: asUrl(get(row, 'link')) || linkFor('name') || '', must: truthy(get(row, 'must')), tried: truthy(get(row, 'tried')), notes: str(get(row, 'notes')) });
    } else if (type === 'spots') {
      const name = str(get(row, 'name')); if (!name) return;
      const r = parseFloat(String(get(row, 'rating') ?? '').replace(/[^\d.]/g, ''));
      const spot = { name, city: str(get(row, 'city')), tags: str(get(row, 'tags')), address: str(get(row, 'address')), maps: asUrl(get(row, 'maps')) || linkFor('name') || '', insta: asUrl(get(row, 'insta')), tiktok: asUrl(get(row, 'tiktok')), rating: isNaN(r) ? null : r, visited: truthy(get(row, 'visited')), notes: str(get(row, 'notes')) };
      if (sheet.coords && sheet.coords[ri]) { spot.lat = sheet.coords[ri][0]; spot.lng = sheet.coords[ri][1]; }
      out.spots.push(spot);
    }
  });
  return out;
}

function convertWide(sheet, year) {
  const { mapping, rows, headers } = sheet;
  const rowLinks = sheet.rowLinks || [];
  const out = { hotels: [], tickets: [], days: [], food: [], spots: [], notes: '' };
  const colOf = (role) => Object.keys(mapping).map(Number).find((i) => mapping[i] === role);
  const cDate = colOf('date'), cCity = colOf('city'), cHotel = colOf('hotel'), cAddr = colOf('address'), cNotes = colOf('notes'), cPrice = colOf('price');
  const isNum = (v) => typeof v === 'number' || /^\s*\.?\d+(\.\d+)?\s*(-\s*\.?\d+(\.\d+)?)?\s*(h|hr|hrs|hours|min|mins)?\s*$/i.test(String(v));
  let date = '', city = '';
  const stays = [];
  rows.forEach((row, ri) => {
    const d = cDate !== undefined ? toISODate(row[cDate], year) : '';
    if (d) date = d;
    else if (row.filter((v, i) => mapping[i] === undefined && isText(v)).length < 2) return;
    if (!date) return;
    const rowCity = cCity !== undefined ? cleanCity(row[cCity]) : '';
    if (rowCity) city = rowCity;
    const day = { date, city: rowCity || city, title: '', items: [] };
    let last = null;
    const pending = [];
    row.forEach((v, i) => {
      if (mapping[i] !== undefined || v == null || v === '') return;
      if (isNum(v)) { const n = parseFloat(String(v).replace(/^\s*\./, '0.')); if (last && n > 0 && n <= 14) last.hours = n; return; }
      if (v instanceof Date) { const t = toTime(v); if (last && t && !last.time) last.time = t; return; }
      const text = String(v).trim();
      if (!text) return;
      const link = rowLinks[ri] ? rowLinks[ri][i] : '';
      const tr = isNote(text) ? null : parseTransit(text, day.city);
      const item = itemFromText(text, link);
      if (tr) {
        item.kind = 'transit';
        if (tr.ranges[0]) item.time = tr.ranges[0].dep; else if (tr.single) item.time = tr.single;
        const base = { mode: tr.mode, date, carrier: '', number: '', seat: '', confirmation: '', price: '', link: link || '', notes: tr.notes };
        if (tr.dayTrip && tr.ranges.length >= 1) {
          out.tickets.push({ ...base, from: tr.from || day.city, to: tr.to, depart: tr.ranges[0].dep, arrive: tr.ranges[0].arr, notes: `Day trip. ${tr.notes}`.trim() });
          if (tr.ranges[1]) out.tickets.push({ ...base, from: tr.to, to: tr.from || day.city, depart: tr.ranges[1].dep, arrive: tr.ranges[1].arr, notes: 'Day trip, return.' });
        } else if (!tr.dayTrip) {
          const t = { ...base, from: tr.from, to: tr.to, depart: tr.ranges[0] ? tr.ranges[0].dep : tr.single, arrive: tr.ranges[0] ? tr.ranges[0].arr : '' };
          out.tickets.push(t); pending.push(t);
        }
      }
      day.items.push(item); last = item;
    });
    const address = cAddr !== undefined ? str(row[cAddr]) : '';
    const price = cPrice !== undefined ? str(row[cPrice]) : '';
    const rowNotes = cNotes !== undefined ? str(row[cNotes]) : '';
    if (rowNotes) day.notes = rowNotes;
    if (address) {
      stays.push({ date, address, city: day.city, name: cHotel !== undefined ? str(row[cHotel]) : '', notes: rowNotes, price, link: (cHotel !== undefined && rowLinks[ri] && rowLinks[ri][cHotel]) || (rowLinks[ri] && rowLinks[ri][cAddr]) || '' });
    } else if (price && pending.length) pending[0].price = price;
    out.days.push(day);
  });
  // consecutive rows with the same address are one stay
  stays.sort((a, b) => a.date.localeCompare(b.date));
  let cur = null;
  for (const s of stays) {
    const key = s.address.toLowerCase().replace(/\s+/g, ' ');
    if (cur && cur.key === key && s.date <= addDays(cur.last, 1)) {
      cur.last = s.date;
      if (!cur.name && s.name) cur.name = s.name;
      if (!cur.price && s.price) cur.price = s.price;
      if (!cur.link && s.link) cur.link = s.link;
      if (!cur.city && s.city) cur.city = s.city;
    } else {
      cur = { key, first: s.date, last: s.date, address: s.address, name: s.name, notes: s.notes, price: s.price, link: s.link, city: s.city };
      out.hotels.push(cur);
    }
  }
  out.hotels = out.hotels.map((h) => ({ name: h.name || `Stay in ${h.city || 'town'}`, city: h.city, address: h.address, checkIn: h.first, checkOut: addDays(h.last, 1), confirmation: '', price: h.price, link: h.link, notes: h.notes }));
  return out;
}

// Google Takeout "Saved Places.json" (GeoJSON) -> a spots sheet with coordinates
export function readTakeoutJSON(text) {
  const j = JSON.parse(text);
  const feats = Array.isArray(j.features) ? j.features : null;
  if (!feats) return null;
  const rows = [], coords = [];
  for (const f of feats) {
    const p = f.properties || {};
    const loc = p.location || p.Location || {};
    const name = p.Title || p.title || loc.name || loc.Name || '';
    const url = p.google_maps_url || p['Google Maps URL'] || p.url || '';
    if (!name && !url) continue;
    rows.push([name || 'Saved place', loc.address || loc.Address || '', url, p.Comment || p.comment || p.Note || p.note || '', (p.date || p.Published || '').slice(0, 10)]);
    const c = f.geometry && f.geometry.coordinates;
    coords.push(Array.isArray(c) && c.length >= 2 && Math.abs(c[1]) <= 90 ? [c[1], c[0]] : null);
  }
  if (!rows.length) return null;
  const headers = ['Title', 'Address', 'URL', 'Note', 'Saved'];
  return { name: 'Google Maps saved places', headers, rows, rowLinks: rows.map(() => [null, null, null, null, null]), coords, type: 'spots', mapping: { 0: 'name', 1: 'address', 2: 'maps', 3: 'notes' } };
}

// merge converted records into the trip; returns counts
export function mergeInto(converted) {
  const counts = { hotels: 0, tickets: 0, days: 0, items: 0, food: 0, spots: 0, notes: 0 };
  const touched = new Set();
  for (const k of ['hotels', 'tickets', 'food', 'spots']) for (const o of converted[k]) { o.id = uid(); trip[k].push(o); counts[k]++; }
  for (const d of converted.days) {
    let day;
    if (d.date) { if (!findDay(d.date)) counts.days++; day = ensureDay(d.date, d.city); }
    else {
      day = trip.days.find((x) => !x.date && x.city === d.city && (!d.title || x.title === d.title));
      if (!day) { day = { id: uid(), date: '', city: d.city, title: d.title || '', items: [] }; trip.days.push(day); counts.days++; }
    }
    if (d.title && !day.title) day.title = d.title;
    if (d.notes && !day.notes) day.notes = d.notes;
    touched.add(day);
    let seq = day.items.reduce((m, it) => Math.max(m, it.seq ?? 0), -1) + 1;
    for (const it of d.items) {
      it.seq = seq++; day.items.push(it); counts.items++;
      // a meal or market on the plan is also a food spot
      if (it.kind === 'food') {
        const name = it.place ? it.place.replace(/,\s*[^,]+$/, '').trim() : cleanTitle(it.title);
        if (name && !/^(breakfast|lunch|dinner|brunch|snack|coffee|drinks?)$/i.test(name) && !trip.food.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
          trip.food.push({ id: uid(), name, city: day.city || '', cuisine: '', address: it.address || '', link: it.link || '', must: false, tried: false, notes: it.notes || '' });
          counts.food++;
        }
      }
    }
  }
  if (converted.tidy) {
    const start = trip.start || [...touched].map((d) => d.date).filter(Boolean).sort()[0] || '';
    for (const day of touched) { const r = tidyDay(day, start); counts.items -= r.removed; const n = addTasks(r.tasks); if (n) counts.checklist = (counts.checklist || 0) + n; }
  }
  if (converted.notes) { trip.notes = [trip.notes, converted.notes].filter(Boolean).join('\n\n'); counts.notes = 1; }
  const dates = [...trip.days.map((d) => d.date), ...trip.hotels.flatMap((h) => [h.checkIn, h.checkOut]), ...trip.tickets.map((t) => t.date)].filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '')).sort();
  if (dates.length) { if (!trip.start) trip.start = dates[0]; if (!trip.end) trip.end = dates[dates.length - 1]; }
  return counts;
}
