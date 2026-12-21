import * as THREE from 'three';

// Die Zombieteile bestehen aus nicht indizierten Quadern (12 Dreiecke pro Quader).
// Die Schnittpunkte jeder Teilfläche bilden ein konvexes Polygon in der Klingenebene.
function makeCaps(mesh, point, normal) {
  const u = new THREE.Vector3(Math.abs(normal.y) > .9 ? 1 : 0, Math.abs(normal.y) > .9 ? 0 : 1, 0);
  u.cross(normal).normalize();
  const v = normal.clone().cross(u);
  const vertices = [], colors = [];
  mesh.traverse(obj => {
    if (!obj.isMesh) return;
    const position = obj.geometry.attributes.position;
    const read = i => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld).sub(point);
    for (let first = 0; first < position.count; first += 36) {
      const points = [];
      for (let i = first; i < first + 36; i += 3) {
        const face = [read(i), read(i+1), read(i+2)];
        for (let k = 0; k < 3; k++) {
          const a = face[k], b = face[(k+1)%3];
          const d = a.dot(normal), e = b.dot(normal);
          if ((d > 0) === (e > 0)) continue;
          const p = a.clone().lerp(b, d/(d-e));
          if (!points.some(q => q.distanceToSquared(p) < 1e-10)) points.push(p);
        }
      }
      if (points.length < 3) continue;
      const center = points.reduce((c, p) => c.add(p), new THREE.Vector3()).divideScalar(points.length);
      const angle = p => Math.atan2(p.dot(v)-center.dot(v), p.dot(u)-center.dot(u));
      points.sort((a, b) => angle(a) - angle(b));
      for (let i = 0; i < points.length; i++) {
        vertices.push(...center.toArray(), ...points[i].toArray(), ...points[(i+1)%points.length].toArray());
        colors.push(.02, .07, .08, .08, .61, .57, .08, .61, .57);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

// Jede Hälfte behält die Pose des Trefferbilds. Die Schnittebene folgt ihrer Bewegung.
export function cutEffects(scene) {
  const effects = [];
  function slice(mesh, point, normal, direction) {
    mesh.updateMatrixWorld(true);
    const caps = makeCaps(mesh, point, normal);
    for (const sign of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.copy(point);
      const half = mesh.clone();
      half.position.sub(point);
      const localPlane = new THREE.Plane(normal.clone().multiplyScalar(sign), 0);
      const plane = localPlane.clone().translate(point);
      const materials = new Map();
      half.traverse(obj => {
        if (!obj.isMesh) return;
        const original = obj.material;
        if (!materials.has(original)) {
          const mat = original.clone();
          mat.clippingPlanes = [plane];
          mat.transparent = true;
          materials.set(original, mat);
        }
        obj.material = materials.get(original);
      });
      const fill = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true });
      materials.set('cap', fill);
      pivot.add(half, new THREE.Mesh(caps, fill));
      scene.add(pivot);
      const velocity = normal.clone().multiplyScalar(sign * 1.22).addScaledVector(direction, .62);
      velocity.y += .55;
      const axis = direction.clone().cross(normal).normalize();
      effects.push({
        duration: .54, age: 0,
        animate(t) {
          pivot.position.copy(point).addScaledVector(velocity, t);
          pivot.position.y -= 4.9*t*t;
          pivot.setRotationFromAxisAngle(axis, sign * t * 1.8);
          pivot.updateMatrixWorld();
          plane.copy(localPlane).applyMatrix4(pivot.matrixWorld);
          for (const mat of materials.values()) mat.opacity = 1 - THREE.MathUtils.smoothstep(t, .21, .53);
        },
        dispose() {
          scene.remove(pivot);
          if (sign === -1) caps.dispose();
          for (const mat of materials.values()) mat.dispose();
        },
      });
    }
  }

  function sparks(point, direction, blocked) {
    const count = blocked ? 22 : 13;
    const array = new THREE.Float32BufferAttribute(new Float32Array(count*6), 3);
    const geo = new THREE.BufferGeometry().setAttribute('position', array);
    const mat = new THREE.LineBasicMaterial({ color: blocked ? 0xffbc56 : 0xb7faff,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.position.copy(point);
    lines.frustumCulled = false;
    scene.add(lines);
    const velocities = Array.from({ length: count }, () =>
      new THREE.Vector3().randomDirection().multiplyScalar(.7+Math.random()*1.7)
        .addScaledVector(direction, (Math.random()-.45)*5));
    effects.push({
      duration: .24, age: 0,
      animate(t) {
        velocities.forEach((v, i) => {
          const r = Math.max(0, t-.033);
          array.setXYZ(i*2, v.x*r, v.y*r-4*r*r, v.z*r);
          array.setXYZ(i*2+1, v.x*t, v.y*t-4*t*t, v.z*t);
        });
        mat.opacity = 1 - t/.24;
        array.needsUpdate = true;
      },
      dispose() { scene.remove(lines); geo.dispose(); mat.dispose(); },
    });
  }

  function update(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      effect.age += dt;
      if (effect.age >= effect.duration) {
        effect.dispose();
        effects.splice(i, 1);
      } else effect.animate(effect.age);
    }
  }
  return { slice, sparks, update };
}
