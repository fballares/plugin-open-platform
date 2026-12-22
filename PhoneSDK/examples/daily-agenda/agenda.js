// Pure agenda logic: .ics parsing, recurrence, day selection and glasses layout.
// No DOM or Bridge access, so it can be tested with `node --test`.

const DAY = 86400000;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const SUPPORTED_RULE_PARTS = new Set([
  'FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS', 'WKST',
]);
export const ROWS_PER_PAGE = 6;

/* Civil dates are whole days since 1970-01-01, independent of any time zone. */
export const dayNumber = (year, month, day) => Math.floor(Date.UTC(year, month - 1, day) / DAY);
const civil = (n) => {
  const d = new Date(n * DAY);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
};
export function localDay(epoch) {
  const d = new Date(epoch);
  return dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
const localMidnight = (n) => {
  const { year, month, day } = civil(n);
  return new Date(year, month - 1, day).getTime();
};

const formatters = new Map();
function zoneFormatter(zone) {
  if (!formatters.has(zone)) {
    let formatter = null;
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch { /* not an IANA zone name */ }
    formatters.set(zone, formatter);
  }
  return formatters.get(zone);
}

/** Epoch ms of a wall-clock time. zone: '' = device local, 'UTC', or an IANA name. */
export function toEpoch(dayNo, minutes, zone) {
  const { year, month, day } = civil(dayNo);
  const utc = dayNo * DAY + minutes * 60000;
  if (zone === 'UTC') return utc;
  const formatter = zone ? zoneFormatter(zone) : null;
  if (!formatter) return new Date(year, month - 1, day, 0, minutes).getTime();
  const offset = (epoch) => {
    const p = Object.fromEntries(formatter.formatToParts(epoch).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - epoch;
  };
  const first = utc - offset(utc);
  return utc - offset(first);
}

function parseLine(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) {
      const [name, ...rest] = line.slice(0, i).split(';');
      const params = {};
      for (const part of rest) {
        const eq = part.indexOf('=');
        if (eq > 0) params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, '');
      }
      return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
    }
  }
  return null;
}

const unescapeText = (value) => value.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? ' ' : c));

function parseDate(value, params = {}) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const day = dayNumber(+m[1], +m[2], +m[3]);
  if (m[4] === undefined) return { day, minutes: 0, zone: '', allDay: true };
  return { day, minutes: +m[4] * 60 + +m[5], zone: m[7] ? 'UTC' : (params.TZID ?? ''), allDay: false };
}

const epochOf = (date) => toEpoch(date.day, date.minutes, date.zone);

function parseDuration(value) {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/.exec(value.trim());
  return m ? (+(m[1] ?? 0) * 7 + +(m[2] ?? 0)) * DAY + (+(m[3] ?? 0) * 60 + +(m[4] ?? 0)) * 60000 : 0;
}

function parseRule(value) {
  const rule = Object.fromEntries(value.split(';').filter(Boolean).map((p) => p.split('=')));
  const supported = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(rule.FREQ)
    && Object.keys(rule).every((key) => SUPPORTED_RULE_PARTS.has(key));
  return supported ? rule : null;
}

