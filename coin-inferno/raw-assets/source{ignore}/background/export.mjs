import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const source = import.meta.dirname;
const output = join(source, '../../game{m}/spine/main-game/base');
const size = 1254;
const pageSize = 1536;
const duration = 8;

// Keep a gutter between regions for linear filtering. The three effects share
// one transparent source sheet, with a 627 px quadrant per effect.
const regions = {
  cavern: { left: 2, top: 2, width: size, height: size },
  glow: { left: 1260, top: 2, width: 256, height: 256 },
  smoke: { left: 1260, top: 262, width: 256, height: 256 },
  spark: { left: 1260, top: 522, width: 64, height: 64 },
};
const sheet = sharp(join(source, 'effects.png'));
const layers = [];
const atlas = ['base.png', 'size:1536,1536', 'filter:Linear,Linear', 'pma:false'];
for (const [name, region] of Object.entries(regions)) {
  const { left, top, width, height } = region;
  const image = name === 'cavern'
    ? sharp(join(source, 'base.png'))
    : sheet.clone().extract({
        left: name === 'glow' ? 0 : 627,
        top: name === 'spark' ? 627 : 0,
        width: 627, height: 627,
      });
  layers.push({ left, top, input: await image.resize(width, height).png().toBuffer() });
  atlas.push(name, `bounds:${left},${top},${width},${height}`);
}
await sharp({ create: { width: pageSize, height: pageSize, channels: 4, background: '#00000000' } })
  .composite(layers).png().toFile(output + '.png');
await writeFile(output + '.atlas', atlas.join('\n') + '\n');

const bones = [{ name: 'root' }];
const slots = [];
const attachments = {};
const idle = { bones: {}, slots: {} };
const round = value => Math.round(value * 1000) / 1000;

// Artwork coordinates start at the top left. Spine uses a centred, Y-up origin.
function layer(name, region, x, y, width, height, blend = 'normal') {
  bones.push({ name, parent: 'root', x: x - size / 2, y: size / 2 - y });
  slots.push({ name, bone: name, attachment: region, blend });
  attachments[name] = { [region]: { width, height } };
}

layer('cavern', 'cavern', size / 2, size / 2, size, size);
const fires = [
  ['upper-left', 426, 276, 1], ['upper-right', 828, 276, 1],
  ['outer-left', 72, 540, 1.2], ['outer-right', 1182, 540, 1.2],
  ['rear-left', 286, 598, 0.4], ['rear-right', 964, 598, 0.4],
];

// Keep normal slots together, followed by one additive batch for all light effects.
for (const [index, [name, x, y, scale]] of fires.entries()) {
  const smoke = name + '-smoke';
  layer(smoke, 'smoke', x, y - 60 * scale, 150 * scale, 206 * scale);
  const drift = [];
  const opacity = [];
  for (let frame = 0; frame <= 16; frame++) {
    const time = frame / 2;
    const phase = (frame % 16) * Math.PI / 8 + index * 1.7;
    drift.push({ time, x: round(18 * scale * Math.sin(phase)), y: round(34 * scale * Math.cos(phase)) });
    opacity.push({ time, value: round(0.13 - 0.09 * Math.cos(phase)) });
  }
  idle.bones[smoke] = { translate: drift };
  idle.slots[smoke] = { alpha: opacity };
}

const pulse = [0.18, 0.33, 0.22, 0.45, 0.31, 0.16, 0.27, 0.2, 0.37, 0.23, 0.32, 0.21];
for (const [index, [name, x, y, scale]] of fires.entries()) {
  const glow = name + '-glow';
  layer(glow, 'glow', x, y, 184 * scale, 160 * scale, 'additive');
  idle.slots[glow] = { alpha: Array.from({ length: 25 }, (_, frame) => ({
    time: round(frame / 3), value: pulse[(frame + index * 5) % pulse.length],
  })) };
}

