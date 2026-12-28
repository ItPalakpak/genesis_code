// What the land past the drawn streets wears in the smooth style: each spot as the street there would have it (its
// planet tile's biome, the planet-wide coastline), so far land carries on from the streets without a line. The block
// style has a colour per planet tile instead (farLand.js). No DOM, no Three.js.
import { W, NAMES, streetFrame, plainBase, cellRow, rowCount, topRow, landCell } from './world.js';
import { GROUND } from './space.js';
import { getPlanetSea } from './coastalLine.js';
import { planetType } from './planetTypes.js';
import { BEACH_AT, isPlanetSeaWater, seaField, seaLevel, streetLook } from './streetLook.js';
import { fade } from './mountains.js';

const OPEN_SEA = 0.62; // the sea's reach past which there is only water: no need to work out the coast

// Returns groundAt(gx, gy) for planet-wide street tiles on the planet of the street at `seed`: { h (blocks), c, flat (roads may
// cross it), water }, or null past the poles; null when the street has no planet round it.
export function farGround(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const { planetG } = getPlanetSea(frame.base, frame.wrap);
  const sea = seaField(planetG, frame.wrap, topRow(frame.base));
  const planetKey = plainBase(frame.base).replace(/@[^/:]+/g, ''); // looks go by the realm, not by a changed seed
  const typeName = planetType(planetKey);
  const looks = new Map(); // planet tile → { look, land }
  const lookAt = (px, py) => {
    const i = py * W + px;
    if (!looks.has(i)) {
      const { col, row } = landCell(frame.base, i);
      const look = streetLook(`${planetKey}/${col},${row}`, typeName, planetG[i].n);
      looks.set(i, {
        look,
        land: fade(look.park[0], look.park.at(-1), 0.5),
        rises: planetG[i].n === NAMES.mtn,
      });
    }
    return looks.get(i);
  };
  return (gx, gy) => {
    const py = cellRow(frame.base, gy);
    if (py < 0 || py >= rowCount(frame.base)) return null;
    const x = ((gx % frame.wrap) + frame.wrap) % frame.wrap;
    const { look, land, rises } = lookAt(Math.floor(x / W), py);
    const reach = sea(x, gy);
    if (reach > OPEN_SEA || (reach > 0 && isPlanetSeaWater(sea, x, gy, frame)))
      return { h: 1, c: look.water, flat: false, water: true };
    const beach = reach > 0 && seaLevel(reach, x, gy, frame) > BEACH_AT;
    return { h: GROUND, c: beach ? look.sand : land, flat: !rises, water: false };
  };
}
