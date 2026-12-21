import * as THREE from 'three';
import { buildArena, makeZombie, makeWeapons, makeSleeve } from './models.js';
import { createIndicators } from './indicators.js';
import { cutEffects } from './cuts.js';
import { createSlash } from './katana.js';

// Die Brille und die Vorschau zeichnen dieselbe Welt aus den Spieldaten.
export function createWorld() {
  const scene = new THREE.Scene();
  const { cover, animateKits } = buildArena(scene);
  const sky = scene.background.clone();
  const damageColor = new THREE.Color(0x9e2836);
  const game = { hp: 100, score: 0, over: false, kits: [true, true, true] };
  const monsters = new Map();
  const killed = new Set();
  const enemies = new THREE.Group();
  const firstPerson = new THREE.Group();
  scene.add(enemies, firstPerson);

  const gunPose = new THREE.Group();
  const models = makeWeapons();
  const slash = createSlash(models[1], firstPerson, monsters, cover);
  const sleeve = makeSleeve(firstPerson, models[1]);
  const cuts = cutEffects(scene);
  let assistedXR = false;
  function swing(combo, manual, xr) {
    equip(1);
    assistedXR = xr;
    slash.swing(combo, manual);
  }
  function cut({ id, point, plane, direction, blocked }) {
    cuts.sparks(point, direction, blocked);
    const target = monsters.get(id);
    if (!target || blocked) return;
    cuts.slice(target.mesh, point, plane, direction);
    hit(target.mesh);
  }
  let weapon = 2;
  gunPose.add(models[weapon]);
  function equip(slot) {
    if (![1, 2, 3].includes(slot) || slot === weapon) return;
    gunPose.remove(models[weapon]);
    weapon = slot;
    gunPose.add(models[weapon]);
    kick = 0;
  }
  const indicators = createIndicators(firstPerson);
  const muzzle = new THREE.PointLight(0xffaa44, 0, 3);
  firstPerson.add(gunPose, muzzle);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 80;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(.72, .1125),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  board.renderOrder = 20;
  firstPerson.add(board);

  function drawBoard() {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, 512, 80);
    g.fillStyle = '#09111ee6'; g.fillRect(0, 0, 512, 80);
    g.fillStyle = game.over ? '#ff6955' : '#48e5d7'; g.fillRect(0, 0, 512, 5);
    g.textAlign = 'center';
    g.font = 'bold 34px system-ui';
    g.fillStyle = '#ff836c'; g.fillText(game.over ? 'GAME OVER' : 'HP ' + game.hp, 122, 54);
    g.fillStyle = '#edf7ff'; g.fillText('Abschüsse  ' + game.score, 372, 54);
    texture.needsUpdate = true;
  }
  drawBoard();

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.46, 20),
    new THREE.MeshBasicMaterial({ color: 0x020712, transparent: true, opacity: .63, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  let flash = 0, kick = 0;
  function remove(id) {
    const mon = monsters.get(id);
    if (!mon) return;
    enemies.remove(mon.mesh);
    scene.remove(mon.shadow);
    monsters.delete(id);
  }

  function applyState(msg) {
    const seen = new Set();
    for (const [id, x, z] of msg.m) {
      seen.add(id);
      if (killed.has(id)) continue;
      let mon = monsters.get(id);
      if (!mon) {
        mon = makeZombie(id);
        mon.mesh.position.set(x, 0, z);
        mon.target = new THREE.Vector3();
        mon.shadow = shadow.clone();
        enemies.add(mon.mesh);
        scene.add(mon.shadow);
        monsters.set(id, mon);
      }
      mon.target.set(x, 0, z);
    }
    for (const id of monsters.keys()) if (!seen.has(id)) remove(id);
    for (const id of killed) if (!seen.has(id)) killed.delete(id);
    if (msg.hp < game.hp) flash = .3;
    const changed = msg.hp !== game.hp || msg.score !== game.score || msg.over !== game.over;
    game.hp = msg.hp; game.score = msg.score; game.over = msg.over;
    if (msg.kits) game.kits = msg.kits;
    if (changed) drawBoard();
    return changed;
  }

  function hit(object) {
    while (object.parent !== enemies) object = object.parent;
    const id = object.userData.id;
    killed.add(id);
    remove(id);
    return id;
  }

  const tracers = [];
  function effect(points, color, duration) {
    if (!points.length) return;
    const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color, transparent: true, depthWrite: false }));
    scene.add(line);
    tracers.push({ line, duration, t: duration });
  }

  function attack(slot, origin, ends, impacts = []) {
    equip(slot);
    effect(ends.flatMap(end => [origin, end]), 0xffde81, .11);
    const sparks = [];
    for (const point of impacts) {
      for (let i = 0; i < 12; i++) {
        const v = new THREE.Vector3().randomDirection();
        sparks.push(point.clone().addScaledVector(v, .06), point.clone().addScaledVector(v, .13 + Math.random() * .24));
      }
    }
    effect(sparks, 0xffad48, .19);
    muzzle.position.copy(origin);
    kick = slot === 3 ? .27 : .12;
  }

  function update(head, orientation, dt, time, resolve = false, xr = assistedXR) {
    cuts.update(dt);
    animateKits(game.kits, time);
    const k = 1 - Math.exp(-18 * dt);
    for (const mon of monsters.values()) {
      const p = mon.mesh.position.lerp(mon.target, k);
      mon.mesh.rotation.y = Math.atan2(head.x - p.x, head.z - p.z);
      mon.walk(time);
      mon.shadow.position.set(p.x, .018, p.z);
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i];
      tr.t -= dt;
      tr.line.material.opacity = Math.max(0, tr.t / tr.duration);
      if (tr.t <= 0) {
        scene.remove(tr.line);
        tr.line.geometry.dispose(); tr.line.material.dispose();
        tracers.splice(i, 1);
      }
    }
    indicators(monsters, head, orientation, time, weapon);
    board.position.set(0, .87, -1.6).applyQuaternion(orientation).add(head);
    board.quaternion.copy(orientation);
    const events = slash.update(dt, head, weapon === 1 && gunPose.visible, xr, resolve);
    sleeve(weapon === 1 && gunPose.visible, head, orientation);
    const gun = models[weapon];
    if (weapon === 1) {
      muzzle.intensity = 0;
    } else {
      muzzle.intensity = Math.max(0, (kick - (weapon === 3 ? .17 : .05)) * 75);
      gun.rotation.x = kick;
      gun.position.z = kick * .24;
    }
    kick = Math.max(0, kick - dt);
    scene.background.copy(sky).lerp(damageColor, flash / .3);
    flash = Math.max(0, flash - dt);
    return events;
  }

  return { scene, game, gunPose, firstPerson, cover, enemies, monsters, hit, attack, swing, cut, update, applyState,
    equip, get weapon() { return weapon; } };
}
