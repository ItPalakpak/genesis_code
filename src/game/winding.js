// Lines that wind over the land: the trails of natural planets (trails.js) and country roads (countryRoads.js). Pure sums, no imports.

// How a line bends aside on its way, along it (0 to 1): it leaves and arrives straight.
export const SHAPES = {
  S: (t) => Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t),
  U: (t) => Math.sin(Math.PI * t) ** 2,
  wave: (t) => Math.sin(3 * Math.PI * t) * Math.sin(Math.PI * t),
};

// The curve between two points { x, y } that leaves heading `out` and arrives heading `into` (unit vectors; the higher `pull`, the
// further it keeps to them) and swings `aside` tiles to its side by `shape`: a function of the share of the way, giving [x, y].
export function curveBetween({ from, to, out, into, aside, shape, pull = 1 }) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const long = Math.hypot(dx, dy);
  return (t) => {
    const [h1, h2, h3] = [t * t * (3 - 2 * t), t * (1 - t) ** 2 * long * pull, t * t * (t - 1) * long * pull];
    const off = aside * shape(t);
    return [
      from.x + dx * h1 + out[0] * h2 + into[0] * h3 - (dy / long) * off,
      from.y + dy * h1 + out[1] * h2 + into[1] * h3 + (dx / long) * off,
    ];
  };
}

// Points [x, y] along a curve about `long` tiles long, all the same distance (about `step`) apart, its two ends included.
export function pointsAlong(curve, long, step) {
  const FINE = Math.ceil((1.5 * long) / step);
  const fine = Array.from({ length: FINE + 1 }, (_, k) => curve(k / FINE));
  const far = [0];
  for (let k = 1; k <= FINE; k++)
    far.push(far[k - 1] + Math.hypot(fine[k][0] - fine[k - 1][0], fine[k][1] - fine[k - 1][1]));
  const count = Math.max(1, Math.round(far[FINE] / step));
  const out = [];
  for (let n = 0, k = 1; n <= count; n++) {
    const s = (far[FINE] * n) / count;
    while (k < FINE && far[k] < s) k++;
    const share = (s - far[k - 1]) / (far[k] - far[k - 1] || 1);
    out.push([0, 1].map((i) => fine[k - 1][i] + (fine[k][i] - fine[k - 1][i]) * share));
  }
  return out;
}
