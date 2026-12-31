// Google Earth's way of moving round the 3D view (the numbers are in game/earthControls.js). The orbit controls keep
// the wheel (zoom to the pointer, and on into the next layer: ui/wheel.js), the layer's limits and the slow spin; every
// drag is handled here, so the ground stays under the pointer while it is dragged.
import * as THREE from 'three';
import {
  gestureFor,
  twoFingers,
  turnFor,
  tiltFor,
  zoomForDrag,
  clampZoom,
  easeShare,
  releaseSpeed,
  slowDown,
  isStopped,
} from '../../game/earthControls.js';

const MOVE_PX = 5; // a press that moves less than this is a click (as ui/view3d.js counts it), and grabs nothing
const DOUBLE_MS = 400; // two right clicks this close together are a right double-click
const DOUBLE_PX = 8;

// `scene`: { canDrag() (no flight or crossing under way), layer() (the one on screen), bounds() (where the middle of
// the view may go: { minX, maxX, minZ, maxZ } or null), pickPoint(ndc) (the ground under a point of the view, or
// null), moved() (a drag or glide has ended: the view looks somewhere else), rightDoubleClick(event), calm (no glides) }.
export function earthControls(camera, controls, canvas, scene) {
  // The orbit controls take no drag of their own (the wheel and the limits stay theirs).
  controls.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: null };
  controls.touches = { ONE: null, TWO: null };
  controls.enablePan = false;

  const pointers = new Map(); // id → { x, y } on screen
  let drag = null; // { kind: pan|orbit|zoom|fingers, start, last, anchor, plane, samples, moved }
  let glide = null; // { kind, speed: number[] }
  // keys', buttons' and double-clicks' moves still to play out: turn, tilt (radians), zoom (log of the factor) toward
  // `at` (a place, or null for the middle of the view), and on a globe `spin` (a turn bringing that place to the middle)
  const pending = { turn: 0, tilt: 0, zoom: 0, at: null, spin: 0, axis: null };
  let lastRight = null; // the last right click: { t, x, y }
  canvas.style.cursor = 'grab';

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const isGlobe = () => Boolean(scene.layer()?.look.globe);
  const centre = () => controls.target;

  function toNdc(x, y) {
    const r = canvas.getBoundingClientRect();
    return ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }
  function rayAt(x, y) {
    camera.updateMatrixWorld();
    ray.setFromCamera(toNdc(x, y), camera);
    return ray.ray;
  }

  // ---- what a drag holds on to
  // A globe: the sphere through the ground under the middle of the view.
  function globeRadius() {
    const hit = scene.pickPoint(new THREE.Vector2(0, 0));
    return hit ? hit.distanceTo(centre()) : camera.position.distanceTo(centre()) * 0.45;
  }
  function onSphere(x, y, radius) {
    const sphere = new THREE.Sphere(centre(), radius);
    const hit = rayAt(x, y).intersectSphere(sphere, new THREE.Vector3());
    return hit ? hit.sub(centre()) : null;
  }
  // Flat land: the level plane through the point pressed (or through the middle of the view, in empty space).
  function onPlane(x, y, height) {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
    const r = rayAt(x, y);
    if (Math.abs(r.direction.y) < 0.02) return null; // looking along it: nothing to hold
    return r.intersectPlane(plane, new THREE.Vector3());
  }
  function grab(x, y) {
    if (isGlobe()) {
      const radius = globeRadius();
      return { radius, anchor: onSphere(x, y, radius) };
    }
    const hit = scene.pickPoint(toNdc(x, y).clone());
    const height = hit ? hit.y : centre().y;
    return { height, anchor: hit ?? onPlane(x, y, height) };
  }

  // ---- moves
  // Moves the camera and what it looks at together, keeping the middle of the view inside the layer's bounds.
  function shift(by) {
    const b = scene.bounds();
    const t = centre();
    if (b) {
      by.x = THREE.MathUtils.clamp(t.x + by.x, b.minX, b.maxX) - t.x;
      by.z = THREE.MathUtils.clamp(t.z + by.z, b.minZ, b.maxZ) - t.z;
    }
    camera.position.add(by);
    t.add(by);
    return by;
  }
  // Turns the camera round what it looks at: `turn` round the up axis, `tilt` away from straight down.
  function orbit(turn, tilt) {
    const offset = new THREE.Spherical().setFromVector3(camera.position.clone().sub(centre()));
    offset.theta += turn;
    offset.phi = THREE.MathUtils.clamp(offset.phi + tilt, controls.minPolarAngle, controls.maxPolarAngle);
    offset.makeSafe();
    camera.position.copy(centre()).add(new THREE.Vector3().setFromSpherical(offset));
    camera.lookAt(centre());
  }
  // Turns a globe (the camera round its middle) by a rotation.
  function spin(q) {
    camera.position.sub(centre()).applyQuaternion(q).add(centre());
    camera.lookAt(centre());
  }
  // The camera comes `k` times as near, toward `at` (flat land: the place pointed at; a globe: its middle).
  function zoomBy(k, at) {
    const distance = camera.position.distanceTo(centre());
    k = clampZoom(k, distance, [controls.minDistance, controls.maxDistance]);
    if (k === 1) return;
    const to = at && !isGlobe() ? at : centre();
    camera.position.sub(to).multiplyScalar(k).add(to);
    if (to !== centre()) centre().sub(to).multiplyScalar(k).add(to);
    // a zoom that slid the middle of the view off the map brings it back
    if (to !== centre()) shift(new THREE.Vector3());
  }

  function stopAll() {
    glide = null;
    pending.turn = pending.tilt = pending.zoom = pending.spin = 0;
    pending.at = null;
    controls.autoRotate = false; // a spinning planet stops when grabbed, as before
  }

  // ---- the pointer
  function down(e) {
    if (!scene.canDrag()) return;
    if (e.button === 1) e.preventDefault(); // no autoscroll: the middle button tilts and turns
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch' && pointers.size === 2) return startFingers(e);
    if (pointers.size > 1) return;
    const kind = e.pointerType === 'touch' ? 'pan' : gestureFor(e);
    if (!kind) return;
    drag = { kind, start: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY }, samples: [] };
    drag.moved = false;
  }
  function startFingers() {
    const [a, b] = [...pointers.values()];
    drag = { kind: 'fingers', last: [{ ...a }, { ...b }], samples: [], moved: true };
    stopAll();
  }

  function move(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag || !scene.canDrag()) return;
    if (drag.kind === 'fingers') return moveFingers();
    const { x, y } = { x: e.clientX, y: e.clientY };
    if (!drag.moved) {
      if (Math.hypot(x - drag.start.x, y - drag.start.y) < MOVE_PX) return;
      drag.moved = true;
      stopAll();
      canvas.style.cursor = 'grabbing';
      Object.assign(drag, grab(drag.start.x, drag.start.y)); // hold on to the place first pressed
    }
    const dx = x - drag.last.x;
    const dy = y - drag.last.y;
    drag.last = { x, y };
    const now = performance.now();
    if (drag.kind === 'pan') panTo(x, y, dx, now);
    else if (drag.kind === 'orbit') {
      const [turn, tilt] = [turnFor(dx, canvas.clientHeight), tiltFor(dy, canvas.clientHeight)];
      orbit(turn, tilt);
      drag.samples.push({ t: now, v: [turn, tilt] });
    } else if (drag.kind === 'zoom') zoomBy(zoomForDrag(dy), drag.anchor);
    drag.samples = drag.samples.filter((s) => now - s.t < 200);
  }

  function panTo(x, y, dx, now) {
    if (isGlobe()) {
      const at = drag.anchor && onSphere(x, y, drag.radius);
      if (!at) {
        // off the globe: turn it by the pointer's way across instead
        const turn = turnFor(dx, canvas.clientHeight);
        orbit(turn, 0);
        return drag.samples.push({ t: now, v: [turn, 0, 0] });
      }
      // the camera turns by what takes the place under the pointer back to the place grabbed; the camera stays
      // upright (north up), which takes a little of each turn back, so a few rounds close the gap
      const before = camera.position.clone().sub(centre());
      for (let round = 0, here = at; round < 4 && here; round++) {
        spin(
          new THREE.Quaternion().setFromUnitVectors(
            here.clone().normalize(),
            drag.anchor.clone().normalize(),
          ),
        );
        here = onSphere(x, y, drag.radius);
      }
      const after = camera.position.clone().sub(centre());
      const { axis, angle } = axisAngle(
        new THREE.Quaternion().setFromUnitVectors(before.normalize(), after.normalize()),
      );
      return drag.samples.push({ t: now, v: axis.multiplyScalar(angle).toArray() });
    }
    const at = drag.anchor && onPlane(x, y, drag.height);
    if (!at) return;
    const by = shift(drag.anchor.clone().sub(at).setY(0));
    drag.samples.push({ t: now, v: [by.x, by.z] });
  }

  function moveFingers() {
    const [a, b] = [...pointers.values()];
    if (!b) return;
    const [a0, b0] = drag.last;
    const { scale, twist, rise, middle } = twoFingers(a0, b0, a, b);
    drag.last = [{ ...a }, { ...b }];
    const toward = isGlobe() ? null : scene.pickPoint(toNdc(middle.x, middle.y).clone());
    zoomBy(scale, toward);
    orbit(twist, tiltFor(rise, canvas.clientHeight));
  }

  function up(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (!drag) return;
    if (drag.kind === 'fingers') {
      // one finger left: it drags on from where it is
      const left = [...pointers.values()][0];
      drag = left ? { kind: 'pan', start: left, last: left, samples: [], moved: false, fingers: true } : null;
      if (!drag) scene.moved();
      return;
    }
    canvas.style.cursor = 'grab';
    if (e.button === 2 && !drag.moved) rightClick(e);
    if (drag.fingers && !drag.moved) scene.moved(); // two fingers moved it, then let go one by one
    if (drag.moved) {
      const speed = scene.calm ? null : releaseSpeed(drag.samples, performance.now());
      if (speed && drag.kind !== 'zoom') glide = { kind: drag.kind, speed, globe: isGlobe() };
      if (!glide) scene.moved();
    }
    drag = null;
  }

  function rightClick(e) {
    const now = performance.now();
    const near = lastRight && Math.hypot(e.clientX - lastRight.x, e.clientY - lastRight.y) < DOUBLE_PX;
    if (near && now - lastRight.t < DOUBLE_MS) {
      lastRight = null;
      return scene.rightDoubleClick(e);
    }
    lastRight = { t: now, x: e.clientX, y: e.clientY };
  }

  canvas.addEventListener('pointerdown', down);
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);

  // ---- each frame: glides, and the keys' and buttons' moves
  function step(dt) {
    if (!scene.canDrag()) {
      if (glide || pending.turn || pending.tilt || pending.zoom) stopAll();
      return;
    }
    if (glide) {
      const { kind, speed } = glide;
      if (kind === 'orbit') orbit(speed[0] * dt, speed[1] * dt);
      else if (glide.globe) {
        const v = new THREE.Vector3(...speed);
        const angle = v.length() * dt;
        if (angle) spin(new THREE.Quaternion().setFromAxisAngle(v.normalize(), angle));
      } else {
        const by = shift(new THREE.Vector3(speed[0] * dt, 0, speed[1] * dt));
        if (!by.x && !by.z) speed.fill(0); // against the edge of the map
      }
      glide.speed = slowDown(speed, dt);
      const least = kind === 'pan' && !glide.globe ? 0.02 * camera.position.distanceTo(centre()) : 0.01;
      if (isStopped(glide.speed, least)) {
        glide = null;
        scene.moved();
      }
    }
    const k = easeShare(dt);
    if (pending.turn || pending.tilt) {
      const [turn, tilt] = [pending.turn * k, pending.tilt * k];
      orbit(turn, tilt);
      pending.turn -= turn;
      pending.tilt -= tilt;
      if (Math.abs(pending.turn) < 1e-4 && Math.abs(pending.tilt) < 1e-4) pending.turn = pending.tilt = 0;
    }
    if (pending.spin) {
      const part = pending.spin * k;
      spin(new THREE.Quaternion().setFromAxisAngle(pending.axis, part));
      pending.spin -= part;
      if (Math.abs(pending.spin) < 1e-4) pending.spin = 0;
    }
    if (pending.zoom) {
      const part = pending.zoom * k;
      zoomBy(Math.exp(part), pending.at);
      pending.zoom -= part;
      if (Math.abs(pending.zoom) < 1e-3) {
        pending.zoom = 0;
        pending.at = null;
        scene.moved();
      }
    }
  }

  // How far the view is tilted from straight down, and turned (radians).
  const angles = () => new THREE.Spherical().setFromVector3(camera.position.clone().sub(centre()));

  return {
    step,
    stop: stopAll,
    isDragging: () => Boolean(drag?.moved),
    // A smooth turn or tilt (radians) or zoom (the camera ends `k` times as near) from the keys or the buttons.
    nudge({ turn = 0, tilt = 0, zoom = 1 }) {
      glide = null;
      controls.autoRotate = false;
      pending.turn += turn;
      pending.tilt += tilt;
      pending.zoom += Math.log(zoom);
      pending.at = null;
    },
    // A double-click's zoom: the camera ends `k` times as near, toward `place` (on a globe, turning it to the middle).
    zoomToward(k, place) {
      stopAll();
      pending.zoom = Math.log(k);
      if (!place) return;
      if (!isGlobe()) {
        pending.at = place;
        return;
      }
      if (k > 1) return; // zooming out of a globe needs no turn
      const from = camera.position.clone().sub(centre()).normalize();
      const to = place.clone().sub(centre()).normalize();
      // the camera turns toward the place, which brings the place to the middle of the view
      const q = new THREE.Quaternion().setFromUnitVectors(from, to);
      const { axis, angle } = axisAngle(q);
      [pending.axis, pending.spin] = [axis, angle];
    },
    // Tilt to `phi` (from straight down) and turn to heading `theta`, smoothly; either may be left out.
    aim({ phi, theta }) {
      const now = angles();
      glide = null;
      controls.autoRotate = false;
      const tilt = phi === undefined ? 0 : THREE.MathUtils.clamp(phi, 1e-4, controls.maxPolarAngle) - now.phi;
      const turn =
        theta === undefined ? 0 : Math.atan2(Math.sin(theta - now.theta), Math.cos(theta - now.theta));
      pending.turn = turn;
      pending.tilt = tilt;
    },
    angles,
    // Where the camera is from what it looks at, ending when the keys' and buttons' zoom has played out.
    zoomLeft: () => Math.exp(pending.zoom),
  };
}

function axisAngle(q) {
  const angle = 2 * Math.acos(THREE.MathUtils.clamp(q.w, -1, 1));
  const s = Math.sqrt(1 - q.w * q.w);
  const axis = s < 1e-6 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(q.x / s, q.y / s, q.z / s);
  return { axis, angle };
}
