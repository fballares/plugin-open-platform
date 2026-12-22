import assert from 'node:assert/strict';
import test from 'node:test';

import { dayNumber, eventsOnDay, layout, parseIcs, prune, toEpoch } from '../../examples/daily-agenda/agenda.js';

const calendar = (...events) => ['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const titles = (events, y, m, d) => eventsOnDay(events, dayNumber(y, m, d)).map((i) => i.title);

test('unfolds lines, unescapes text and ignores alarm properties', () => {
  const { events } = parseIcs(calendar(['UID:a', 'SUMMARY:Lunch\\, then a long ', ' walk', 'DTSTART:20261222T120000',
    'DURATION:PT1H30M', 'BEGIN:VALARM', 'SUMMARY:alarm', 'END:VALARM']));
  assert.equal(events[0].title, 'Lunch, then a long walk');
  assert.equal(events[0].duration, 90 * 60000);
});

test('weekly events honor days, interval, exceptions, moves and UNTIL', () => {
  const { events } = parseIcs(calendar(
    ['UID:w', 'SUMMARY:Sync', 'DTSTART:20261201T090000', 'DTEND:20261201T093000',
      'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270101T000000', 'EXDATE:20261217T090000'],
    ['UID:w', 'SUMMARY:Sync moved', 'RECURRENCE-ID:20261229T090000', 'DTSTART:20261230T100000'],
  ));
  assert.deepEqual(titles(events, 2026, 12, 15), ['Sync']);
  assert.deepEqual(titles(events, 2026, 12, 22), []); // off week
  assert.deepEqual(titles(events, 2026, 12, 17), []); // EXDATE
  assert.deepEqual(titles(events, 2026, 12, 29), []); // moved away
  assert.deepEqual(titles(events, 2026, 12, 30), ['Sync moved']);
  assert.deepEqual(titles(events, 2027, 1, 12), []); // past UNTIL
});

test('COUNT, monthly nth weekday and yearly all-day repeats', () => {
  const { events } = parseIcs(calendar(
    ['SUMMARY:Three', 'DTSTART:20261220T080000', 'RRULE:FREQ=DAILY;COUNT=3'],
    ['SUMMARY:Fourth Tuesday', 'DTSTART:20261124T140000', 'RRULE:FREQ=MONTHLY;BYDAY=4TU'],
    ['SUMMARY:Birthday', 'DTSTART;VALUE=DATE:20201222', 'RRULE:FREQ=YEARLY'],
  ));
  assert.deepEqual(titles(events, 2026, 12, 22), ['Birthday', 'Three', 'Fourth Tuesday']);
  assert.deepEqual(titles(events, 2026, 12, 23), []);
});

test('time zones keep wall-clock time across daylight saving', () => {
  const hour = (day) => new Date(toEpoch(day, 9 * 60, 'America/Toronto')).getUTCHours();
  assert.equal(hour(dayNumber(2026, 7, 1)), 13);
  assert.equal(hour(dayNumber(2026, 12, 1)), 14);
});

test('reports what it cannot read and prunes past one-off events', () => {
  const { events, warnings } = parseIcs(calendar(
    ['SUMMARY:Old', 'DTSTART:20200101T090000'],
    ['SUMMARY:Odd', 'DTSTART;TZID=Eastern Standard Time:20261222T090000', 'RRULE:FREQ=HOURLY'],
  ));
  assert.equal(warnings.length, 2);
  assert.deepEqual(prune(events, dayNumber(2026, 12, 22)).map((e) => e.title), ['Odd']);
  assert.throws(() => parseIcs('hello'), /not an iCalendar/);
});

test('layout hides finished events, marks the current one, pages and fits the screen', () => {
  const { events } = parseIcs(calendar(...Array.from({ length: 9 }, (_, i) => [
    `SUMMARY:Meeting ${i} ${'very long title '.repeat(10)}`,
    `DTSTART:20261222T${String(8 + i).padStart(2, '0')}0000`, 'DURATION:PT30M',
  ])));
  const now = new Date(2026, 11, 22, 9, 10).getTime();
  const screen = layout({ events, now });
  assert.equal(screen.pages, 2);
  assert.ok(screen.operations.length <= 16);
  assert.match(screen.operations[1].text, /^09:00-09:30 {3}Meeting 1 .*\.\.\.$/);
  assert.equal(screen.operations[1].border, 2);
  assert.match(screen.operations.at(-1).text, /^Next in 50 min/);
  assert.equal(layout({ events, now, page: 2 }).page, 0);
  assert.ok(screen.operations.every((o) => o.y + o.height <= 350 && o.x + o.width <= 600));
});
