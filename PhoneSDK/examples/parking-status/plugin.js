import { createGMPlugin } from './vendor/gm-plugin-web-sdk.esm.js';
import { checkAddress, freshness, parseStatus, screen } from './parking.js';

const STORAGE_KEY = 'com.fballares.parking-status.settings';
const CLEAR_AFTER_MS = 30000;
const gm = createGMPlugin();
const $ = (id) => document.getElementById(id);
const status = $('status');
let settings = null;
let checking = false;
let clearTimer = null;
let revision = 0; // a newer screen or a clear cancels an older reply

async function show(lines, footer) {
  clearTimeout(clearTimer);
  await gm.display.createPage();
  await gm.display.rebuildPage(screen(lines, footer));
}

async function clear() {
  revision += 1;
  clearTimeout(clearTimer);
  await gm.display.closePage();
}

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
    await show(['Checking...']);
    let lines;
    let footer = '';
    try {
      const result = await fetchStatus();
      lines = result.lines.length ? result.lines : ['No cars parked'];
      footer = freshness(result.checked, Date.now());
      status.textContent = `${lines.join(', ')}. ${footer}`;
    } catch (error) {
      // Never leave an old result on screen when the new check failed.
      lines = ['Could not get parking status', error.message];
      status.textContent = lines.join(': ');
    }
    if (mine !== revision) return;
    await show(lines, footer);
    clearTimer = setTimeout(() => void clear().catch(report), CLEAR_AFTER_MS);
  } catch (error) {
    report(error);
  } finally {
    checking = false;
  }
}

function report(error) {
  status.textContent = `${error.code || 'ERROR'}: ${error.message || String(error)}`;
}

$('check').addEventListener('click', () => void check());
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
