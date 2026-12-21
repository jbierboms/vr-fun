import * as THREE from 'three';
import { createHost, randomCode } from './net.js';

const SPAWN_R = 10;   // Radius, auf dem Monster erscheinen (Meter)
const HIT_R = 0.7;    // Abstand, ab dem ein Monster den Spieler erwischt
const SPEED = 1.2;    // Meter pro Sekunde
const DAMAGE = 10;
const VIEW = 13;      // sichtbarer Radius der Top-Down-Ansicht

export function startHost(hud) {
  const state = {
    monsters: new Map(), // id -> { x, z, mesh }
    nextId: 1,
    hp: 100,
    score: 0,
    over: false,
    head: new THREE.Vector3(0, 1.6, 0),
  };
  let conn = null;
  let code = randomCode();
  let netStatus = 'Verbinde mit Signaling-Server…';

  // ---------- Netzwerk ----------
  function openRoom() {
    const peer = createHost(code, {
      onReady: () => { netStatus = 'Warte auf VR-Spieler…'; renderHud(); },
      onConn: (c) => {
        if (conn) conn.close();
        conn = c;
        netStatus = 'VR-Spieler verbunden ✔';
        renderHud();
        c.on('data', onMessage);
        c.on('close', () => {
          if (conn === c) { conn = null; netStatus = 'VR-Spieler getrennt. Warte…'; renderHud(); }
        });
      },
      onError: (e) => {
        if (e.type === 'unavailable-id') { peer.destroy(); code = randomCode(); openRoom(); return; }
        netStatus = 'Fehler: ' + e.type;
        renderHud();
      },
    });
    renderHud();
  }

  function onMessage(msg) {
    if (msg.t === 'pose') {
      state.head.set(msg.h[0], msg.h[1], msg.h[2]);
      gunLine.visible = true;
      const o = new THREE.Vector3(msg.g[0], 0.05, msg.g[2]);
      const d = new THREE.Vector3(msg.g[3], 0, msg.g[5]).normalize().multiplyScalar(2);
      gunLine.geometry.setFromPoints([o, o.clone().add(d)]);
    } else if (msg.t === 'hit') {
      const m = state.monsters.get(msg.id);
      if (m && !state.over) { removeMonster(msg.id); state.score++; renderHud(); }
    } else if (msg.t === 'shot') {
      addTracer(msg.o, msg.e);
    }
  }

  // ---------- Szene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1d22);

  const camera = new THREE.OrthographicCamera();
  camera.position.set(0, 50, 0);
  camera.up.set(0, 0, -1); // Norden (-Z, Blickrichtung VR-Start) ist oben
  camera.lookAt(0, 0, 0);

  function resize() {
    const a = innerWidth / innerHeight;
    const h = a >= 1 ? VIEW : VIEW / a;
    const w = h * a;
    Object.assign(camera, { left: -w, right: w, top: h, bottom: -h, near: 0.1, far: 100 });
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }
  resize();
  addEventListener('resize', resize);

  const grid = new THREE.GridHelper(VIEW * 2, VIEW * 2, 0x333a44, 0x2a2f36);
  scene.add(grid);

  const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo; };
  const ring = new THREE.Mesh(flat(new THREE.RingGeometry(SPAWN_R - 0.08, SPAWN_R + 0.08, 128)),
    new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
  ring.position.y = 0.01;
  scene.add(ring);

  const player = new THREE.Mesh(flat(new THREE.CircleGeometry(0.4, 32)), new THREE.MeshBasicMaterial({ color: 0x3399ff }));
  player.position.y = 0.03;
  scene.add(player);

  const gunLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x88ccff }));
  gunLine.visible = false;
  scene.add(gunLine);

  const ghost = new THREE.Mesh(flat(new THREE.CircleGeometry(0.4, 24)),
    new THREE.MeshBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.4 }));
  ghost.position.y = 0.02;
  ghost.visible = false;
  scene.add(ghost);

  const monsterGeo = flat(new THREE.CircleGeometry(0.35, 24));
  const monsterMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });

  // ---------- Monster ----------
  function spawnAt(angle) {
    if (state.over) return;
    const id = state.nextId++;
    const mesh = new THREE.Mesh(monsterGeo, monsterMat);
    const x = Math.cos(angle) * SPAWN_R, z = Math.sin(angle) * SPAWN_R;
    mesh.position.set(x, 0.04, z);
    scene.add(mesh);
    state.monsters.set(id, { x, z, mesh });
  }

  function removeMonster(id) {
    const m = state.monsters.get(id);
    if (!m) return;
    scene.remove(m.mesh);
    state.monsters.delete(id);
  }

  function restart() {
    for (const id of [...state.monsters.keys()]) removeMonster(id);
    state.hp = 100; state.score = 0; state.over = false;
    renderHud();
  }

  // ---------- Schuss-Linien ----------
  const tracers = [];
  function addTracer(o, e) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(o[0], 0.06, o[2]), new THREE.Vector3(e[0], 0.06, e[2])]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffff88, transparent: true }));
    scene.add(line);
    tracers.push({ line, t: 0.25 });
  }

  // ---------- Eingabe ----------
  const raycaster = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const tmp = new THREE.Vector3();
  function angleFromEvent(ev) {
    const ndc = new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    raycaster.ray.intersectPlane(ground, tmp);
    return Math.atan2(tmp.z, tmp.x);
  }
  renderer.domElement.addEventListener('pointermove', (ev) => {
    const a = angleFromEvent(ev);
    ghost.visible = !state.over;
    ghost.position.set(Math.cos(a) * SPAWN_R, 0.02, Math.sin(a) * SPAWN_R);
  });
  renderer.domElement.addEventListener('pointerleave', () => { ghost.visible = false; });
  renderer.domElement.addEventListener('pointerdown', (ev) => spawnAt(angleFromEvent(ev)));
  addEventListener('keydown', (ev) => {
    if (ev.code === 'Space') { ev.preventDefault(); spawnAt(Math.random() * Math.PI * 2); }
    if (ev.code === 'KeyR') restart();
  });

  // ---------- HUD ----------
  function renderHud() {
    hud.innerHTML = `
      <div>Raum-Code:</div>
      <div class="code">${code}</div>
      <div>${netStatus}</div>
      <hr>
      <div class="hp">VR-Spieler HP: ${state.hp}</div>
      <div>Abschüsse: ${state.score} · Monster: ${state.monsters.size}</div>
      ${state.over ? '<div><b>VR-Spieler besiegt! 👹</b><br><button id="restart">Neustart (R)</button></div>' : ''}
      <hr>
      <small>Klick auf die Arena: Monster am Ring spawnen<br>Leertaste: zufälliger Spawn</small>`;
    const b = document.getElementById('restart');
    if (b) b.onclick = restart;
  }

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  let sendTimer = 0;
  let lastCount = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    player.position.x = state.head.x;
    player.position.z = state.head.z;

    for (const [id, m] of state.monsters) {
      const dx = state.head.x - m.x, dz = state.head.z - m.z;
      const dist = Math.hypot(dx, dz);
      if (dist < HIT_R) {
        removeMonster(id);
        state.hp = Math.max(0, state.hp - DAMAGE);
        if (state.hp === 0) { state.over = true; for (const k of [...state.monsters.keys()]) removeMonster(k); }
        renderHud();
        continue;
      }
      m.x += (dx / dist) * SPEED * dt;
      m.z += (dz / dist) * SPEED * dt;
      m.mesh.position.x = m.x;
      m.mesh.position.z = m.z;
    }
    if (state.monsters.size !== lastCount) { lastCount = state.monsters.size; renderHud(); }

    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i];
      tr.t -= dt;
      tr.line.material.opacity = Math.max(0, tr.t / 0.25);
      if (tr.t <= 0) { scene.remove(tr.line); tr.line.geometry.dispose(); tracers.splice(i, 1); }
    }

    sendTimer += dt;
    if (conn && sendTimer > 0.05) {
      sendTimer = 0;
      const r = (v) => Math.round(v * 100) / 100;
      conn.send({
        t: 'state',
        m: [...state.monsters].map(([id, m]) => [id, r(m.x), r(m.z)]),
        hp: state.hp, score: state.score, over: state.over,
      });
    }
    renderer.render(scene, camera);
  });

  openRoom();
}
