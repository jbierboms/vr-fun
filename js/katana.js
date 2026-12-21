import * as THREE from 'three';

const V = THREE.Vector3;
const { clamp, smoothstep, smootherstep } = THREE.MathUtils;
// Dieselbe gebogene Schneide wie in art/build_models.py, vom Habaki zur Spitze.
const edge = [0, .25, .5, .75, .91, .96, 1].map(t => {
  const width = (.038 - .009*t) * (1 - .985 * Math.max(0, (t-.91)/.09) ** 1.65);
  return new V(.019 + .034*t*t - width, .122 + .803*t, 0);
});

const tri = new THREE.Triangle();
const inverse = new THREE.Matrix4(), center = new V();
function contact(box, a, b, c, matrix) {
  tri.set(a, b, c);
  if (matrix) {
    tri.a.applyMatrix4(matrix);
    tri.b.applyMatrix4(matrix);
    tri.c.applyMatrix4(matrix);
  }
  if (!box.intersectsTriangle(tri)) return null;
  return tri.closestPointToPoint(box.getCenter(center), new V());
}

// Die Fläche zwischen zwei Messungen deckt auch schnelle Hiebe bei niedriger Bildrate ab.
// Die Trefferboxen bewegen sich mit den einzelnen Körperteilen, einschließlich der Arme.
export function bladeContacts(previous, current, monsters, cover, ignored) {
  const result = [];
  const bounds = new THREE.Box3().setFromPoints(previous);
  for (const p of current) bounds.expandByPoint(p);
  function sweep(box, matrix) {
    for (let i = 1; i < edge.length; i++) {
      const a = previous[i-1], b = previous[i], c = current[i], d = current[i-1];
      const p = contact(box, a, b, c, matrix) || contact(box, a, c, d, matrix);
      if (p) return p;
    }
  }
  for (const box of cover) {
    if (!box.intersectsBox(bounds)) continue;
    const point = sweep(box);
    if (point) return [{ point, blocked: true }];
  }
  for (const [id, enemy] of monsters) {
    if (ignored.has(id) || bounds.distanceToPoint(center.copy(enemy.mesh.position).setY(1)) > 1.45) continue;
    let point;
    enemy.mesh.updateMatrixWorld(true);
    enemy.mesh.traverse(part => {
      if (point || !part.isMesh) return;
      const geo = part.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const p = sweep(geo.boundingBox, inverse.copy(part.matrixWorld).invert());
      if (p) point = p.applyMatrix4(part.matrixWorld);
    });
    if (point) result.push({ id, point });
  }
  return result;
}

function makeTrail(parent) {
  const count = 18;
  const strip = new THREE.PlaneGeometry(1, 1, 1, count - 1);
  const position = strip.attributes.position;
  const colors = new THREE.Float32BufferAttribute(new Float32Array(count * 8), 4);
  strip.setAttribute('color', colors);
  const trail = new THREE.Mesh(strip, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false,
  }));
  trail.frustumCulled = false;
  parent.add(trail);
  const samples = [];
  return function draw(line, time, wide) {
    if (line) samples.unshift({ time, tip: line.at(-1).clone(), base: line[1].clone() });
    while (samples.length && (samples.length > count || samples.at(-1).time < time - .078)) samples.pop();
    trail.visible = samples.length > 1;
    if (!trail.visible) return;
    for (let i = 0; i < count; i++) {
      const { tip, base, time: stamp } = samples[Math.min(i, samples.length - 1)];
      const alpha = i < samples.length ? 1 - (time-stamp) / .078 : 0;
      position.setXYZ(i*2, tip.x, tip.y, tip.z);
      position.setXYZ(i*2+1, base.x, base.y, base.z);
      colors.setXYZW(i*2, wide ? 1 : .53, wide ? .64 : .87, wide ? .24 : 1, .52*alpha);
      colors.setXYZW(i*2+1, .1, .32, .44, 0);
    }
    position.needsUpdate = colors.needsUpdate = true;
  };
}

