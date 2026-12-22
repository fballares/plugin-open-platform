import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { decodeRawLz4 } from '../../packages/device-renderer/src/index.js';
import { lz4CompressBlock } from '../../examples/parking-status/lz4.js';
import { checkAddress, freshness, packGray4, parseStatus } from '../../examples/parking-status/parking.js';

const car = { spot: 'garage-left', type: 'truck', name: ' Blue ', known: true };
const reply = (cars) => ({ version: 1, checked: '2026-12-22T18:42:00Z', cars });

test('accepts the example in the data spec', async () => {
  const spec = await readFile(new URL('../../examples/parking-status/DATA_SPEC.md', import.meta.url), 'utf8');
  const status = parseStatus(JSON.parse(spec.match(/```json\n([\s\S]*?)```/)[1]));
  assert.equal(status.cars.length, 3);
});

test('rejects replies that could show a wrong driveway', () => {
  assert.equal(parseStatus(reply([car])).cars[0].name, 'Blue');
  assert.equal(parseStatus(reply([{ ...car, type: 'boat' }])).cars[0].type, 'car');
  assert.throws(() => parseStatus({ version: 1, cars: [] }), /checked/);
  assert.throws(() => parseStatus(reply([car, car])), /Two vehicles/);
  assert.throws(() => parseStatus(reply([{ ...car, spot: 'lawn' }])), /parking spot/);
  assert.throws(() => parseStatus(reply([{ ...car, known: 'yes' }])), /known/);
  assert.throws(() => checkAddress('http://example.com/a'), /https/);
});

test('marks old results', () => {
  const now = Date.parse('2026-12-22T19:00:00Z');
  assert.equal(freshness(now - 9 * 60000, now).stale, false);
  assert.match(freshness(now - 11 * 60000, now).text, /^OLD: /);
});

test('packs pixels and compresses them so the device can read them back', () => {
  assert.deepEqual([...packGray4([0, 255, 0, 255, 0, 17, 0, 255], 2, 1)], [0xf1]);
  const tile = new Uint8Array(52500).map((_, i) => (i % 300 < 40 ? 0xbb : 0));
  assert.deepEqual(decodeRawLz4(lz4CompressBlock(tile), tile.length), tile);
});