/** Returns { events, warnings } from the text of an .ics file. */
export function parseIcs(text) {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('This file is not an iCalendar (.ics) file.');
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const blocks = [];
  let block = null;
  let depth = 0; // nested components such as VALARM
  for (const raw of lines) {
    const line = parseLine(raw);
    if (!line) continue;
    if (line.name === 'BEGIN') {
      if (block) depth += 1;
      else if (line.value.toUpperCase() === 'VEVENT') block = { exdates: [] };
    } else if (line.name === 'END') {
      if (block && depth) depth -= 1;
      else if (block) { blocks.push(block); block = null; }
    } else if (block && !depth) {
      if (line.name === 'EXDATE') {
        for (const v of line.value.split(',')) block.exdates.push({ value: v, params: line.params });
      } else block[line.name] = line;
    }
  }

  const events = [];
  const overrides = [];
  const zones = new Set();
  let unsupported = 0;
  for (const b of blocks) {
    const start = b.DTSTART && parseDate(b.DTSTART.value, b.DTSTART.params);
    if (!start) continue;
    if (start.zone && start.zone !== 'UTC' && !zoneFormatter(start.zone)) zones.add(start.zone);
    const uid = b.UID?.value ?? '';
    const replaced = b['RECURRENCE-ID'] && parseDate(b['RECURRENCE-ID'].value, b['RECURRENCE-ID'].params);
    if (replaced) overrides.push({ uid, at: epochOf(replaced) });
    if (b.STATUS?.value.toUpperCase() === 'CANCELLED') continue;
    const end = b.DTEND && parseDate(b.DTEND.value, b.DTEND.params);
    let duration = end ? epochOf(end) - epochOf(start) : parseDuration(b.DURATION?.value ?? '');
    if (start.allDay && duration <= 0) duration = DAY;
    const event = {
      uid,
      title: unescapeText(b.SUMMARY?.value ?? '').trim() || '(No title)',
      start,
      duration: Math.max(0, duration),
      exdates: b.exdates.map((x) => parseDate(x.value, x.params)).filter(Boolean).map(epochOf),
    };
    if (b.RRULE && !replaced) {
      const rule = parseRule(b.RRULE.value);
      if (rule) event.rule = rule;
      else unsupported += 1; // shown once, on its first date
    }
    if (b.RDATE) unsupported += 1;
    events.push(event);
  }
  for (const { uid, at } of overrides) {
    for (const event of events) if (event.rule && event.uid === uid) event.exdates.push(at);
  }

  const warnings = [];
  if (unsupported) warnings.push(`${unsupported} event(s) use a repeat pattern this app cannot fully expand.`);
  if (zones.size) warnings.push(`Unknown time zone(s) read as phone time: ${[...zones].join(', ')}.`);
  return { events, warnings };
}

function matchesMonthDay(rule, date, start) {
  const length = civil(dayNumber(date.year, date.month + 1, 1) - 1).day;
  if (rule.BYMONTHDAY) {
    return rule.BYMONTHDAY.split(',').map(Number).some((n) => (n < 0 ? length + n + 1 : n) === date.day);
  }
  if (!rule.BYDAY) return date.day === start.day;
  return rule.BYDAY.split(',').some((entry) => {
    if (entry.slice(-2) !== WEEKDAYS[date.weekday]) return false;
    const nth = Number(entry.slice(0, -2) || rule.BYSETPOS || 0);
    if (!nth) return true;
    return nth > 0 ? Math.ceil(date.day / 7) === nth : -Math.ceil((length - date.day + 1) / 7) === nth;
  });
}

function matches(rule, startDay, day) {
  const start = civil(startDay);
  const date = civil(day);
  const interval = Number(rule.INTERVAL || 1);
  const months = rule.BYMONTH?.split(',').map(Number);
  if (months && !months.includes(date.month)) return false;
  const weekdays = rule.BYDAY?.split(',').map((d) => d.slice(-2));
  if (rule.FREQ === 'DAILY') {
    return (day - startDay) % interval === 0 && (!weekdays || weekdays.includes(WEEKDAYS[date.weekday]));
  }
  if (rule.FREQ === 'WEEKLY') {
    const weekStart = WEEKDAYS.indexOf(rule.WKST ?? 'MO');
    const weekOf = (n) => n - ((civil(n).weekday - weekStart + 7) % 7);
    return ((weekOf(day) - weekOf(startDay)) / 7) % interval === 0
      && (weekdays ?? [WEEKDAYS[start.weekday]]).includes(WEEKDAYS[date.weekday]);
  }
  if (rule.FREQ === 'MONTHLY') {
    return ((date.year - start.year) * 12 + date.month - start.month) % interval === 0
      && matchesMonthDay(rule, date, start);
  }
  return (date.year - start.year) % interval === 0
    && (months !== undefined || date.month === start.month)
    && matchesMonthDay(rule, date, start);
}