export function createSlash(sword, parent, monsters, cover) {
  const drawTrail = makeTrail(parent);
  const prev = edge.map(() => new V()), curr = edge.map(() => new V());
  const oldHead = new V(), oldGrip = new V(), oldQ = new THREE.Quaternion();
  const grip = new V(), q = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  const start = new V(), startQ = new THREE.Quaternion();
  const guard = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.9, -.17, -.34, 'ZXY'));
  const axis = new V(), spine = new V(), length = new V(), normal = new V(), travel = new V();
  const ready = new V(), cutPose = new THREE.Quaternion(), hand = new V();
  const touched = new Set();
  let age = 1, combo = 1, initialized = false, blocked = false, manual = false;
  let hold = 0, clock = 0, activeSound = false;
  sword.quaternion.copy(guard);

  function swing(index, physical = false) {
    combo = index;
    age = 0;
    manual = physical;
    blocked = activeSound = false;
    hold = 0;
    touched.clear();
    start.copy(sword.position);
    startQ.copy(sword.quaternion);
  }

  function pose(time, xr) {
    ready.set(0, xr ? 0 : .006*Math.sin(time*2.7), 0);
    if (blocked && !manual) {
      const recover = smoothstep(age, 0, .17);
      sword.position.copy(start).lerp(ready, recover);
      sword.quaternion.copy(startQ).slerp(guard, recover);
      return;
    }
    // Schneide in Bewegungsrichtung. Die Hand führt den Schnitt, kehrt dann in die Deckung zurück.
    const wide = combo === 3;
    const tilt = combo === 1 ? .54 : combo === 2 ? Math.PI - .44 : .07;
    axis.set(Math.cos(tilt), Math.sin(tilt), 0);
    const cut = smootherstep(age, .034, wide ? .215 : .174);
    const angle = (1 - cut*2) * (wide ? 1.39 : 1.1);
    length.copy(axis).multiplyScalar(Math.sin(angle)).setZ(-Math.cos(angle));
    spine.copy(axis).multiplyScalar(Math.cos(angle)).setZ(Math.sin(angle));
    normal.crossVectors(spine, length);
    cutPose.setFromRotationMatrix(matrix.makeBasis(spine, length, normal));
    const reach = Math.cos(angle);
    const scale = xr ? .23 : 1;
    hand.copy(axis).multiplyScalar(.29*Math.sin(angle));
    hand.x -= .13;
    hand.y -= .065;
    hand.z = -.1 - .28 * reach;
    hand.multiplyScalar(scale);
    const load = smootherstep(age, 0, .06);
    const settle = manual ? 1 : smoothstep(age, wide ? .235 : .18, wide ? .49 : .395);
    sword.position.copy(start).lerp(hand, load).lerp(ready, settle);
    sword.quaternion.copy(startQ).slerp(cutPose, load).slerp(guard, settle);
  }

  function update(dt, head, active, xr, resolve) {
    const events = [];
    if (!active || dt > .28) {
      initialized = false;
      age = 1;
      clock += dt;
      drawTrail(null, clock, false);
      if (!active) return events;
    }
    const mount = sword.parent;
    if (!initialized) {
      oldGrip.copy(mount.position);
      oldQ.copy(mount.quaternion);
      oldHead.copy(head);
    }
    const slices = Math.max(1, Math.min(24, Math.ceil(dt * 144)));
    const step = Math.min(dt, .15) / slices;
    for (let j = 1; j <= slices; j++) {
      clock += step;
      if (hold > 0) hold -= step;
      else age += step;
      pose(clock, xr);
      grip.lerpVectors(oldGrip, mount.position, j/slices);
      q.slerpQuaternions(oldQ, mount.quaternion, j/slices);
      for (let i = 0; i < edge.length; i++) {
        curr[i].copy(edge[i]).applyQuaternion(sword.quaternion).add(sword.position).applyQuaternion(q).add(grip);
      }
      travel.subVectors(curr.at(-1), prev.at(-1));
      travel.addScaledVector(oldHead, 1/slices).addScaledVector(head, -1/slices);
      const speed = travel.length() / Math.max(step, .0001);
      const physical = xr && (manual || age > .48) && speed > 1.55;
      if (physical && initialized && resolve && (!manual || age > .31)) {
        swing(1, true);
        events.push({ type: 'swing', manual: true });
      }
      const cutting = !blocked && initialized && (physical ||
        (!manual && age >= .054 && age <= (combo === 3 ? .214 : .174) && speed > .6));
      drawTrail(cutting ? curr : null, clock, combo === 3);
      if (cutting && resolve) {
        if (!activeSound) {
          activeSound = true;
          events.push({ type: 'air', combo, speed });
        }
        const hits = bladeContacts(prev, curr, monsters, cover, touched);
        for (const hit of hits) {
          if (hit.blocked) {
            blocked = true;
            hold = .038;
            if (!manual) {
              start.copy(sword.position);
              startQ.copy(sword.quaternion);
              age = 0;
            }
          } else {
            touched.add(hit.id);
            hold = .021;
          }
          const plane = new V().subVectors(curr.at(-1), curr[0]).cross(travel).normalize();
          if (plane.lengthSq() < .5) plane.set(0, 1, 0);
          events.push({ ...hit, type: 'cut', plane, direction: travel.clone().normalize(), combo, speed });
        }
      }
      for (let i = 0; i < edge.length; i++) prev[i].copy(curr[i]);
      initialized = true;
    }
    oldGrip.copy(mount.position);
    oldQ.copy(mount.quaternion);
    oldHead.copy(head);
    return events;
  }

  return { swing, update };
}
