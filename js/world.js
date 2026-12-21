import * as THREE from 'three';
import { buildArena, makeZombie, makeGun } from './models.js';

// Die Brille und die Vorschau zeichnen dieselbe Welt aus den Spieldaten.
export function createWorld() {
  const scene = new THREE.Scene();
  buildArena(scene);
  const sky = scene.background.clone();
  const damageColor = new THREE.Color(0x9e2836);
  const game = { hp: 100, score: 0, over: false };
  const monsters = new Map();
  const killed = new Set();
  const enemies = new THREE.Group();
  const firstPerson = new THREE.Group();
  scene.add(enemies, firstPerson);

  const gunPose = new THREE.Group();
  const gun = makeGun();
  gunPose.add(gun);
  const muzzle = new THREE.PointLight(0xffaa44, 0, 3);
  firstPerson.add(gunPose, muzzle);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 144;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .535),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
  board.position.set(0, 2.65, -4);
  firstPerson.add(board);

  function drawBoard() {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, 512, 144);
    g.fillStyle = '#09111ee6'; g.fillRect(0, 0, 512, 144);
    g.fillStyle = game.over ? '#ff6955' : '#48e5d7'; g.fillRect(0, 0, 512, 5);
    g.textAlign = 'center';
    g.font = 'bold 45px system-ui';
    g.fillStyle = '#ff836c'; g.fillText(game.over ? 'GAME OVER' : 'HP ' + game.hp, 256, 65);
    g.font = '30px system-ui';
    g.fillStyle = '#edf7ff'; g.fillText('Abschüsse  ' + game.score, 256, 114);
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
  function shot(origin, end) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin, end]),
      new THREE.LineBasicMaterial({ color: 0xffe98a, transparent: true }));
    scene.add(line);
    tracers.push({ line, t: .14 });
    muzzle.position.copy(origin);
    kick = .12;
  }

  function update(head, dt, time) {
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
      tr.line.material.opacity = Math.max(0, tr.t / .14);
      if (tr.t <= 0) {
        scene.remove(tr.line);
        tr.line.geometry.dispose(); tr.line.material.dispose();
        tracers.splice(i, 1);
      }
    }
    muzzle.intensity = Math.max(0, (kick - .05) * 55);
    gun.rotation.x = kick;
    gun.position.z = kick * .2;
    kick = Math.max(0, kick - dt);
    scene.background.copy(sky).lerp(damageColor, flash / .3);
    flash = Math.max(0, flash - dt);
  }

  return { scene, game, gunPose, firstPerson, enemies, monsters, hit, shot, update, applyState };
}