/** Start times (epoch ms) of an event's occurrences whose own date is in [from, to]. */
function occurrences(event, from, to) {
  const { start, rule } = event;
  if (!rule) return [epochOf(start)];
  const until = rule.UNTIL && parseDate(rule.UNTIL);
  const count = Number(rule.COUNT || Infinity);
  const result = [];
  let seen = 0;
  // Without COUNT nothing before `from` matters; with it, every date must be counted.
  for (let day = count === Infinity ? Math.max(start.day, from) : start.day; day <= to && seen < count; day += 1) {
    if (day !== start.day && !matches(rule, start.day, day)) continue;
    seen += 1;
    const at = toEpoch(day, start.minutes, start.zone);
    if (until && (until.allDay ? day > until.day : at > epochOf(until))) break;
    if (day >= from && !event.exdates?.includes(at)) result.push(at);
  }
  return result;
}

/** Events overlapping one device-local day, all-day first, then by start time. */
export function eventsOnDay(events, day) {
  const dayStart = localMidnight(day);
  const dayEnd = localMidnight(day + 1);
  const found = [];
  for (const event of events) {
    const span = Math.ceil(event.duration / DAY);
    for (const at of occurrences(event, day - span - 1, day + 1)) {
      const end = at + event.duration;
      const overlaps = event.duration ? at < dayEnd && end > dayStart : at >= dayStart && at < dayEnd;
      if (overlaps) found.push({ title: event.title, start: at, end, allDay: event.start.allDay, event });
    }
  }
  return found.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.title.localeCompare(b.title));
}

/** Drops one-off events that ended before `today`, to keep storage small. */
export function prune(events, today) {
  const cutoff = localMidnight(today);
  return events.filter((e) => e.rule || epochOf(e.start) + e.duration >= cutoff);
}

const pad = (n) => String(n).padStart(2, '0');
export const clock = (epoch) => `${pad(new Date(epoch).getHours())}:${pad(new Date(epoch).getMinutes())}`;
export const dayLabel = (day) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
}).format(day * DAY);

export function timeLabel(item, day) {
  if (item.allDay || (item.start <= localMidnight(day) && item.end >= localMidnight(day + 1))) return 'All day';
  const from = localDay(item.start) < day ? '…' : clock(item.start);
  if (item.end === item.start) return from;
  return `${from}-${localDay(item.end - 1) > day ? '…' : clock(item.end)}`;
}

const approximateWidth = (text) => [...text].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e7f ? 17 : 9.6), 0);

export function fit(text, maxWidth, measure = approximateWidth) {
  if (measure(text) <= maxWidth) return text;
  const chars = [...text];
  while (chars.length && measure(`${chars.join('')}...`) > maxWidth) chars.pop();
  return `${chars.join('').trimEnd()}...`;
}

/** Text elements for one 600x350 glasses screen. `offset` is days from today. */
export function layout({ events, now, offset = 0, page = 0, measure }) {
  const today = localDay(now);
  const day = today + offset;
  const all = eventsOnDay(events, day);
  const items = offset === 0 ? all.filter((i) => i.allDay || i.end > now || i.start >= now) : all;
  const pages = Math.max(1, Math.ceil(items.length / ROWS_PER_PAGE));
  const current = ((page % pages) + pages) % pages;
  const element = (id, y, text, border = 0) => ({
    type: 'text', id, x: 12, y, width: 576, height: 36, border, radius: 8, text: fit(text, 540, measure),
  });
  const name = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : offset === -1 ? 'Yesterday' : '';
  const header = [name, dayLabel(day), clock(now), pages > 1 ? `${current + 1}/${pages}` : '']
    .filter(Boolean).join('  ·  ');
  const operations = [element(1, 6, header)];
  items.slice(current * ROWS_PER_PAGE, (current + 1) * ROWS_PER_PAGE).forEach((item, row) => {
    const ongoing = !item.allDay && item.start <= now && item.end > now;
    operations.push(element(2 + row, 46 + row * 42, `${timeLabel(item, day)}   ${item.title}`, ongoing ? 2 : 0));
  });
  if (!items.length) {
    operations.push(element(2, 46, all.length ? 'Nothing else today' : 'Nothing scheduled'));
  }
  const next = offset === 0 && items.find((i) => !i.allDay && i.start > now);
  if (next) {
    const minutes = Math.ceil((next.start - now) / 60000);
    const wait = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
    operations.push(element(8, 308, `Next in ${wait}: ${next.title}`));
  }
  return { operations, pages, page: current };
}
