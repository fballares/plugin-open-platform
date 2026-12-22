import { createGMPlugin } from './vendor/gm-plugin-web-sdk.esm.js';
import { clock, dayLabel, dayNumber, eventsOnDay, layout, localDay, parseIcs, prune, timeLabel } from './agenda.js';

const STORAGE_KEY = 'com.fballares.daily-agenda.events';
const gm = createGMPlugin();
const $ = (id) => document.getElementById(id);
const status = $('status');
const measureContext = document.createElement('canvas').getContext('2d');
measureContext.font = '17px system-ui, sans-serif';
const measure = (text) => measureContext.measureText(text).width;

let data = { manual: [], imported: [] };
let offset = 0;
let page = 0;
let ready = false;
let pageCreated = false;
let shown = '';
let sending = false;

const allEvents = () => [...data.manual, ...data.imported];
const describe = (error) => `${error.code || 'ERROR'}: ${error.message || String(error)}`;

function renderPhone() {
  const day = localDay(Date.now()) + offset;
  $('heading').textContent = `${dayLabel(day)}${offset === 0 ? ' (today)' : ''}`;
  const rows = eventsOnDay(allEvents(), day).map((item) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = `${timeLabel(item, day)}  ${item.title}`;
    row.append(label);
    if (data.manual.includes(item.event)) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => perform(() => save({
        ...data, manual: data.manual.filter((e) => e !== item.event),
      })));
      row.append(remove);
    }
    return row;
  });
  if (!rows.length) rows.push(Object.assign(document.createElement('li'), { textContent: 'Nothing scheduled' }));
  $('list').replaceChildren(...rows);
}

// Sends only when the screen content changed; a change made during a send is sent after it.
async function renderGlasses(force = false) {
  if (force) shown = '';
  if (!ready || sending) return;
  sending = true;
  try {
    for (;;) {
      const screen = layout({ events: allEvents(), now: Date.now(), offset, page, measure });
      page = screen.page;
      $('page').disabled = screen.pages < 2;
      const signature = JSON.stringify(screen.operations);
      if (signature === shown) break;
      if (!pageCreated) {
        await gm.display.createPage();
        pageCreated = true;
      }
      await gm.display.rebuildPage(screen.operations);
      shown = signature;
      $('glasses').textContent = `Sent to glasses at ${clock(Date.now())}.`;
    }
  } catch (error) {
    pageCreated = false;
    shown = '';
    $('glasses').textContent = `Glasses not updated. ${describe(error)}`;
  } finally {
    sending = false;
  }
}

function refresh() {
  renderPhone();
  void renderGlasses();
}

async function save(next) {
  await gm.storage.set(STORAGE_KEY, next);
  data = next;
  refresh();
}

async function perform(action) {
  try {
    await action();
  } catch (error) {
    status.textContent = describe(error);
  }
}

function move(days) {
  offset = days;
  page = 0;
  refresh();
}

function nextPage() {
  page += 1;
  void renderGlasses();
}

async function importFile() {
  const picked = await gm.files.pick({ extensions: ['ics'] });
  const file = picked.files[0];
  if (!file) return;
  try {
    const opened = await gm.files.openRead(file.fileId);
    const { events, warnings } = parseIcs(await new Response(opened.stream).text());
    const imported = prune(events, localDay(Date.now()));
    await save({ ...data, imported });
    status.textContent = [`Imported ${imported.length} current or upcoming event(s).`, ...warnings].join(' ');
  } finally {
    await gm.files.delete(file.fileId);
  }
}

function addEvent() {
  const title = $('title').value.trim();
  const [year, month, date] = $('date').value.split('-').map(Number);
  if (!title || !year) throw new Error('Enter a title and a date.');
  const minutes = (value) => (value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : null);
  const from = minutes($('start').value);
  const to = minutes($('end').value);
  if (from === null && to !== null) throw new Error('Enter a start time, or clear the end time.');
  if (to !== null && to < from) throw new Error('The end time is before the start time.');
  const event = {
    title,
    start: { day: dayNumber(year, month, date), minutes: from ?? 0, zone: '', allDay: from === null },
    duration: from === null ? 86400000 : to === null ? 0 : (to - from) * 60000,
  };
  return save({ ...data, manual: [...data.manual, event] }).then(() => { $('title').value = ''; });
}

$('previous').addEventListener('click', () => move(offset - 1));
$('next').addEventListener('click', () => move(offset + 1));
$('today').addEventListener('click', () => move(0));
$('page').addEventListener('click', nextPage);
$('import').addEventListener('click', () => perform(importFile));
$('clear').addEventListener('click', () => perform(() => save({ ...data, imported: [] })));
$('add').addEventListener('submit', (event) => {
  event.preventDefault();
  void perform(addEvent);
});

async function listenToGlasses() {
  gm.device.onButton(({ action }) => {
    if (action === 'single') nextPage();
    else if (action === 'double') move(offset === 0 ? 1 : 0);
  });
  gm.device.onGesture(({ gesture, active }) => {
    if (active && gesture === 'left') move(offset - 1);
    else if (active && gesture === 'right') move(offset + 1);
  });
  try {
    await gm.device.subscribeEvents(['button', 'imuGesture']);
  } catch (error) {
    status.textContent = `Glasses controls unavailable; use the buttons here. ${describe(error)}`;
  }
}

let timer = null;
async function start() {
  try {
    await gm.ready();
    const saved = (await gm.storage.get(STORAGE_KEY)).value;
    if (Array.isArray(saved?.manual) && Array.isArray(saved?.imported)) data = saved;
    ready = true;
    const now = new Date();
    $('date').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    for (const button of document.querySelectorAll('button')) button.disabled = false;
    status.textContent = 'Connected.';
    await listenToGlasses();
    refresh();
    timer = setInterval(refresh, 15000);
  } catch (error) {
    status.textContent = `${describe(error)}. Check the host and permissions, then reload.`;
  }
}

// After a suspension the glasses may have been cleared, so send the screen again.
gm.on('runtime.lifecycleChanged', ({ state }) => {
  if (state === 'running') { pageCreated = false; void renderGlasses(true); }
});
window.addEventListener('pagehide', () => {
  ready = false;
  clearInterval(timer);
  gm.close();
});
void start();
