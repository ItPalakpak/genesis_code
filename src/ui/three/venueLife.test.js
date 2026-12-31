// The figures and things of the venues' life build and fill in node (no page): island venues with a match and a race.
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { islandVenueLife, venueLifeGroup } from './venueLife.js';
import { venueColours } from '../../game/venues.js';
import { rng } from '../../game/world.js';

vi.mock('../traffic.js', () => ({ liveTraffic: () => null })); // the live street needs a page

describe('venue life in 3D', () => {
  it('places the players, fans and race cars of island venues', () => {
    const group = new THREE.Group();
    const r = rng(3);
    const venues = ['stadium', 'raceTrack', 'arena'].map((kind, k) => ({ kind, x: k * 20, z: 0, L: 12, S: 10, along: k ? 'x' : 'z', floor: 3, colours: venueColours(r) })); // prettier-ignore
    const tick = islandVenueLife(group, venues, false);
    tick(12.5);
    tick(13);
    expect(group.children.length).toBeGreaterThan(2);
  });
  it('builds for the street, and draws nothing off it', () => {
    const group = venueLifeGroup(() => new THREE.Vector3(), false);
    group.update();
    expect(group.children.length).toBeGreaterThan(0);
  });
});
