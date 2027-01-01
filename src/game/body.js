// The player's own character as a lifelike body (Rex, 2027-01-01): human proportions (a head about an eighth of the
// height, elbows, knees and ankles), in figure units so it stands as tall as everyone else (figure.js: 1.5 units =
// 1.75 m). ui/three/avatar.js builds the joints and shapes from these numbers; moves.js gives their angles.
import { FIGURE_HEIGHT } from './figure.js';
import { bodyScale } from './avatar.js';

// Shares of the height, from the ground up: the sole to the ankle, the shin, the thigh (the hip joint at 0.535), the
// belly, the chest (the shoulders at 0.82), the neck and the head.
export const SHARES = {
  foot: 0.045,
  shin: 0.245,
  thigh: 0.245,
  belly: 0.125,
  chest: 0.16,
  neck: 0.045,
  head: 0.13,
  upperArm: 0.19,
  forearm: 0.155,
  hand: 0.085,
};

// Every length and width the body needs, for a look (its build and height).
export function bodyOf(look) {
  const [w, h, d] = bodyScale(look);
  const k = FIGURE_HEIGHT * h;
  const len = Object.fromEntries(Object.entries(SHARES).map(([name, share]) => [name, share * k]));
  return {
    ...len,
    height: k,
    hip: (SHARES.foot + SHARES.shin + SHARES.thigh) * k, // the hip joints over the soles
    eyes: 0.935 * k,
    hipHalf: 0.085 * k * w, // each hip joint from the middle
    shoulderHalf: 0.125 * k * w,
    footLength: 0.15 * k,
    // half widths and depths of the trunk, and the limbs' radii
    waist: [0.085 * k * w, 0.06 * k * d],
    chestSize: [0.115 * k * w, 0.07 * k * d],
    pelvis: [0.1 * k * w, 0.065 * k * d],
    headSize: [0.055 * k, 0.067 * k, 0.062 * k],
    thighR: 0.042 * k * w,
    shinR: 0.032 * k * w,
    upperArmR: 0.03 * k * w,
    forearmR: 0.025 * k * w,
    neckR: 0.028 * k * w,
  };
}

// How high the hip joints stand over the ground with the legs at these angles ([forward, out, knee, ankle] each, as in
// moves.js), so that the lower foot touches it: crouching, walking and sitting all keep the feet on the ground.
export function plantedHip(body, legL, legR) {
  const reach = ([fwd, , knee]) => body.thigh * Math.cos(fwd) + body.shin * Math.cos(fwd - knee);
  return Math.max(reach(legL), reach(legR)) + body.foot;
}
