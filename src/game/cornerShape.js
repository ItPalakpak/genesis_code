// The round corners of street blocks: their sizes, and where kerb, crossing and stop line lie. Tiles (3 m). No imports, so that
// roads.js, corners.js, traffic.js and crowd.js can all go by the same numbers.
export const CORNER_R = 1; // the kerb's curve where there is no room for more
export const WIDE_R = 2;
export const BIG_R = 4; // 12 m, as where trucks turn; a junction has it at all its corners or at none (corners.js)
export const ZEBRA = 0.9; // from a junction's box to the far end of the crossing's stripes…
export const BIG_CROSS = 2; // …which at a big junction are this many tiles further back, where the curve is nearly over
export const SETBACK = BIG_CROSS + 0.5; // from the box to the middle of the crossing there

// How far the kerb of a corner of radius r lies back from the road's edge, `along` tiles from where the two roads' edges meet.
export const depthAt = (r, along) => (along >= r ? 0 : r - Math.sqrt(r ** 2 - (r - along) ** 2));