for (const [index, [name, x, y, scale]] of fires.entries()) {
  // A spark resets its position only while fully transparent.
  for (let i = 0; i < 5; i++) {
    const spark = name + '-spark-' + i;
    const start = (i * 1.5 + index * 0.37) % 6;
    const lifetime = 1.2 + ((i + index) % 3) * 0.35;
    const rise = (95 + 22 * i) * scale;
    const wind = (i - 2) * 14 * scale;
    const radius = (15 + (i % 3) * 4) * scale;
    layer(spark, 'spark', x + (i - 2) * 9 * scale, y, radius, radius, 'additive');
    bones.at(-1).rotation = 135 + wind * 0.4;
    idle.bones[spark] = { translate: [
      { time: round(start), x: 0, y: 0 },
      { time: round(start + lifetime * 0.5), x: round(wind * 0.3), y: round(rise * 0.6) },
      { time: round(start + lifetime), x: round(wind), y: round(rise) },
    ] };
    idle.slots[spark] = { alpha: [
      { time: 0, value: 0 },
      { time: round(start + 0.14), value: 0.95 },
      { time: round(start + lifetime * 0.65), value: 0.68 },
      { time: round(start + lifetime), value: 0 },
    ] };
    if (start > 0) idle.slots[spark].alpha.splice(1, 0, { time: round(start), value: 0 });
  }
}
// Long flights across the cavern, separate from the short sparks at each fire.
// Each side has its own timing. The inner paths stay in the portrait crop.
const flights = [
  // x from edge, start Y, rise, sideways drift, start time, lifetime, size
  [42, 870, 670, 58, 0.1, 1.65, 62],
  [190, 900, 570, -76, 0.7, 2.2, 36],
  [294, 785, 540, 72, 1.4, 1.9, 44],
  [112, 730, 510, -45, 2.1, 1.55, 74],
  [235, 840, 620, 32, 2.85, 2.4, 30],
  [66, 810, 475, 62, 3.6, 1.8, 41],
  [320, 920, 690, -52, 4.1, 2.15, 54],
  [155, 790, 530, 60, 4.85, 1.7, 38],
  [22, 855, 565, 34, 5.7, 1.8, 70],
  [270, 760, 580, -38, 6.2, 1.65, 40],
  [398, 960, 820, 32, 0.35, 2.35, 48],
  [493, 890, 660, -55, 1.65, 1.9, 30],
  [431, 1020, 790, 66, 3.05, 2.15, 59],
  [520, 965, 830, -72, 4.25, 2.5, 37],
  [385, 900, 675, 46, 5.75, 2.1, 47],
  [462, 930, 760, -68, 0.9, 1.65, 42],
  [365, 960, 820, 51, 2.65, 1.8, 36],
  [552, 875, 720, -42, 4.65, 1.95, 50],
];
for (const side of ['left', 'right']) {
  const direction = side === 'left' ? 1 : -1;
  for (const [index, [edge, y, rise, drift, delay, lifetime, width]] of flights.entries()) {
    const name = `flight-${side}-${index}`;
    const x = side === 'left' ? edge : size - edge;
    const start = side === 'left' ? delay : duration - delay - lifetime;
    const wind = direction * drift;
    layer(name, 'spark', x, y, width * 1.25, width * 0.82, 'additive');
    // The sprite's tail points up-right in the atlas. Aim it opposite the flight.
    bones.at(-1).rotation = -135 - Math.atan2(wind, rise) * 180 / Math.PI;
    const translate = [];
    const alpha = [];
    for (const [progress, opacity] of [[0, 0], [0.1, 0.85], [0.4, 1], [0.7, 0.78], [1, 0]]) {
      const time = round(start + lifetime * progress);
      translate.push({
        time,
        x: round(wind * progress + direction * 18 * Math.sin(progress * Math.PI)),
        y: round(rise * progress),
      });
      alpha.push({ time, value: opacity });
    }
    // Keep the particle invisible until its first flight key.
    alpha.unshift({ time: 0, value: 0 });
    idle.bones[name] = { translate };
    idle.slots[name] = { alpha };
  }
}

const skeleton = {
  skeleton: { spine: '4.2.43', x: -size / 2, y: -size / 2, width: size, height: size },
  bones, slots, skins: [{ name: 'default', attachments }], animations: { idle },
};
await writeFile(output + '.json', JSON.stringify(skeleton, null, 2) + '\n');
