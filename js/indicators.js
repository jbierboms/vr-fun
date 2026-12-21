import * as THREE from 'three';
import { weapons } from './weapons.js';

// Echte 3D-Objekte vor beiden Augen, damit die Hinweise auch in WebXR erscheinen.
export function createIndicators(parent) {
  const panel = new THREE.Group();
  parent.add(panel);
  const overlay = { transparent: true, depthTest: false, depthWrite: false, fog: false };
  const amber = new THREE.MeshBasicMaterial({ ...overlay, color: 0xffc448 });
  const red = new THREE.MeshBasicMaterial({ ...overlay, color: 0xff493b });
  const border = new THREE.MeshBasicMaterial({ ...overlay, color: 0x170e16, opacity: .8 });
  const shape = new THREE.Shape();
  shape.moveTo(0, .033); shape.lineTo(.054, -.024);
  shape.lineTo(0, -.006); shape.lineTo(-.054, -.024);
  const geometry = new THREE.ShapeGeometry(shape);
  const arrows = [];
  function addArrow() {
    const outline = new THREE.Mesh(geometry, border);
    outline.scale.setScalar(1.28);
    outline.renderOrder = 20;
    const arrow = new THREE.Mesh(geometry, amber);
    arrow.renderOrder = 21;
    arrow.add(outline);
    panel.add(arrow);
    arrows.push(arrow);
    return arrow;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 80;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(.72, .1125),
    new THREE.MeshBasicMaterial({ ...overlay, map: texture }));
  badge.position.set(0, -.79, -1.6);
  badge.renderOrder = 22;
  panel.add(badge);
  let equipped;
  function showWeapon(slot) {
    if (slot === equipped) return;
    equipped = slot;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.font = 'bold 27px system-ui'; g.textAlign = 'center';
    for (const [id, weapon] of Object.entries(weapons)) {
      const active = Number(id) === slot;
      const x = (id - 1) * 172;
      g.fillStyle = active ? '#5df5dc' : '#091623d9';
      g.fillRect(x, 8, 166, 64);
      g.fillStyle = active ? '#081923' : '#c3d6e5';
      g.fillText(id + ' ' + weapon.name, x + 83, 50);
    }
    texture.needsUpdate = true;
  }

  const dir = new THREE.Vector3();
  let heading = 0;
  return function update(monsters, head, orientation, time, slot) {
    panel.position.copy(head);
    panel.quaternion.copy(orientation);
    showWeapon(slot);
    // Nur den horizontalen Blickwinkel verwenden. Nicken vertauscht vorne/hinten nicht.
    dir.set(0, 0, -1).applyQuaternion(orientation);
    if (Math.hypot(dir.x, dir.z) > .01) heading = Math.atan2(dir.x, -dir.z);
    let count = 0;
    for (const enemy of monsters.values()) {
      const dx = enemy.mesh.position.x - head.x, dz = enemy.mesh.position.z - head.z;
      const angle = Math.atan2(dx, -dz) - heading;
      const close = Math.hypot(dx, dz) <= 3;
      const arrow = arrows[count] || addArrow();
      arrow.visible = true;
      const front = Math.cos(angle);
      arrow.position.set(.56 * Math.sin(angle), (front > 0 ? .68 : .49) * front, -1.6);
      arrow.rotation.z = -angle;
      arrow.material = close ? red : amber;
      arrow.scale.setScalar(close ? 1.35 + .17 * Math.sin(time * 13) : 1);
      count++;
    }
    for (let i = count; i < arrows.length; i++) arrows[i].visible = false;
  };
}
