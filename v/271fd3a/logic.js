// Pure rules, no DOM: tested in tests/logic.test.mjs.
// Dates are ISO strings (YYYY-MM-DD); they compare correctly as text.
// A stay occupies the nights from entry up to (not including) exit, as in the bot.

export function addDays(iso, days) {
  const d = new Date(iso + 'T12:00:00Z'); // noon UTC: no daylight-saving edge
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Solar Hijri (Iranian) date of an ISO day: [year, month, day]
export function jParts(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })
    .formatToParts(new Date(iso + 'T12:00:00Z')).map(x => [x.type, parseInt(x.value, 10)]));
  return [p.year, p.month, p.day];
}

// ISO day of a Solar Hijri date: guess from 1 Farvardin, then step until the Iranian date matches
export function isoFromJalali(y, m, d) {
  const n = (y, m, d) => y * 366 + (m <= 6 ? (m - 1) * 31 : 186 + (m - 7) * 30) + d; // only to compare dates a few days apart
  let iso = addDays(`${y + 621}-03-21`, n(y, m, d) - n(y, 1, 1));
  for (let i = 0; i < 4; i++) { const diff = n(y, m, d) - n(...jParts(iso)); if (!diff) break; iso = addDays(iso, diff); }
  return iso; // a day past the month's end (31 Mehr) becomes the next month's first
}

export function localToday(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function dayView(bookings, house, date) {
  const here = bookings.filter(b => b.house === house);
  return {
    arrivals: here.filter(b => b.entry === date),
    departures: here.filter(b => b.exit === date),
    staying: here.filter(b => b.entry <= date && date < b.exit),
  };
}

export function guests(list) {
  // Older bot bookings have only a head count (guests), no men/women split.
  return list.reduce((s, b) => s + ((b.men || 0) + (b.women || 0) || b.guests || 0), 0);
}

// Stays that have ended (exit on or before today) and whose checkout check is not finished.
export function openCheckouts(bookings, checkouts, house, today) {
  return bookings
    .filter(b => b.house === house && b.exit <= today && !checkouts[b.code]?.done)
    .sort((a, b) => a.exit.localeCompare(b.exit));
}

export function progress(ticks, tasks) {
  const done = tasks.filter(t => ticks?.[t.id]).length;
  return { done, total: tasks.length, complete: done === tasks.length };
}

// A checkout can be closed when every task is ticked and the guest has a rating.
export function canCloseCheckout(entry, tasks) {
  return !!entry && progress(entry.items, tasks).complete && entry.feedback?.rating >= 1;
}

export function dailyKey(house, date) {
  return `${house}|${date}`;
}

// Rooms of `rooms` already taken by another live booking of the house on any night of [entry, exit).
export function roomClashes(bookings, house, rooms, entry, exit, exceptCode) {
  const taken = new Set();
  for (const b of bookings) {
    if (b.house !== house || b.code === exceptCode || b.cancelled) continue;
    if (b.entry < exit && entry < b.exit) b.rooms.forEach(r => rooms.includes(r) && taken.add(r));
  }
  return [...taken];
}

// Problems with an edit, as text keys for i18n; empty when it can be saved.
export function editErrors(bookings, b, entry, exit, rooms) {
  const out = [];
  if (!entry || !exit || exit <= entry) out.push('errDates');
  if (!rooms.length) out.push('errRooms');
  else if (roomClashes(bookings, b.house, rooms, entry, exit, b.code).length) out.push('errClash');
  return out;
}

// Stays that began 1-3 days ago and nobody has said yet if the pilgrim came: the days the bot asks too.
export function arrivalChecks(bookings, house, today) {
  return bookings.filter(b => b.house === house && !b.arrival && b.entry >= addDays(today, -3) && b.entry < today)
    .sort((a, z) => a.entry.localeCompare(z.entry));
}

export function nights(b) {
  return Math.round((Date.parse(b.exit) - Date.parse(b.entry)) / 86400000);
}

// The bot's line for a new end date of a block (bot repo, tools/room-block): /block edit CITY ROOM-IDS FROM OLD_END NEW_END,
// «-» = no end. `end` '' = no end. { error } names the text to show.
export function blockEndLine(block, ids, end, today) {
  const j = iso => iso ? jParts(iso).map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('/') : '-';
  if (end === block.to) return { error: 'blockSame' };
  if (end && end <= block.from) return { error: 'blockOrder' };
  if (end && end <= today) return { error: 'blockEndPast' };
  return { text: ['/block edit', block.house, ...ids, j(block.from), j(block.to), j(end)].join(' ') };
}
