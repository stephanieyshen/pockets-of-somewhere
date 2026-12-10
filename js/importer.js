import { localISO, pad, addDays, uid } from './util.js';
import { trip, ensureDay, findDay } from './store.js';

export const TYPES = {
  hotels: { label: 'Hotels / stays', fields: ['name', 'city', 'address', 'checkIn', 'checkOut', 'confirmation', 'price', 'link', 'notes'] },
  tickets: { label: 'Trains / flights', fields: ['mode', 'date', 'from', 'to', 'depart', 'arrive', 'carrier', 'number', 'seat', 'confirmation', 'price', 'link', 'notes'] },
  days: { label: 'Itinerary', fields: ['date', 'city', 'time', 'title', 'kind', 'address', 'link', 'notes'] },
  food: { label: 'Food spots', fields: ['name', 'city', 'cuisine', 'address', 'link', 'must', 'tried', 'notes'] },
  spots: { label: 'Tourist spots', fields: ['name', 'city', 'tags', 'address', 'maps', 'insta', 'tiktok', 'rating', 'visited', 'notes'] },
};
export const FIELD_LABELS = {
  name: 'Name', city: 'City', address: 'Address', checkIn: 'Check-in', checkOut: 'Check-out', confirmation: 'Confirmation', price: 'Price', link: 'Link', notes: 'Notes',
  mode: 'Mode', date: 'Date', from: 'From', to: 'To', depart: 'Departs', arrive: 'Arrives', carrier: 'Carrier', number: 'Number', seat: 'Seat',
  time: 'Time', title: 'Activity', kind: 'Type', cuisine: 'Cuisine', must: 'Must try', tried: 'Tried', tags: 'Tags', maps: 'Google Maps', insta: 'Instagram', tiktok: 'TikTok', rating: 'Rating', visited: 'Visited',
};

const common = {
  confirmation: ['confirmation', 'confirmation number', 'confirmation code', 'booking', 'booking number', 'booking ref', 'reference', 'ref', 'conf', 'pnr', 'reservation', 'record locator'],
  price: ['price', 'cost', 'rate', 'total', 'amount', 'fare', 'paid'],
  link: ['link', 'url', 'website', 'web', 'site', 'booking link'],
  notes: ['notes', 'note', 'comments', 'comment', 'remarks', 'details', 'info', 'tips', 'misc'],
  address: ['address', 'addr', 'street', 'full address'],
  city: ['city', 'town', 'location', 'area', 'region', 'destination', 'where', 'base', 'neighborhood', 'neighbourhood'],
};
const SYN = {
  hotels: {
    name: ['hotel', 'hotel name', 'accommodation', 'accomodation', 'stay', 'lodging', 'property', 'airbnb', 'ryokan', 'hostel', 'name', 'place'],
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
    name: ['spot', 'attraction', 'sight', 'place', 'name', 'poi', 'site', 'landmark', 'where', 'activity', 'thing', 'place name', 'sights'],
    city: common.city, address: common.address,
    maps: ['google maps', 'maps', 'map', 'map link', 'google', 'gmaps'],
    insta: ['instagram', 'insta', 'ig'],
    tiktok: ['tiktok', 'tik tok', 'tt'],
    rating: ['rating', 'stars', 'score', 'reviews', 'google rating', 'review'],
    tags: ['tags', 'category', 'type', 'famous for', 'kind', 'vibe', 'theme', 'tag'],
    visited: ['visited', 'done', 'been', 'went', 'seen'],
    notes: [...common.notes, 'why', 'hours', 'price', 'cost', 'duration', 'opening hours', 'tickets'],
  },
};
const SHEET_HINTS = {
  hotels: /hotel|stay|accom|lodg|airbnb|sleep|ryokan/i,
  tickets: /train|flight|plane|transport|ticket|travel|transit|rail|shinkansen|bus|ferry|between/i,
  days: /itinerar|plan|schedule|day|agenda|overview|daily/i,
  food: /food|eat|restaurant|cafe|dining|drink|snack/i,
  spots: /spot|sight|place|attraction|see|visit|poi|todo|to do|things/i,
};

