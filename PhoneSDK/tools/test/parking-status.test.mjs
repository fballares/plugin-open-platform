import assert from 'node:assert/strict';
import test from 'node:test';

import { checkAddress, freshness, parseStatus, screen } from '../../examples/parking-status/parking.js';

test('accepts a valid status and rejects incomplete ones', () => {
  const ok = parseStatus({ lines: [' Blue Civic '], checked: '2026-12-22T18:42:00Z' });
  assert.deepEqual(ok.lines, ['Blue Civic']);
  assert.throws(() => parseStatus({ lines: ['x'] }), /checked/);
  assert.throws(() => parseStatus({ lines: 'x', checked: '2026-12-22T18:42:00Z' }), /lines/);
  assert.throws(() => checkAddress('http://example.com/a'), /https/);
});

test('marks old results and fits the screen', () => {
  const now = Date.parse('2026-12-22T19:00:00Z');
  assert.match(freshness(now - 60000, now), /^Cameras checked .*1 min ago/);
  assert.match(freshness(now - 11 * 60000, now), /^OLD: /);
  const operations = screen(Array.from({ length: 9 }, (_, i) => `Car ${i} ${'long '.repeat(30)}`), 'footer');
  assert.equal(operations.length, 7);
  assert.equal(operations.at(-2).text, '+ 5 more');
  assert.ok(operations.every((o) => o.y + o.height <= 350 && [...o.text].length <= 54));
});
