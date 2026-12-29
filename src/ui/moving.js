// What is moving about the street right now (vehicles, flying cars, planes, ships, passers-by, animals, birds), listed by kind for
// search: [{ name, tile, count, also }]. The live traffic keeps them; nothing here is stored.
import { W, H, streetFrame } from '../game/world.js';
import { state } from '../game/state.js';
import { civLevel } from '../game/civilization.js';
import { tally } from '../game/searchParts.js';
import { streetSpot } from '../game/traffic.js';
import { highwaySpot } from '../game/highwayTraffic.js';
import { skyStreetSpot } from '../game/skyTraffic.js';
import { crowdSpots } from '../game/crowd.js';
import { hasAirports, planetAirports, PLANET_W } from '../game/airports.js';
import { planetTraffic, PLANES } from '../game/airTraffic.js';
import { hasPorts } from '../game/ports.js';
import { planetShips } from '../game/shipTraffic.js';
import { SHIPS } from '../game/berths.js';
import { animalSpot } from '../game/wildlife.js';
import { cableCarsNear, cabinsAt, offLine } from '../game/cableCar.js';
import { liveTraffic } from './traffic.js';

const capital = (s) => s[0].toUpperCase() + s.slice(1);
const SKY_NAMES = {
  skycar: 'Flying car',
  skytaxi: 'Flying taxi',
  skyvan: 'Flying van',
  skybus: 'Flying bus',
};
const GROUND_CREW = { fuel: 'Fuel truck', bags: 'Baggage cart', tug: 'Aircraft tug', crew: 'Ground crew' };

export function movingThings() {
  const live = liveTraffic();
  if (!live) return [];
  const { add, list } = tally();
  const put = (name, at, also) => {
    if (at.x >= 0 && at.y >= 0 && at.x < W && at.y < H) add(name, at, 1, also);
  };
  if (live.view !== state.view) return []; // just walked onto another cell: its traffic is on the way
  const { crowd, wildlife, birds } = live.folk.get(state.view.seed) ?? {};
  for (const v of live.traffic.vehicles)
    if (!v.off) put(capital(v.type), streetSpot(live.traffic, v), 'vehicle traffic');
  for (const v of live.highway.vehicles) if (!v.off) put(capital(v.type), highwaySpot(v), 'vehicle traffic');
  for (const v of live.sky?.vehicles ?? [])
    if (!v.off) put(SKY_NAMES[v.type] ?? capital(v.type), skyStreetSpot(live.sky, v), 'vehicle sky traffic');
  for (const p of crowd ? crowdSpots(crowd) : []) put('Passer-by', p, 'people crowd pedestrian');
  for (const a of wildlife?.animals ?? []) put(capital(a.kind), animalSpot(a), 'animal wildlife herd');
  for (const b of birds?.birds ?? []) put(capital(b.kind), b, 'bird wildlife flock');

  const civ = civLevel(state.root, state.path, state.realms);
  const frame = streetFrame(state.view.seed);
  if (!frame.wrap) return list();
  const here = ({ gx, gy }) => ({
    x: (((gx - frame.gx0) % PLANET_W) + PLANET_W) % PLANET_W,
    y: gy - frame.gy0,
  });
  if (civ !== null)
    for (const line of cableCarsNear(frame))
      for (const c of cabinsAt(line, live.t)) {
        const [x, y] = offLine(line, c.along, c.across);
        put('Cable car cabin', { x, y }, 'gondola');
      }
  if (hasAirports(civ))
    for (const p of planetTraffic(planetAirports(frame.base), frame.base, live.t))
      put(capital(PLANES[p.kind]?.label ?? GROUND_CREW[p.kind] ?? p.kind), here(p), 'plane aircraft airport');
  if (hasPorts(civ))
    for (const s of planetShips(frame.base, live.t))
      put(capital(SHIPS[s.kind].label), here(s), 'ship vessel port');
  return list();
}
