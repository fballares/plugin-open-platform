// Pure logic: reading the status document (see DATA_SPEC.md) and packing the picture.
export const STALE_MINUTES = 10;
export const SPOTS = ['street-left', 'street-right', 'garage-left', 'garage-right'];
export const TYPES = ['car', 'suv', 'truck', 'van'];

export function parseStatus(body) {
  if (body?.version !== 1) throw new Error('Reply must contain "version": 1');
  const checked = Date.parse(body.checked);
  if (typeof body.checked !== 'string' || Number.isNaN(checked)) {
    throw new Error('Reply needs "checked", an ISO 8601 time');
  }
  if (!Array.isArray(body.cars)) throw new Error('Reply needs "cars", a list');
  const taken = new Set();
  const cars = body.cars.map((car) => {
    if (!SPOTS.includes(car?.spot)) throw new Error(`Unknown parking spot: ${car?.spot}`);
    if (taken.has(car.spot)) throw new Error(`Two vehicles in ${car.spot}`);
    taken.add(car.spot);
    const name = typeof car.name === 'string' ? car.name.trim() : '';
    if (!name) throw new Error('Every vehicle needs a "name"');
    if (typeof car.known !== 'boolean') throw new Error('Every vehicle needs "known": true or false');
    const since = Date.parse(car.since);
    return {
      spot: car.spot,
      type: TYPES.includes(car.type) ? car.type : 'car',
      name,
      known: car.known,
      since: Number.isNaN(since) ? null : since,
    };
  });
  return { checked, cars };
}

export function checkAddress(address) {
  const url = new URL(address);
  if (url.protocol !== 'https:') throw new Error('The address must start with https://');
  return url.href;
}

export const clock = (time) => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function freshness(checked, now) {
  const minutes = Math.max(0, Math.floor((now - checked) / 60000));
  const age = minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
  const stale = minutes >= STALE_MINUTES;
  return { stale, text: `${stale ? 'OLD: ' : ''}Cameras checked ${clock(checked)} (${age})` };
}

export function summary({ cars }) {
  if (!cars.length) return 'Driveway is empty';
  return cars.map((c) => `${c.spot}: ${c.name}${c.known ? '' : ' (unknown)'}`).join(', ');
}

/** Canvas RGBA pixels to the glasses' 4-bit gray, using the green channel. */
export function packGray4(rgba, width, height) {
  const packed = new Uint8Array((width / 2) * height);
  for (let i = 0; i < width * height; i += 2) {
    packed[i / 2] = (Math.round(rgba[i * 4 + 1] / 17) << 4) | Math.round(rgba[i * 4 + 5] / 17);
  }
  return packed;
}
