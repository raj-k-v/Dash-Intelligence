// SVG drawing adapted from the Type Garden source shared by Akshat Agarwal.
const tau = 2 * Math.PI;
const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const coordinates = point => point.map(value => Math.round(value * 100) / 100).join(' ');
const sample = (count, pointAt) => Array.from({ length: count + 1 }, (_, i) => pointAt(i / count));

function smoothPath(points, closed = false) {
  const last = points.length - 1;
  const start = closed ? midpoint(points[last], points[0]) : points[0];
  const controls = closed ? points : points.slice(1, last);
  const curves = controls.map((point, index) => {
    const next = points[(index + (closed ? 1 : 2)) % points.length];
    return `Q${coordinates(point)} ${coordinates(midpoint(point, next))}`;
  });
  return `M${coordinates(start)}${curves.join('')}${closed ? 'Z' : `L${coordinates(points[last])}`}`;
}

export function leafGeometry(bend) {
  const length = 22;
  const axis = u => [u * length, Math.sin(Math.PI * u) * bend * .15 * length];
  const width = u => length * .18 * Math.sin(Math.PI * u ** .8);
  const side = sign => sample(12, u => [u * length, axis(u)[1] + sign * width(u)]).slice(1, -1);
  const base = axis(0);
  const tip = axis(1);
  return {
    blade: smoothPath([base, ...side(1), tip, tip, ...side(-1).reverse(), base], true),
    vein: smoothPath(sample(8, u => axis(.08 + .72 * u))),
  };
}

// Petal positions, radii, and tilt in bloom-radius units, ordered back to front.
const rosePetals = [
  [0, -.36, .56, .54, 0],
  [-.5, -.06, .6, .6, -.35],
  [.52, -.06, .6, .6, .35],
  [-.42, .3, .62, .48, .2],
  [.47, .3, .62, .48, -.2],
  [.05, .42, .56, .38, 0],
];

export function roseGeometry(x, y, size) {
  const radius = 20;
  const phase = (x * .137 + y * .313) % tau;
  const secondPhase = (x * .291 + y * .127) % tau;
  const visibleRadius = radius * size;
  const petals = rosePetals.map(([cx, cy, rx, ry, tilt], index) => {
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const pointAt = angle => {
      const ripple = 1 + .08 * Math.sin(3 * angle + phase + index) + .04 * Math.sin(5 * angle + secondPhase);
      const px = Math.cos(angle) * rx * ripple;
      const py = Math.sin(angle) * ry * ripple;
      return [(cx + px * cos - py * sin) * radius, (cy + px * sin + py * cos) * radius];
    };
    return {
      shape: smoothPath(sample(26, u => pointAt(u * tau)).slice(0, -1), true),
      fold: visibleRadius >= 12 && (index === 3 || index === 4)
        ? smoothPath(sample(14, u => pointAt(Math.PI * (1.18 + .64 * u)))) : null,
    };
  });
  const turns = (visibleRadius < 20 ? 1.3 : 1.65) + (visibleRadius >= 20 ? secondPhase * .1 : 0);
  const spiral = smoothPath(sample(48, u => {
    const angle = phase + u * turns * tau;
    const distance = radius * (.08 + .57 * u);
    return [Math.cos(angle) * distance * 1.05, Math.sin(angle) * distance * .72 - .12 * radius];
  }));
  const lip = visibleRadius >= 14 ? smoothPath(sample(24, u => [
    (-.72 + 1.5 * u) * radius,
    (.36 + .16 * Math.abs(Math.sin(u * Math.PI * 3))) * radius,
  ])) : null;
  return { petals, spiral, lip };
}

function wingOutline(cx, cy, rx, ry, tilt) {
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return smoothPath(sample(22, u => {
    const angle = u * tau;
    const ripple = 1 + .08 * Math.sin(angle * 3);
    const x = Math.cos(angle) * rx * ripple;
    const y = Math.sin(angle) * ry * ripple;
    return [cx + x * cos - y * sin, cy + x * sin + y * cos];
  }).slice(0, -1), true);
}

