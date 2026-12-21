import * as THREE from 'three';

// Die Spur folgt der tatsächlichen Klinge, auch beim freien Schwingen des Controllers.
export function createSlash(sword, parent) {
  const count = 10;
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
  const samples = Array.from({ length: count }, () => ({
    time: -Infinity, tip: new THREE.Vector3(), base: new THREE.Vector3(),
  }));
  const rest = -.32;
  let start = rest, target = rest, age = 1;

  function swing(manual) {
    start = sword.rotation.z;
    target = manual ? rest : start > .25 ? -.98 : 1.38;
    age = 0;
  }
  function update(dt, time, active) {
    if (!active) {
      age = 1;
      trail.visible = false;
      return;
    }
    const cut = THREE.MathUtils.smootherstep(age, 0, .093);
    const settle = THREE.MathUtils.smoothstep(age, .17, .34);
    const angle = THREE.MathUtils.lerp(THREE.MathUtils.lerp(start, target, cut), rest, settle);
    const reach = target === rest ? 0 : Math.sin(cut * Math.PI);
    sword.rotation.set(-.83 - reach * .41, -.17, angle, 'ZXY');
    sword.position.z = -.065 * reach;
    age += dt;
    const current = samples.pop();
    current.time = time;
    sword.localToWorld(current.tip.set(.046, .915, 0));
    sword.localToWorld(current.base.set(0, .23, 0));
    samples.unshift(current);
    trail.visible = age < .24;
    if (!trail.visible) return;
    for (let i = 0; i < count; i++) {
      const sample = samples[i];
      const alpha = Math.max(0, 1 - (time - sample.time) / .068);
      const { tip, base } = alpha ? sample : samples[Math.max(0, i - 1)];
      position.setXYZ(i * 2, tip.x, tip.y, tip.z);
      position.setXYZ(i * 2 + 1, base.x, base.y, base.z);
      colors.setXYZW(i * 2, .26, .85, 1, .7 * alpha);
      colors.setXYZW(i * 2 + 1, 0, .4, .6, 0);
    }
    position.needsUpdate = colors.needsUpdate = true;
  }
  return { swing, update };
}
