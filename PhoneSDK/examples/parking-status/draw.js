// Draws the 600x350 glasses screen. Green intensity becomes display brightness.
import { clock, freshness } from './parking.js';

export const WIDTH = 600;
export const HEIGHT = 350;
const CELLS = { 'street-left': [10, 46], 'street-right': [304, 46], 'garage-left': [10, 180], 'garage-right': [304, 180] };
// Side views facing right: outline, windows and wheel centres.
const SHAPES = {
  car: { body: 'M6 54 L6 40 Q8 34 26 32 L48 14 Q52 11 60 11 L96 11 Q104 11 110 16 L128 31 Q152 34 155 42 L155 54 Z', windows: ['M36 31 L53 16 L74 16 L74 31 Z', 'M80 16 L100 16 L117 31 L80 31 Z'], wheels: [36, 124] },
  suv: { body: 'M6 54 L6 16 Q8 8 18 8 L98 8 Q106 8 112 14 L126 30 Q153 33 155 42 L155 54 Z', windows: ['M14 15 L40 15 L40 30 L14 30 Z', 'M46 15 L70 15 L70 30 L46 30 Z', 'M76 15 L100 15 L115 30 L76 30 Z'], wheels: [36, 124] },
  truck: { body: 'M4 54 L4 30 L72 30 L72 12 Q74 7 82 7 L108 7 Q114 7 118 12 L130 28 Q154 31 156 39 L156 54 Z', windows: ['M79 13 L96 13 L96 28 L79 28 Z', 'M101 13 L110 13 L121 28 L101 28 Z'], wheels: [32, 126], bed: 'M8 36 L68 36' },
  van: { body: 'M6 54 L6 9 Q7 4 14 4 L112 4 Q120 4 126 12 L142 30 Q155 33 156 42 L156 54 Z', windows: ['M108 11 L118 11 L133 29 L108 29 Z', 'M80 11 L102 11 L102 29 L80 29 Z'], wheels: [36, 126] },
};
const green = (level) => `rgb(0,${level},0)`;

function write(ctx, value, x, y, { size = 18, align = 'left', weight = 500, width = 580 } = {}) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = green(255);
  ctx.textAlign = align;
  let shown = value;
  for (const chars = [...value]; chars.length && ctx.measureText(shown).width > width;) {
    chars.pop();
    shown = `${chars.join('').trimEnd()}...`;
  }
  ctx.fillText(shown, x, y);
}

function box(ctx, x, y, level, lineWidth, dash = []) {
  ctx.strokeStyle = green(level);
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.roundRect(x, y, 286, 126, 10);
  ctx.stroke();
  ctx.setLineDash([]);
}

function vehicle(ctx, { type, known }, x, y) {
  const shape = SHAPES[type];
  const body = new Path2D(shape.body);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.82, 0.82);
  if (known) {
    ctx.fillStyle = green(187);
    ctx.fill(body);
    ctx.fillStyle = '#000';
    for (const w of shape.windows) ctx.fill(new Path2D(w));
    if (shape.bed) { ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke(new Path2D(shape.bed)); }
  } else {
    ctx.strokeStyle = green(255);
    ctx.lineWidth = 3;
    ctx.stroke(body);
    for (const w of shape.windows) ctx.stroke(new Path2D(w));
  }
  for (const wheel of shape.wheels) {
    ctx.beginPath();
    ctx.arc(wheel, 54, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.strokeStyle = green(255);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wheel, 54, 3, 0, Math.PI * 2);
    ctx.fillStyle = green(255);
    ctx.fill();
  }
  if (!known) write(ctx, '?', 80, 50, { size: 26, align: 'center', weight: 700 });
  ctx.restore();
}

function blank(ctx) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

/** A short message, such as progress or an error. */
export function drawMessage(ctx, title, detail = '') {
  blank(ctx);
  write(ctx, title, 300, 165, { size: 26, align: 'center', weight: 700 });
  write(ctx, detail, 300, 205, { align: 'center' });
}

export function drawStatus(ctx, { cars, checked }, now, note = '') {
  blank(ctx);
  const unknown = cars.filter((c) => !c.known).length;
  write(ctx, 'DRIVEWAY', 14, 30, { size: 22, weight: 700 });
  write(ctx, 'STREET', 300, 30, { size: 15, align: 'center' });
  write(ctx, `${cars.length} of 4${unknown ? `  ·  ${unknown} UNKNOWN` : ''}`, 586, 30,
    { size: unknown ? 18 : 22, align: 'right', weight: 700, width: 240 });
  for (const [spot, [x, y]] of Object.entries(CELLS)) {
    const car = cars.find((c) => c.spot === spot);
    if (!car) {
      box(ctx, x, y, 102, 1, [6, 6]);
      write(ctx, 'empty', x + 143, y + 69, { align: 'center' });
      continue;
    }
    box(ctx, x, y, car.known ? 102 : 255, car.known ? 1 : 3);
    vehicle(ctx, car, x + 8, y + 32);
    write(ctx, car.name, x + 212, y + (car.since ? 58 : 69), { size: 17, align: 'center', weight: 700, width: 136 });
    if (car.since) write(ctx, `since ${clock(car.since)}`, x + 212, y + 82, { size: 15, align: 'center', width: 136 });
  }
  const age = freshness(checked, now);
  write(ctx, note || age.text, 14, 336, { size: 15, weight: age.stale ? 700 : 500, width: 400 });
  write(ctx, 'GARAGE (camera)', 586, 336, { size: 15, align: 'right' });
}
