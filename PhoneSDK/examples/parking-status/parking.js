// Pure logic: reading the status document and laying out the glasses screen.
export const STALE_MINUTES = 10;
const MAX_LINES = 5;

export function parseStatus(body) {
  const lines = body?.lines;
  if (!Array.isArray(lines) || !lines.every((l) => typeof l === 'string' && l.trim())) {
    throw new Error('Reply must contain "lines", a list of text');
  }
  const checked = typeof body.checked === 'string' ? Date.parse(body.checked) : NaN;
  if (Number.isNaN(checked)) throw new Error('Reply must contain "checked", an ISO 8601 time');
  return { lines: lines.map((l) => l.trim()), checked };
}

export function checkAddress(address) {
  const url = new URL(address);
  if (url.protocol !== 'https:') throw new Error('The address must start with https://');
  return url.href;
}

export function freshness(checked, now) {
  const minutes = Math.max(0, Math.floor((now - checked) / 60000));
  const time = new Date(checked).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const age = minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
  return `${minutes >= STALE_MINUTES ? 'OLD: ' : ''}Cameras checked ${time} (${age})`;
}

export function fit(text, max = 54) {
  const chars = [...text];
  return chars.length <= max ? text : `${chars.slice(0, max - 3).join('').trimEnd()}...`;
}

/** Text elements for one 600x350 screen: a title, up to five lines and a footer. */
export function screen(lines, footer = '') {
  const element = (id, y, text, border = 0) => ({
    type: 'text', id, x: 12, y, width: 576, height: 36, border, radius: 8, text: fit(text),
  });
  const shown = lines.length > MAX_LINES
    ? [...lines.slice(0, MAX_LINES - 1), `+ ${lines.length - MAX_LINES + 1} more`]
    : lines;
  const operations = [element(1, 6, 'Driveway parking', 1)];
  shown.forEach((line, i) => operations.push(element(2 + i, 56 + i * 46, line)));
  if (footer) operations.push(element(8, 308, footer));
  return operations;
}
