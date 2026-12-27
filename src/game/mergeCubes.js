// Turns a structure's cubes (structures.js) into as few boxes as possible, for the smooth style: the same outside,
// without the seams. Cubes merge when they share a material, colour, size and grid. Pure data, tested.
const FINE = 1 / 64; // offsets closer than this are the same grid
const EMPTY = 0,
  FULL = 1,
  INSIDE = 2, // empty but closed in on all sides: nobody can see it, so a box may fill it
  TAKEN = 3,
  OUTSIDE = 4;

const phase = (v, s) => Math.round((((v % s) + s) % s) / FINE) % Math.round(s / FINE);

// Marks what is empty and cannot be reached from outside the grid as INSIDE.
function closeIn(cells, [nx, ny, nz]) {
  const open = [];
  const visit = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return;
    const i = (y * nz + z) * nx + x;
    if (cells[i] !== EMPTY) return;
    cells[i] = OUTSIDE;
    open.push([x, y, z]);
  };
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++)
        if (!x || !y || !z || x === nx - 1 || y === ny - 1 || z === nz - 1) visit(x, y, z);
  while (open.length) {
    const [x, y, z] = open.pop();
    visit(x - 1, y, z);
    visit(x + 1, y, z);
    visit(x, y - 1, z);
    visit(x, y + 1, z);
    visit(x, y, z - 1);
    visit(x, y, z + 1);
  }
  cells.forEach((c, i) => c === EMPTY && (cells[i] = INSIDE));
}

function mergeAlike(cubes) {
  const { s, mat, c } = cubes[0];
  const low = ['x', 'y', 'z'].map((axis) => Math.min(...cubes.map((q) => q[axis])));
  const at = (q) => [q.x, q.y, q.z].map((v, a) => Math.round((v - low[a]) / s));
  const spots = cubes.map(at);
  const size = [0, 1, 2].map((a) => Math.max(...spots.map((p) => p[a])) + 1);
  const [nx, ny, nz] = size;
  const cells = new Uint8Array(nx * ny * nz);
  for (const [x, y, z] of spots) cells[(y * nz + z) * nx + x] = FULL;
  closeIn(cells, size);

  const free = (x0, x1, y0, y1, z0, z1) => {
    for (let y = y0; y < y1; y++)
      for (let z = z0; z < z1; z++)
        for (let x = x0; x < x1; x++) {
          const cell = cells[(y * nz + z) * nx + x];
          if (cell !== FULL && cell !== INSIDE) return false;
        }
    return true;
  };
  const boxes = [];
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        if (cells[(y * nz + z) * nx + x] !== FULL) continue;
        let [x1, y1, z1] = [x + 1, y + 1, z + 1];
        while (x1 < nx && free(x1, x1 + 1, y, y1, z, z1)) x1++;
        while (z1 < nz && free(x, x1, y, y1, z1, z1 + 1)) z1++;
        while (y1 < ny && free(x, x1, y1, y1 + 1, z, z1)) y1++;
        for (let j = y; j < y1; j++)
          for (let k = z; k < z1; k++) cells.fill(TAKEN, (j * nz + k) * nx + x, (j * nz + k) * nx + x1);
        const [w, h, d] = [(x1 - x) * s, (y1 - y) * s, (z1 - z) * s];
        boxes.push({
          x: low[0] - s / 2 + x * s + w / 2,
          y: low[1] + y * s,
          z: low[2] - s / 2 + z * s + d / 2,
          w,
          h,
          d,
          s,
          mat,
          c,
        });
      }
  return boxes;
}

// `cubes`: { x, z (centre), y (bottom), s, mat, c }. Returns { x, z (centre), y (bottom), w, h, d, s, mat, c }, `s` the
// size of the cubes it was made of.
export function mergeCubes(cubes) {
  const alike = Map.groupBy(cubes, ({ x, y, z, s, mat, c }) =>
    [mat, c, s, phase(x, s), phase(y, s), phase(z, s)].join('|'),
  );
  return [...alike.values()].flatMap(mergeAlike);
}

const round = (v) => Math.round(v * 1000);

// Joins boxes { x, y, z (lowest corner), w, h, d, look } that share a `look` and touch end to end into longer ones:
// roads, kerbs and railings come in pieces of one tile. A corner or a gap stays as it is.
export function joinBoxes(boxes) {
  const axes = [
    ['x', 'w', 'y', 'h', 'z', 'd'],
    ['z', 'd', 'x', 'w', 'y', 'h'],
    ['y', 'h', 'x', 'w', 'z', 'd'],
  ];
  return axes.reduce((list, [at, long, ...same]) => {
    const rows = Map.groupBy(list, (b) => b.look + '|' + same.map((k) => round(b[k])).join());
    return [...rows.values()].flatMap((row) => {
      const joined = [];
      for (const b of row.sort((p, q) => p[at] - q[at])) {
        const last = joined.at(-1);
        if (last && b[at] <= last[at] + last[long] + 0.002)
          last[long] = Math.max(last[long], b[at] + b[long] - last[at]);
        else joined.push({ ...b });
      }
      return joined;
    });
  }, boxes);
}
