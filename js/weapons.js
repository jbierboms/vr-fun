import * as THREE from 'three';

export const weapons = {
  1: { name: 'Katana', cooldown: 205, length: 0, vibration: .5 },
  2: { name: 'Pistole', cooldown: 145, length: .18, vibration: .65 },
  3: { name: 'Shotgun', cooldown: 780, length: .63, vibration: 1 },
};

// Eine Schrotladung kann mehrere Ziele treffen, aber jedes nur einmal.
const pellets = [[0, 0], ...Array.from({ length: 12 }, (_, i) => {
  const angle = i * Math.PI / 6;
  const radius = i % 2 ? .075 : .15;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius * .78];
})];
const ray = new THREE.Raycaster();

export function fire(world, origin, aim) {
  const ids = [], ends = [], impacts = [];
  if (world.weapon === 1) return { ids, ends, impacts };
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), aim);
  const targets = new Set();
  for (const [x, y] of world.weapon === 3 ? pellets : [[0, 0]]) {
    const dir = new THREE.Vector3(x, y, -1).normalize().applyQuaternion(rotation);
    ray.set(origin, dir);
    const [hit] = ray.intersectObject(world.enemies, true);
    const end = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, 30);
    const contact = new THREE.Vector3();
    let blocked = false;
    for (const box of world.cover) {
      if (box.containsPoint(origin) || (ray.ray.intersectBox(box, contact) &&
          contact.distanceToSquared(origin) < end.distanceToSquared(origin))) {
        blocked = true;
        end.copy(box.containsPoint(origin) ? origin : contact);
      }
    }
    ends.push(end);
    if (!hit || blocked) continue;
    let root = hit.object;
    while (root.parent !== world.enemies) root = root.parent;
    if (!targets.has(root)) impacts.push(hit.point);
    targets.add(root);
  }
  for (const target of targets) ids.push(world.hit(target));
  return { ids, ends, impacts };
}
