// Test helper (no tests of its own): does a structure's list of cubes stand up? See engineering.js for the rules.
const E = 0.01;
const over = (a, b, k) => (a.s + b.s) / 2 - Math.abs(a[k] - b[k]); // how much two cubes share along x or z
const upright = (a, b) => Math.min(a.y + a.s, b.y + b.s) - Math.max(a.y, b.y);
const onTop = (a, b) => Math.abs(a.y - b.y - b.s) < E && over(a, b, 'x') > E && over(a, b, 'z') > E;
const joined = (a, b) => {
  const shared = [over(a, b, 'x'), over(a, b, 'z'), upright(a, b)];
  return shared.every((v) => v > -E) && shared.filter((v) => v > E).length >= 2; // a face, not an edge or a corner
};

// { width: the narrower side of its foot, top, loose: cubes joined to nothing that stands, reach: the furthest any
// cube is, sideways through the building, from one with something under it all the way down }.
export function standing(cubes) {
  const cells = new Map(); // half blocks of space → the cubes in them, so only near ones are compared
  const cellsOf = (c, pad = 0) => {
    const keys = [];
    const range = (middle) =>
      [middle - c.s / 2 - pad, middle + c.s / 2 + pad].map((v) => Math.floor(v * 2) + 1000);
    const [x0, x1] = range(c.x),
      [z0, z1] = range(c.z),
      [y0, y1] = range(c.y + c.s / 2);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) keys.push((x * 4096 + y) * 4096 + z);
    return keys;
  };
  for (const c of cubes) for (const k of cellsOf(c)) cells.has(k) ? cells.get(k).push(c) : cells.set(k, [c]);
  const nearby = new Map(); // each cube → those it touches, looked up once
  const near = (c) => {
    if (!nearby.has(c)) {
      const list = new Set(cellsOf(c, E).flatMap((k) => cells.get(k) ?? []));
      nearby.set(
        c,
        [...list].filter((b) => b !== c && joined(c, b)),
      );
    }
    return nearby.get(c);
  };

  const reach = new Map();
  const foot = cubes.filter((c) => c.y < E);
  for (const c of cubes.toSorted((a, b) => a.y - b.y))
    if (c.y < E || near(c).some((b) => reach.get(b) === 0 && onTop(c, b))) reach.set(c, 0);
  // out from those, nearest first
  const rings = [[...reach.keys()]];
  for (let step = 0; step < rings.length; step++)
    for (const a of rings[step] ?? []) {
      if (Math.round(reach.get(a) * 8) !== step) continue;
      for (const b of near(a)) {
        const far = reach.get(a) + (onTop(b, a) || onTop(a, b) ? 0 : b.s);
        if (far >= (reach.get(b) ?? Infinity)) continue;
        reach.set(b, far);
        const at = Math.round(far * 8);
        (rings[at] ??= []).push(b);
      }
    }
  const side = (k) =>
    Math.max(...foot.map((c) => c[k] + c.s / 2)) - Math.min(...foot.map((c) => c[k] - c.s / 2));
  return {
    width: foot.length ? Math.min(side('x'), side('z')) : 0,
    top: Math.max(...cubes.map((c) => c.y + c.s)),
    loose: cubes.length - reach.size,
    reach: Math.max(0, ...reach.values()),
  };
}

// The pieces a list of cubes falls into: those joined to each other, each piece a list.
export function piecesOf(cubes) {
  const left = new Set(cubes);
  const pieces = [];
  for (const first of left) {
    const piece = [first];
    left.delete(first);
    for (const a of piece)
      for (const b of left)
        if (joined(a, b)) {
          left.delete(b);
          piece.push(b);
        }
    pieces.push(piece);
  }
  return pieces;
}