export const butterflyGeometry = {
  hindwing: wingOutline(.46, .28, .36, .3, .5),
  forewing: wingOutline(.55, -.32, .55, .36, -.55),
  spot: wingOutline(.66, -.4, .13, .11, 0),
  body: smoothPath(sample(18, u => [Math.cos(u * tau) * .08, Math.sin(u * tau) * .48]).slice(0, -1), true),
  antennae: [-1, 1].map(side => smoothPath([[0, -.42], [side * .14, -.72], [side * .24, -.86]])).join(''),
};

function vinePoints(from, to, sweep, phase) {
  const count = 40;
  const waves = 1.2 + (phase / tau) * 1.25;
  const bend = .65 * Math.sin(phase);
  const offsets = [[0, 0]];
  let x = 0;
  let y = 0;
  for (let index = 1; index <= count; index++) {
    const u = index / count;
    const direction = bend * u + sweep * Math.sin(u * Math.PI * waves + phase) * Math.min(1, u * 3);
    x += Math.cos(direction);
    y += Math.sin(direction);
    offsets.push([x, y]);
  }
  // Fit the generated curve between Dash's attachment points without distorting it.
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const square = x * x + y * y;
  const along = (x * dx + y * dy) / square;
  const across = (x * dy - y * dx) / square;
  return offsets.map(([px, py]) => [from[0] + px * along - py * across, from[1] + px * across + py * along]);
}

function tangent(points, index) {
  const before = points[Math.max(0, index - 1)];
  const after = points[Math.min(points.length - 1, index + 1)];
  return Math.atan2(after[1] - before[1], after[0] - before[0]);
}

function curlPoints(points, signedRadius) {
  const tip = points[points.length - 1];
  const direction = tangent(points, points.length - 1);
  const side = Math.sign(signedRadius);
  const radius = Math.abs(signedRadius);
  const center = [tip[0] - Math.sin(direction) * signedRadius, tip[1] + Math.cos(direction) * signedRadius];
  const startAngle = Math.atan2(tip[1] - center[1], tip[0] - center[0]);
  return sample(14, u => {
    const angle = startAngle + side * u * Math.PI * 1.6;
    const distance = radius * (1 - .5 * u);
    return [center[0] + Math.cos(angle) * distance, center[1] + Math.sin(angle) * distance];
  }).slice(1);
}

export function makePlant(anchor, breeze, phase, branches, foliage = 1) {
  const stems = [];
  const leaves = [];
  const flowers = [];
  for (const [from, to, delay, { bloom, curl, sweep = .54 } = {}] of branches) {
    const offset = (from[0] * .091 + from[1] * .053) % tau;
    const points = vinePoints(from, to, sweep, offset);
    const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const duration = Math.max(360, Math.min(1260, 325 + distance * 5));
    stems.push({ path: smoothPath(curl ? [...points, ...curlPoints(points, curl)] : points), delay, duration });

    const leafCount = Math.min(7, Math.max(1, Math.round(distance / (27 * Math.max(.6, foliage)))));
    for (let index = 0; index < leafCount; index++) {
      const progress = .23 + .64 * (index + .4) / leafCount;
      const step = Math.round(progress * (points.length - 1));
      const side = (from[0] + index) % 2 === 0 ? -1 : 1;
      const angle = tangent(points, step) + side * (.55 + (offset % 1) * .5);
      const size = foliage * (.72 + .26 * Math.sin(offset + index) ** 2);
      leaves.push({ point: points[step], angle: angle * 180 / Math.PI, size,
        bend: side * (.65 + .4 * Math.sin(offset + index)), delay: delay + duration * progress * .82 });
    }
    if (bloom) flowers.push([...to, bloom, delay + duration * .81]);
  }
  return { anchor, breeze, phase, stems, leaves, flowers };
}
