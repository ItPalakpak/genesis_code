// How high the sea stands, for the shaders of all water and ground (toon.js): moving it costs no work on the meshes.
const MIDDLE = 1; // the water's middle level, in blocks (space.js CANAL)

export const seaLevel = { uTide: { value: 0 }, uWet: { value: MIDDLE } };

// Both in blocks from the middle level (game/tide.js).
export function setTide(tide, wetLine) {
  seaLevel.uTide.value = tide;
  seaLevel.uWet.value = MIDDLE + wetLine;
}