const norm = (h) => String(h ?? '').toLowerCase().replace(/[_\-\/()\[\]:]/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

function matchScore(header, synonyms) {
  let best = 0;
  for (const s of synonyms) {
    if (header === s) best = Math.max(best, 3 + s.length / 100);
    else if (new RegExp(`(^| )${s}( |$)`).test(header)) best = Math.max(best, 2 + s.length / 100);
  }
  return best;
}

export function guessMapping(type, headers) {
  const syn = SYN[type];
  const cands = [];
  headers.forEach((h, i) => {
    const n = norm(h);
    if (!n) return;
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

function looksLikeTime(v) { return v instanceof Date ? v.getFullYear() < 1905 : (typeof v === 'number' ? v > 0 && v < 1 : /^\s*\d{1,2}[:.]\d{2}\s*(am|pm)?\s*$|^\s*\d{1,2}\s*(am|pm)\s*$/i.test(String(v))); }
function looksLikeDate(v) { return v instanceof Date ? v.getFullYear() >= 1905 : /^\d{4}-\d{2}-\d{2}|^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|^(mon|tue|wed|thu|fri|sat|sun)/i.test(String(v)); }

export function guessType(sheetName, headers, rows) {
  const scores = {};
  for (const t of Object.keys(TYPES)) {
    const m = guessMapping(t, headers);
    const fields = new Set(Object.values(m));
    let s = fields.size;
    if (SHEET_HINTS[t].test(sheetName)) s += 3;
    if (t === 'tickets' && fields.has('from') && fields.has('to')) s += 3;
    if (t === 'hotels' && fields.has('checkIn') && fields.has('checkOut')) s += 3;
    if (t === 'days' && fields.has('date') && fields.has('title')) s += 2;
    if (t === 'spots' && (fields.has('insta') || fields.has('tiktok') || fields.has('rating'))) s += 2;
    if (t === 'food' && fields.has('cuisine')) s += 2;
    if (t === 'hotels' && !fields.has('checkIn') && !fields.has('checkOut') && !SHEET_HINTS.hotels.test(sheetName + ' ' + headers.join(' '))) s -= 1;
    scores[t] = s;
  }
  // content hints: a column of times and a column of dates smells like an itinerary
  const cols = headers.map((_, i) => rows.slice(0, 15).map((r) => r[i]).filter((v) => v != null && v !== ''));
  if (cols.some((c) => c.length && c.every(looksLikeTime)) && cols.some((c) => c.length && c.filter(looksLikeDate).length >= 1)) scores.days += 2;
  const pref = ['spots', 'food', 'days', 'tickets', 'hotels'];
  return Object.entries(scores).sort((a, b) => b[1] - a[1] || pref.indexOf(a[0]) - pref.indexOf(b[0]))[0][0];
}

export async function readWorkbook(fileOrText, isText = false) {
  const wb = isText ? XLSX.read(fileOrText, { type: 'string', cellDates: true }) : XLSX.read(await fileOrText.arrayBuffer(), { type: 'array', cellDates: true });
  const sheets = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws['!ref']) continue;
    const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    const parsed = splitHeader(grid);
    if (!parsed) continue;
    const type = guessType(name, parsed.headers, parsed.rows);
    sheets.push({ name, ...parsed, type, mapping: guessMapping(type, parsed.headers) });
  }
  return sheets;
}

function splitHeader(grid) {
  const nonEmpty = (r) => r.filter((v) => v != null && String(v).trim() !== '');
  let hi = -1;
  for (let i = 0; i < Math.min(grid.length, 12); i++) {
    const cells = nonEmpty(grid[i]);
    const strings = cells.filter((v) => typeof v === 'string' && !looksLikeDate(v) && !looksLikeTime(v));
    if (cells.length >= 2 && strings.length >= Math.ceil(cells.length * 0.6) && grid[i + 1] && nonEmpty(grid[i + 1]).length) { hi = i; break; }
  }
  if (hi < 0) {
    if (!grid.length) return null;
    hi = 0;
  }
  let headers = grid[hi].map((h) => (h == null ? '' : String(h).trim()));
  const rows = grid.slice(hi + 1).filter((r) => nonEmpty(r).length);
  // drop columns that are entirely empty (header and data)
  const keep = headers.map((h, i) => h !== '' || rows.some((r) => r[i] != null && r[i] !== ''));
  headers = headers.filter((_, i) => keep[i]).map((h, i) => h || `Column ${i + 1}`);
  const rows2 = rows.map((r) => r.filter((_, i) => keep[i]));
  if (!headers.length) return null;
  return { headers, rows: rows2 };
}

// --- value normalisers ---
function excelToDate(serial) {
  const d = new Date((serial - 25569) * 864e5);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
}
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
export function toISODate(v, ctxYear = new Date().getFullYear()) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v) || v.getFullYear() < 1905 ? '' : localISO(v);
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
  if (v instanceof Date) { if (isNaN(v)) return ''; const h = v.getHours(), mi = v.getMinutes(); return (h || mi || v.getFullYear() < 1905) ? `${pad(h)}:${pad(mi)}` : ''; }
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
const str = (v) => (v == null ? '' : v instanceof Date ? (toISODate(v) || toTime(v)) : String(v).trim());
const truthy = (v) => { const s = str(v).toLowerCase(); return !!s && !/^(no|n|false|0|-|x|nope|later)$/.test(s); };
const asUrl = (v) => { const s = str(v); return /^https?:\/\//i.test(s) ? s : (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s) ? `https://${s}` : ''); };

export function guessMode(text) {
  const s = ` ${String(text || '').toLowerCase()} `;
  if (/shinkansen|rail|trains?\b|metro|tgv|eurostar|\bice\b|\bjr\b/.test(s)) return 'train';
  if (/flight|\bfly|plane|\bair\b|airline|airport|terminal|\b(jfk|lax|lhr|cdg|hnd|nrt|kix|sfo|ord|ewr|icn|hkg|sin|bkk)\b|\b[a-z]{2}\s?\d{1,4}\b/.test(s)) return 'flight';
  if (/ferry|boat|cruise/.test(s)) return 'ferry';
  if (/\bbus\b|coach/.test(s)) return 'bus';
  if (/\bcar\b|drive|rental|taxi/.test(s)) return 'car';
  return '';
}
export function guessKind(title) {
  const s = String(title || '').toLowerCase();
  if (/breakfast|lunch|dinner|brunch|cafe|café|coffee|eat|restaurant|ramen|sushi|izakaya|market|food|bakery|dessert|drinks|bar\b|tea\b|snack/.test(s)) return 'food';
  if (/train|flight|airport|station|shinkansen|bus|ferry|transfer|depart|arrive|fly|drive/.test(s)) return 'transit';
  if (/check.?in|check.?out|hotel|luggage|bags/.test(s)) return 'hotel';
  return 'sight';
}

function ctxYear() {
  const d = trip.start || trip.end;
  return d ? +d.slice(0, 4) : new Date().getFullYear();
}

export function convert(sheet) {
  const { type, mapping, rows } = sheet;
  const get = (row, field) => { for (const [i, f] of Object.entries(mapping)) if (f === field) return row[i]; return undefined; };
  const year = ctxYear();
  const out = { hotels: [], tickets: [], days: [], food: [], spots: [] };
  if (type === 'days') {
    let date = '', city = '';
    for (const row of rows) {
      const dv = get(row, 'date');
      const d = toISODate(dv, year);
      if (d) date = d;
      else if (dv != null && dv !== '' && !get(row, 'title')) { date = ''; }
      const c = str(get(row, 'city'));
      if (c) city = c;
      const titleRaw = str(get(row, 'title'));
      if (!titleRaw) { if (c || d) out.days.push({ date, city, title: str(get(row, 'notes')) || '', items: [] }); continue; }
      let time = toTime(get(row, 'time')) || (dv instanceof Date ? toTime(dv) : '');
      const pieces = titleRaw.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      pieces.forEach((p, idx) => {
        let t = idx === 0 ? time : '';
        const m = /^(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s*[-–:]?\s+(.+)$/i.exec(p);
        let title = p;
        if (m && toTime(m[1])) { t = toTime(m[1]); title = m[2]; }
        const item = { id: uid(), time: t, title, kind: str(get(row, 'kind')) || guessKind(title), address: idx === 0 ? str(get(row, 'address')) : '', link: idx === 0 ? asUrl(get(row, 'link')) : '', notes: idx === 0 ? str(get(row, 'notes')) : '', done: false };
        out.days.push({ date, city, title: '', items: [item] });
      });
    }
    return out;
  }
  for (const row of rows) {
    if (type === 'hotels') {
      const name = str(get(row, 'name')); if (!name) continue;
      out.hotels.push({ name, city: str(get(row, 'city')), address: str(get(row, 'address')), checkIn: toISODate(get(row, 'checkIn'), year), checkOut: toISODate(get(row, 'checkOut'), year), confirmation: str(get(row, 'confirmation')), price: str(get(row, 'price')), link: asUrl(get(row, 'link')), notes: str(get(row, 'notes')) });
    } else if (type === 'tickets') {
      const from = str(get(row, 'from')), to = str(get(row, 'to'));
      if (!from && !to) continue;
      const modeText = str(get(row, 'mode')), carrier = str(get(row, 'carrier')), number = str(get(row, 'number'));
      const mode = guessMode(modeText) || guessMode(`${carrier} ${number} ${from} ${to}`) || guessMode(sheet.name) || 'train';
      const dv = get(row, 'date'), dep = get(row, 'depart');
      out.tickets.push({ mode, date: toISODate(dv, year) || (dep instanceof Date ? toISODate(dep, year) : ''), from, to, depart: toTime(dep) || (dv instanceof Date ? toTime(dv) : ''), arrive: toTime(get(row, 'arrive')), carrier, number, seat: str(get(row, 'seat')), confirmation: str(get(row, 'confirmation')), price: str(get(row, 'price')), link: asUrl(get(row, 'link')), notes: str(get(row, 'notes')) });
    } else if (type === 'food') {
      const name = str(get(row, 'name')); if (!name) continue;
      out.food.push({ name, city: str(get(row, 'city')), cuisine: str(get(row, 'cuisine')), address: str(get(row, 'address')), link: asUrl(get(row, 'link')), must: truthy(get(row, 'must')), tried: truthy(get(row, 'tried')), notes: str(get(row, 'notes')) });
    } else if (type === 'spots') {
      const name = str(get(row, 'name')); if (!name) continue;
      const r = parseFloat(String(get(row, 'rating') ?? '').replace(/[^\d.]/g, ''));
      out.spots.push({ name, city: str(get(row, 'city')), tags: str(get(row, 'tags')), address: str(get(row, 'address')), maps: asUrl(get(row, 'maps')), insta: asUrl(get(row, 'insta')), tiktok: asUrl(get(row, 'tiktok')), rating: isNaN(r) ? null : r, visited: truthy(get(row, 'visited')), notes: str(get(row, 'notes')) });
    }
  }
  return out;
}

// merge converted records into the trip; returns counts
export function mergeInto(converted) {
  const counts = { hotels: 0, tickets: 0, days: 0, items: 0, food: 0, spots: 0 };
  for (const k of ['hotels', 'tickets', 'food', 'spots']) for (const o of converted[k]) { o.id = uid(); trip[k].push(o); counts[k]++; }
  for (const d of converted.days) {
    let day;
    if (d.date) { if (!findDay(d.date)) counts.days++; day = ensureDay(d.date, d.city); }
    else {
      day = trip.days.find((x) => !x.date && x.city === d.city && (!d.title || x.title === d.title));
      if (!day) { day = { id: uid(), date: '', city: d.city, title: d.title || '', items: [] }; trip.days.push(day); counts.days++; }
    }
    if (d.title && !day.title) day.title = d.title;
    for (const it of d.items) { day.items.push(it); counts.items++; }
  }
  return counts;
}
