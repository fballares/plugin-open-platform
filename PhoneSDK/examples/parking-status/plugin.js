import { createGMPlugin } from './vendor/gm-plugin-web-sdk.esm.js';
import { checkAddress, freshness, packGray4, parseStatus, summary } from './parking.js';
import { drawMessage, drawStatus, HEIGHT, WIDTH } from './draw.js';
import { lz4CompressBlock } from './lz4.js';

const STORAGE_KEY = 'com.fballares.parking-status.settings';
const CLEAR_AFTER_MS = 30000;
const gm = createGMPlugin();
const $ = (id) => document.getElementById(id);
const status = $('status');
let settings = null;
let checking = false;
let clearTimer = null;
let revision = 0; // a newer screen or a clear cancels an older reply
let atomic = false;
let compressed = true;
let queue = Promise.resolve(); // one display operation at a time
const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const TILE_ROWS = 175;

const serialize = (task) => (queue = queue.catch(() => {}).then(task));
const base64 = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
};
const unsupported = (error) => ['METHOD_NOT_FOUND', 'CAPABILITY_UNAVAILABLE'].includes(error.code);

// Sends the canvas as two tiles: atomically when the host can, else one at a time.
async function sendPicture() {
  const frame = packGray4(ctx.getImageData(0, 0, WIDTH, HEIGHT).data, WIDTH, HEIGHT);
  const tiles = [0, TILE_ROWS].map((y) => {
    const pixels = frame.slice(y * (WIDTH / 2), (y + TILE_ROWS) * (WIDTH / 2));
    return { pixels, geometry: { x: 0, y, width: WIDTH, height: TILE_ROWS, stride: WIDTH / 2 } };
  });
  const packed = ({ pixels, geometry }) => ({ ...geometry, decodedSize: pixels.length, dataBase64: base64(lz4CompressBlock(pixels)) });
  await gm.display.createPage();
  if (atomic && compressed) {
    try {
      const frameId = (Date.now() >>> 0) || 1;
      await gm.display.beginFrame({ frameId, tileCount: tiles.length });
      for (const [tileIndex, tile] of tiles.entries()) {
        await gm.display.updateFrameImageLz4({ frameId, tileIndex, ...packed(tile) });
      }
      return;
    } catch (error) {
      if (!unsupported(error)) throw error;
      atomic = false;
    }
  }
  for (const tile of tiles) {
    if (compressed) {
      try {
        await gm.display.updateImageLz4(packed(tile));
        continue;
      } catch (error) {
        if (!unsupported(error)) throw error;
        compressed = false;
      }
    }
    await gm.display.updateImage({ ...tile.geometry, dataBase64: base64(tile.pixels) });
  }
}

function show(draw) {
  clearTimeout(clearTimer);
  return serialize(() => {
    draw();
    return sendPicture();
  });
}

async function clear() {
  revision += 1;
  clearTimeout(clearTimer);
  await serialize(() => gm.display.closePage());
}

const clearLater = () => {
  clearTimer = setTimeout(() => void clear().catch(report), CLEAR_AFTER_MS);
};

async function fetchStatus() {
  if (!settings) throw new Error('Set the status address on your phone');
  const response = await fetch(settings.address, {
    cache: 'no-store',
    headers: settings.key ? { Authorization: `Bearer ${settings.key}` } : {},
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Website answered ${response.status}`);
  return parseStatus(await response.json());
}

async function check() {
  if (checking) return;
  checking = true;
  const mine = (revision += 1);
  try {
    await show(() => drawMessage(ctx, 'Checking driveway...'));
    let draw;
    try {
      const result = await fetchStatus();
      draw = () => drawStatus(ctx, result, Date.now());
      status.textContent = `${summary(result)}. ${freshness(result.checked, Date.now()).text}`;
    } catch (error) {
      // Never leave an old result on screen when the new check failed.
      draw = () => drawMessage(ctx, 'Could not get parking status', error.message);
      status.textContent = `Could not get parking status: ${error.message}`;
    }
    if (mine !== revision) return;
    await show(draw);
    clearLater();
  } catch (error) {
    report(error);
  } finally {
    checking = false;
  }
}

async function showSample() {
  const now = Date.now();
  const at = (minutes) => new Date(now - minutes * 60000).toISOString();
  const sample = parseStatus({ version: 1, checked: at(1), cars: [
    { spot: 'street-left', type: 'van', name: 'Delivery van', known: true, since: at(20) },
    { spot: 'street-right', type: 'truck', name: 'Grey pickup', known: false, since: at(6) },
    { spot: 'garage-left', type: 'car', name: 'Blue Civic', known: true, since: at(95) },
  ] });
  revision += 1;
  await show(() => drawStatus(ctx, sample, now, 'SAMPLE DATA - not your driveway'));
  status.textContent = 'Sample shown on the glasses.';
  clearLater();
}

function report(error) {
  status.textContent = `${error.code || 'ERROR'}: ${error.message || String(error)}`;
}

$('check').addEventListener('click', () => void check());
$('sample').addEventListener('click', () => void showSample().catch(report));
$('settings').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const next = { address: checkAddress($('address').value), key: $('key').value.trim() };
    await gm.storage.set(STORAGE_KEY, next);
    settings = next;
    status.textContent = 'Saved.';
  } catch (error) {
    report(error);
  }
});

async function start() {
  try {
    await gm.ready();
    const capabilities = await gm.runtime.getCapabilities();
    atomic = capabilities.display?.includes('atomic-framed-lz4') === true;
    const saved = (await gm.storage.get(STORAGE_KEY)).value;
    if (saved?.address) {
      settings = saved;
      $('address').value = saved.address;
      $('key').value = saved.key ?? '';
    }
    gm.device.onButton(({ action }) => {
      if (action === 'single') void check();
      else if (action === 'double') void clear().catch(report);
    });
    await gm.device.subscribeEvents(['button']);
    for (const button of document.querySelectorAll('button')) button.disabled = false;
    status.textContent = settings ? 'Ready. Click the glasses button to check.' : 'Enter your status address.';
  } catch (error) {
    report(error);
  }
}

window.addEventListener('pagehide', () => {
  clearTimeout(clearTimer);
  gm.close();
});
void start();
