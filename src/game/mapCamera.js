// What part of a map the 2D view shows. A street is wide (street.js), so there the map zooms from all of it down to
// T pixels a tile and keeps who the player controls in the middle; any other map fits as it is. Pure: no DOM.
import { W, H, T } from './world.js';

export const MAP_PX = { w: W * T, h: H * T };
export const ZOOM_STEP = 0.25; // of the way in, for one press of a button or notch of the wheel
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clampZoom = (zoom) => clamp(Number.isFinite(zoom) ? zoom : 0, 0, 1);

// The camera on a map of w × h tiles: { scale (pixels a tile), x, y (the tile, with a fraction, at the top left), w, h (tiles
// across and down it shows) }. `zoom` 0 = all of the map, 1 = T pixels a tile; `focus` { x, y }: who it follows.
export function mapCamera({ w, h }, zoom, focus) {
  const fit = Math.min(MAP_PX.w / w, MAP_PX.h / h);
  const scale = fit * (Math.max(T, fit) / fit) ** clampZoom(zoom);
  const [across, down] = [MAP_PX.w / scale, MAP_PX.h / scale];
  return {
    scale,
    x: clamp(focus.x + 0.5 - across / 2, 0, w - across),
    y: clamp(focus.y + 0.5 - down / 2, 0, h - down),
    w: across,
    h: down,
  };
}

// The tile at share (u, v), 0 … 1, across and down the picture.
export const tileAtShare = (camera, u, v, { w, h }) => ({
  x: clamp(Math.floor(camera.x + clamp(u, 0, 1) * camera.w), 0, w - 1),
  y: clamp(Math.floor(camera.y + clamp(v, 0, 1) * camera.h), 0, h - 1),
});

// The cells of a street that the camera sees, [{ i, j }].
export function cellsInView(camera) {
  const cells = [];
  const last = (v, size) => Math.ceil(v / size - 1e-6) - 1;
  for (let j = Math.floor(camera.y / H + 1e-6); j <= last(camera.y + camera.h, H); j++)
    for (let i = Math.floor(camera.x / W + 1e-6); i <= last(camera.x + camera.w, W); i++)
      cells.push({ i, j });
  return cells;
}
