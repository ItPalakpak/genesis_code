import { describe, it, expect } from 'vitest';
import {
  gestureFor,
  twoFingers,
  turnFor,
  tiltFor,
  zoomForDrag,
  clampZoom,
  flatOrTilted,
  shortTurn,
  earthKey,
  easeShare,
  releaseSpeed,
  slowDown,
  isStopped,
  TILTED,
  FLAT,
} from './earthControls.js';

const key = (k, mods = {}) => earthKey({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mods }); // prettier-ignore

describe('Google Earth controls', () => {
  it('drag pans; Shift, Ctrl, ⌘ or the middle button tilt and turn; right-drag zooms', () => {
    expect(gestureFor({ button: 0 })).toBe('pan');
    expect(gestureFor({ button: 0, shiftKey: true })).toBe('orbit');
    expect(gestureFor({ button: 0, ctrlKey: true })).toBe('orbit');
    expect(gestureFor({ button: 0, metaKey: true })).toBe('orbit');
    expect(gestureFor({ button: 1 })).toBe('orbit');
    expect(gestureFor({ button: 2 })).toBe('zoom');
    expect(gestureFor({ button: 3 })).toBeNull();
  });

  it('reads two fingers: spread = nearer, turned round each other = twist, slid up = tilt', () => {
    const spread = twoFingers({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: -50, y: 0 }, { x: 150, y: 0 });
    expect(spread.scale).toBeCloseTo(0.5, 9);
    expect(spread.twist).toBeCloseTo(0, 9);
    expect(spread.rise).toBeCloseTo(0, 9);
    const pinched = twoFingers({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 25, y: 0 }, { x: 75, y: 0 });
    expect(pinched.scale).toBeCloseTo(2, 9);
    // a quarter turn clockwise on screen (y runs down)
    const turned = twoFingers({ x: -50, y: 0 }, { x: 50, y: 0 }, { x: 0, y: -50 }, { x: 0, y: 50 });
    expect(turned.twist).toBeCloseTo(Math.PI / 2, 9);
    expect(turned.scale).toBeCloseTo(1, 9);
    const up = twoFingers({ x: 0, y: 100 }, { x: 50, y: 100 }, { x: 0, y: 60 }, { x: 50, y: 60 });
    expect(up.rise).toBeCloseTo(-40, 9);
    expect(up.middle).toEqual({ x: 25, y: 60 });
    // across the back (−π / π) the twist stays small
    const back = twoFingers({ x: 0, y: 0 }, { x: -100, y: 1 }, { x: 0, y: 0 }, { x: -100, y: -1 });
    expect(Math.abs(back.twist)).toBeLessThan(0.05);
    // fingers on one spot change nothing
    expect(twoFingers({ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }).scale).toBe(1);
  });

  it('turns a full circle for a drag across the screen height, and drags up toward the horizon', () => {
    expect(turnFor(500, 500)).toBeCloseTo(-2 * Math.PI, 9);
    expect(tiltFor(-100, 500)).toBeGreaterThan(0); // up: the camera goes lower
    expect(tiltFor(100, 500)).toBeLessThan(0);
  });

  it('right-drag up brings the camera nearer, down takes it away, and the two undo each other', () => {
    expect(zoomForDrag(-50)).toBeLessThan(1);
    expect(zoomForDrag(50)).toBeGreaterThan(1);
    expect(zoomForDrag(-50) * zoomForDrag(50)).toBeCloseTo(1, 9);
  });

  it("never zooms past the layer's nearest or furthest", () => {
    expect(clampZoom(0.1, 10, [8, 300])).toBeCloseTo(0.8, 9);
    expect(clampZoom(10, 100, [8, 300])).toBeCloseTo(3, 9);
    expect(clampZoom(0.5, 100, [8, 300])).toBeCloseTo(0.5, 9);
  });

  it('O goes from tilted to straight down and back to the same tilt', () => {
    const down = flatOrTilted(0.9, null, 1.4);
    expect(down).toEqual({ to: 0, keep: 0.9 });
    expect(flatOrTilted(0, down.keep, 1.4)).toEqual({ to: 0.9, keep: 0.9 });
    expect(flatOrTilted(FLAT / 2, null, 1.4).to).toBeCloseTo(TILTED, 9); // never tilted yet
    expect(flatOrTilted(0, 1.3, 0.9).to).toBeCloseTo(0.9, 9); // no lower than the layer lets it look
  });

  it('turns the short way round', () => {
    expect(shortTurn(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(-0.1, 9);
    expect(shortTurn(3, -3)).toBeCloseTo(2 * Math.PI - 3, 9);
  });

  it('knows the keys: Shift + arrows turn and tilt, Page Up / Down and + / − zoom, N R O Space ?', () => {
    expect(key('ArrowLeft', { shiftKey: true })).toEqual({ turn: -1 });
    expect(key('ArrowRight', { shiftKey: true })).toEqual({ turn: 1 });
    expect(key('ArrowUp', { shiftKey: true })).toEqual({ tilt: 1 });
    expect(key('ArrowDown', { shiftKey: true })).toEqual({ tilt: -1 });
    expect(key('ArrowLeft')).toBeNull(); // plain arrows still move the eye
    expect(key('PageUp')).toEqual({ zoom: 1 });
    expect(key('PageDown')).toEqual({ zoom: -1 });
    expect(key('+', { shiftKey: true })).toEqual({ zoom: 1 });
    expect(key('=')).toEqual({ zoom: 1 });
    expect(key('-')).toEqual({ zoom: -1 });
    expect(key('N', { shiftKey: true })).toEqual({ north: true });
    expect(key('n')).toEqual({ north: true });
    expect(key('r')).toEqual({ reset: true });
    expect(key('o')).toEqual({ flat: true });
    expect(key(' ')).toEqual({ stop: true });
    expect(key('?', { shiftKey: true })).toEqual({ help: true });
    // the browser's own zoom and the game's keys are left alone
    expect(key('-', { ctrlKey: true })).toBeNull();
    expect(key('=', { metaKey: true })).toBeNull();
    for (const k of ['z', 'x', 'u', 'f', 't', 'i', 'h', 'w', '0', '3', 'Escape', '/'])
      expect(key(k)).toBeNull();
  });

  it('plays a move out smoothly, more of it in a longer frame', () => {
    expect(easeShare(0)).toBe(0);
    expect(easeShare(1 / 60)).toBeGreaterThan(0);
    expect(easeShare(1 / 30)).toBeGreaterThan(easeShare(1 / 60));
    expect(easeShare(10)).toBeCloseTo(1, 9);
  });

  it('glides on after a drag let go while moving, and not after one held still', () => {
    const samples = [
      { t: 1000, v: [1, 0] },
      { t: 1016, v: [1, 0] },
      { t: 1032, v: [1, 0] },
    ];
    const speed = releaseSpeed(samples, 1040);
    expect(speed[0]).toBeGreaterThan(30);
    expect(speed[0]).toBeLessThan(80);
    expect(speed[1]).toBe(0);
    expect(releaseSpeed(samples, 1200)).toBeNull(); // held still before letting go
    expect(releaseSpeed([], 1000)).toBeNull();
    // and slows down: half as fast after its half-life, and stops in the end
    let v = [10, -10];
    for (let i = 0; i < 60 * 4; i++) v = slowDown(v, 1 / 60);
    expect(isStopped(v, 0.01)).toBe(true);
    expect(isStopped([0.5, 0], 0.01)).toBe(false);
  });
});
