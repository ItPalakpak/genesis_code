// The compass: which way the street camera looks, as a heading in degrees clockwise from north (0 N, 90 E, 180 S,
// 270 W) and the marks a heading tape shows round it. North is toward the planet's north pole: up on the 2D map,
// −z in 3D (map rows run south); east is +x. No DOM.

export const POINTS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];
const STEP = 360 / POINTS.length; // 22.5°

// Heading of a direction on the ground (dx east, dz south), 0 ≤ h < 360.
export function heading(dx, dz) {
  const h = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return ((h % 360) + 360) % 360;
}

// The nearest of the 16 compass points to heading h.
export const pointName = (h) => POINTS[Math.round((((h % 360) + 360) % 360) / STEP) % POINTS.length];

// The marks within `span` degrees either side of heading h, left to right: { at (degrees from the middle, −span…span),
// label (a point's name, or '' for a tick every 7.5°), main (N, E, S, W) }.
export function tapeMarks(h, span) {
  const marks = [];
  const tick = STEP / 3;
  for (let d = Math.ceil((h - span) / tick) * tick; d <= h + span + 1e-9; d += tick) {
    const k = Math.round(d / tick);
    const named = k % 3 === 0;
    const name = named ? POINTS[(((k / 3) % POINTS.length) + POINTS.length) % POINTS.length] : '';
    marks.push({ at: d - h, label: name, main: named && name.length === 1 });
  }
  return marks;
}
