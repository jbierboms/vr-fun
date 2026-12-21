import * as THREE from 'three';
import { createHost, randomCode } from './net.js';
import { SPAWN_R } from './models.js';
import { createWorld } from './world.js';
import { Simulation } from './simulation.js';
import { weapons } from './weapons.js';

export function startHost(hud) {
  const world = createWorld();
  const { scene, game, gunPose } = world;
  const head = new THREE.Vector3(0, 1.6, 0);
  const simulation = new Simulation(head, showState);
  let state = simulation.snapshot();
  let remotePlay = false;
  let conn = null;
  let code = randomCode();
  let netStatus = 'Verbinde mit Signaling-Server…';

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.appendChild(renderer.domElement);
  const camera = new THREE.OrthographicCamera();
  camera.position.set(0, 50, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);

  // Ein eigenes Canvas bleibt unabhängig von der Größe und Auflösung der Karte.
  const preview = document.createElement('aside');
  preview.id = 'preview';
  preview.innerHTML = '<header>VR-Vorschau <span>Warte auf Spieler</span></header>';
  const previewStatus = preview.querySelector('span');
  const monitor = new THREE.WebGLRenderer({ antialias: true });
  monitor.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  preview.appendChild(monitor.domElement);
  document.body.appendChild(preview);
  const eye = new THREE.PerspectiveCamera(70, 16 / 9, .05, 100);
  const headQ = new THREE.Quaternion();
  const gun = new THREE.Vector3(), gunQ = new THREE.Quaternion();
  eye.position.copy(head);
  gunPose.visible = false;

  function resize() {
    const a = innerWidth / innerHeight;
    renderer.setSize(innerWidth, innerHeight);
    const width = preview.clientWidth || 320;
    monitor.setSize(width, Math.round(width * 9 / 16));
    const bounds = preview.getBoundingClientRect();
    // Bei schmalen Fenstern bleibt der Spawn-Ring unterhalb der Anzeigen.
    const topInset = a < 1.45 ? Math.min(innerHeight * .33, Math.max(130, bounds.bottom)) : 0;
    const scale = 26 / Math.min(innerWidth, innerHeight - topInset);
    const w = innerWidth * scale / 2, h = (innerHeight - topInset) * scale / 2;
    Object.assign(camera, { left: -w, right: w, top: h + topInset * scale, bottom: -h, near: .1, far: 100 });
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);

  // Markierungen nur für die Draufsicht.
  const markers = new THREE.Group();
  scene.add(markers);
  function marker(geometry, color, opacity = 1) {
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity }));
    mesh.position.y = .035;
    markers.add(mesh);
    return mesh;
  }
  const player = marker(new THREE.CircleGeometry(.4, 32), 0x52dfff);
  const viewCone = marker(new THREE.CircleGeometry(2.5, 32, Math.PI / 4, Math.PI / 2), 0x43cfff, .22);
  const ghost = marker(new THREE.CircleGeometry(.43, 24), 0xff5448, .65);
  ghost.visible = false;
  const gunLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0x91f6ff }));
  markers.add(gunLine);
  const danger = marker(new THREE.RingGeometry(.49, .56, 32), 0xff5d50);
  danger.visible = false;
  const rings = new Map();

  function showState(data) {
    const countChanged = state.m.length !== data.m.length;
    state = data;
    if (!remotePlay && conn?.open) conn.send(data);
    if (world.applyState(data) || countChanged) renderHud();
    for (const [id, ring] of rings) {
      if (!world.monsters.has(id)) { markers.remove(ring); rings.delete(id); }
    }
    for (const id of world.monsters.keys()) {
      if (rings.has(id)) continue;
      const ring = danger.clone();
      ring.visible = true;
      markers.add(ring);
      rings.set(id, ring);
    }
    if (game.over) ghost.visible = false;
  }

  function command(event) {
    if (remotePlay && conn?.open) conn.send(event);
    else simulation.update(event);
  }

  function resumeHost() {
    if (remotePlay) simulation.load(state);
    remotePlay = false;
  }

  function tick() {
    if (!remotePlay) simulation.update();
  }
  setInterval(tick, 50);

  function onMessage(msg) {
    if (msg.t === 'play' && !remotePlay) {
      simulation.update();
      remotePlay = true;
      conn.send({ t: 'play', state });
    } else if (msg.t === 'pause' && remotePlay) {
      resumeHost();
      preview.classList.remove('live');
      previewStatus.textContent = 'Letzte Blickrichtung';
      conn.send(state);
    } else if (msg.t === 'state' && remotePlay) {
      showState(msg);
    } else if (msg.t === 'pose') {
      head.fromArray(msg.h);
      if (msg.q) headQ.fromArray(msg.q);
      if (msg.g && msg.gq) {
        gun.fromArray(msg.g);
        gunQ.fromArray(msg.gq);
        if (!gunPose.visible) {
          gunPose.position.copy(gun);
          gunPose.quaternion.copy(gunQ);
        }
        gunPose.visible = true;
      } else gunPose.visible = false;
      preview.classList.toggle('live', !!msg.q);
      world.equip(msg.weapon);
      const label = msg.q ? 'Live · ' + weapons[world.weapon].name : 'VR-Seite neu laden';
      if (previewStatus.textContent !== label) previewStatus.textContent = label;
    } else if (msg.t === 'hit' && !remotePlay) {
      simulation.update(msg);
    } else if (msg.t === 'shot' && !document.hidden) {
      world.attack(msg.weapon || 2, new THREE.Vector3().fromArray(msg.o),
        (msg.ends || [msg.e]).map(p => new THREE.Vector3().fromArray(p)),
        msg.impacts?.map(p => new THREE.Vector3().fromArray(p)), msg.manual);
    }
  }

  function openRoom() {
    const peer = createHost(code, {
      onReady: () => { netStatus = 'Warte auf VR-Spieler…'; renderHud(); },
      onConn: (c) => {
        conn?.close();
        resumeHost();
        conn = c;
        netStatus = 'VR-Spieler verbunden';
        renderHud();
        c.on('data', msg => { if (conn === c) onMessage(msg); });
        c.send(state);
        c.on('close', () => {
          if (conn !== c) return;
          conn = null;
          resumeHost();
          gunPose.visible = false;
          preview.classList.remove('live');
          previewStatus.textContent = 'Warte auf Spieler';
          netStatus = 'VR-Spieler getrennt. Warte…';
          renderHud();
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

  function spawnAt(angle) {
    if (!game.over) command({ t: 'spawn', x: Math.cos(angle) * SPAWN_R, z: Math.sin(angle) * SPAWN_R });
  }
  function restart() { command({ t: 'restart' }); }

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
    ghost.visible = !game.over;
    ghost.position.set(Math.cos(a) * SPAWN_R, 0.035, Math.sin(a) * SPAWN_R);
  });
  renderer.domElement.addEventListener('pointerleave', () => { ghost.visible = false; });
  renderer.domElement.addEventListener('pointerdown', (ev) => spawnAt(angleFromEvent(ev)));
  addEventListener('keydown', (ev) => {
    if (ev.code === 'Space') { ev.preventDefault(); spawnAt(Math.random() * Math.PI * 2); }
    if (ev.code === 'KeyR') restart();
  });

  // ---------- HUD ----------
  hud.classList.add('host');
  function renderHud() {
    hud.innerHTML = `
      <div class="room">Raum-Code <b class="code">${code}</b></div>
      <div class="status"></div>
      <div class="hp">VR-Spieler HP: ${game.hp}</div>
      <div>Abschüsse: ${game.score} · Monster: ${state.m.length}</div>
      ${game.over ? '<div><b>VR-Spieler besiegt!</b><br><button id="restart">Neustart (R)</button></div>' :
        '<small>Klick zum Spawnen<br>Leertaste für zufällige Position</small>'}`;
    hud.querySelector('.status').textContent = netStatus;
    const b = document.getElementById('restart');
    if (b) b.onclick = restart;
  }

  const clock = new THREE.Clock();
  const dir = new THREE.Vector3();
  const mapColor = new THREE.Color(0x0b121e);
  const sky = scene.background, fog = scene.fog;
  renderer.setAnimationLoop((now) => {
    tick();
    const dt = clock.getDelta();
    const k = 1 - Math.exp(-32 * dt);
    eye.position.lerp(head, k);
    eye.quaternion.slerp(headQ, k);
    gunPose.position.lerp(gun, k);
    gunPose.quaternion.slerp(gunQ, k);
    world.update(eye.position, eye.quaternion, dt, now / 1000);

    player.position.set(eye.position.x, .06, eye.position.z);
    viewCone.position.set(eye.position.x, .04, eye.position.z);
    eye.getWorldDirection(dir);
    viewCone.rotation.y = Math.atan2(-dir.x, -dir.z);
    gunLine.visible = gunPose.visible;
    if (gunLine.visible) {
      dir.set(0, 0, -1).applyQuaternion(gunPose.quaternion);
      const p = gunPose.position;
      const pos = gunLine.geometry.attributes.position;
      pos.setXYZ(0, p.x, .07, p.z);
      pos.setXYZ(1, p.x + 2 * dir.x, .07, p.z + 2 * dir.z);
      pos.needsUpdate = true;
    }
    for (const [id, ring] of rings) {
      const p = world.monsters.get(id).mesh.position;
      ring.position.set(p.x, .03, p.z);
    }

    scene.background = mapColor;
    scene.fog = null;
    markers.visible = true;
    world.firstPerson.visible = false;
    renderer.render(scene, camera);

    scene.background = sky;
    scene.fog = fog;
    markers.visible = false;
    world.firstPerson.visible = true;
    monitor.render(scene, eye);
  });

  openRoom();
}
