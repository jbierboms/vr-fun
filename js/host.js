import * as THREE from 'three';
import { createHost, randomCode } from './net.js';
import { makeAvatar } from './models.js';
import { desktopControls } from './controls.js';
import { canSpawn, RADIUS } from './arena.js';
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
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.appendChild(renderer.domElement);
  const walker = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .05, 100);
  walker.position.set(0, 1.65, 8);
  const hunter = makeAvatar(0x219cdc);
  const master = makeAvatar(0x9d58f6);
  scene.add(hunter.model, master.model, gunPose);
  const grip = new THREE.Vector3();
  let roaming = false, hunterLift = 0;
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
  monitor.localClippingEnabled = true;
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
    walker.aspect = a;
    walker.updateProjectionMatrix();
    const width = preview.clientWidth || 320;
    monitor.setSize(width, Math.round(width * 9 / 16));
    const bounds = preview.getBoundingClientRect();
    // Bei schmalen Fenstern bleibt der Spawn-Ring unterhalb der Anzeigen.
    const topInset = a < 1.65 ? Math.min(innerHeight * .38, Math.max(155, bounds.bottom)) : 0;
    const scale = 29 / Math.min(innerWidth, innerHeight - topInset);
    const w = innerWidth * scale / 2, h = (innerHeight - topInset) * scale / 2;
    Object.assign(camera, { left: -w, right: w, top: h + topInset * scale, bottom: -h, near: .1, far: 100 });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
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
  scene.add(ghost);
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
      hunterLift = msg.lift || 0;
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
    } else if (msg.t === 'swing' && !document.hidden) {
      world.swing(msg.combo, msg.manual, msg.xr);
    } else if (msg.t === 'cut' && !document.hidden) {
      world.cut({ id: msg.id, blocked: msg.blocked, point: new THREE.Vector3().fromArray(msg.p),
        plane: new THREE.Vector3().fromArray(msg.n), direction: new THREE.Vector3().fromArray(msg.d) });
    } else if (msg.t === 'shot' && !document.hidden) {
      world.attack(msg.weapon || 2, new THREE.Vector3().fromArray(msg.o),
        (msg.ends || [msg.e]).map(p => new THREE.Vector3().fromArray(p)),
        msg.impacts?.map(p => new THREE.Vector3().fromArray(p)));
    }
  }

  function openRoom() {
    const peer = createHost(code, {
      onReady: () => { netStatus = 'Warte auf den Schützen…'; renderHud(); },
      onConn: (c) => {
        conn?.close();
        resumeHost();
        conn = c;
        netStatus = 'Schütze verbunden';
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
          netStatus = 'Schütze getrennt. Warte…';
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

  function restart() { command({ t: 'restart' }); }
  function randomSpawn() {
    for (let i = 0; i < 40; i++) {
      const r = Math.sqrt(Math.random()) * RADIUS, a = Math.random() * 2 * Math.PI;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      if (canSpawn(x, z, head)) { command({ t: 'spawn', x, z }); return; }
    }
  }

  // Karte und Egoperspektive verwenden denselben Boden und dieselbe Platzierungsprüfung.
  const canvas = renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const target = new THREE.Vector3(), contact = new THREE.Vector3();
  const mouse = new THREE.Vector2(), center = new THREE.Vector2();
  let inside = false, lastMaster = -Infinity;
  function aimSpawn() {
    raycaster.setFromCamera(roaming ? center : mouse, roaming ? walker : camera);
    const ray = raycaster.ray;
    ghost.visible = false;
    if (game.over || !ray.intersectPlane(ground, target) || Math.hypot(target.x, target.z) > RADIUS) return false;
    if (roaming && world.cover.some(box => ray.intersectBox(box, contact) &&
        contact.distanceToSquared(ray.origin) < target.distanceToSquared(ray.origin))) return false;
    ghost.position.set(target.x, .046, target.z);
    ghost.visible = true;
    const valid = canSpawn(target.x, target.z, head);
    ghost.material.color.setHex(valid ? 0x41ffbf : 0xff443b);
    return valid;
  }
  function place() {
    if (aimSpawn()) command({ t: 'spawn', x: target.x, z: target.z });
  }
  function setMode(value) {
    roaming = value;
    inside = ghost.visible = false;
    if (roaming) {
      controls.capture();
      lastMaster = -Infinity;
    } else {
      controls.unlock();
      if (conn?.open) conn.send({ t: 'master', p: null });
    }
    renderHud();
  }
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.code === 'Space' && !roaming) { e.preventDefault(); if (!game.over) randomSpawn(); }
    if (e.code === 'KeyR') restart();
    if (e.code === 'KeyM') setMode(!roaming);
    if (!roaming && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) setMode(true);
  });
  const controls = desktopControls(canvas, walker, () => roaming, place);
  function point(e) {
    mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    inside = true;
  }
  canvas.addEventListener('pointermove', point);
  canvas.addEventListener('pointerleave', () => { inside = ghost.visible = false; });
  canvas.addEventListener('pointerdown', e => {
    if (!roaming && e.button === 0) { point(e); place(); }
  });

  // ---------- HUD ----------
  hud.classList.add('host');
  function renderHud() {
    hud.innerHTML = `
      <div class="room">Raum-Code <b class="code">${code}</b></div>
      <div class="status"></div>
      <div class="hp">Schütze · HP: ${game.hp}</div>
      <div>Abschüsse: ${game.score} · Monster: ${state.m.length}</div>
      ${game.over ? '<div><b>Schütze besiegt!</b><br><button id="restart">Neustart (R)</button></div>' :
        '<small>' + (roaming ? 'WASD · Shift sprinten · C ducken<br>Leertaste springen<br>Auf den Boden zielen und klicken' : 'Klick auf freien Boden<br>Leertaste für zufällige Position') + '</small>'}
      <button id="mode">${roaming ? 'Zur Karte' : 'Mitlaufen'} · M</button>`;
    hud.querySelector('#mode').onclick = () => setMode(!roaming);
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
    controls.update(dt);
    if (roaming && conn?.open && now - lastMaster >= 50) {
      conn.send({ t: 'master', p: walker.position.toArray(), yaw: controls.yaw, lift: controls.motion.feet });
      lastMaster = now;
    }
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
    gunLine.visible = gunPose.visible && world.weapon !== 1;
    if (gunLine.visible) {
      dir.set(0, 0, -1).applyQuaternion(gunPose.quaternion);
      const p = gunPose.position;
      const pos = gunLine.geometry.attributes.position;
      pos.setXYZ(0, p.x, .07, p.z);
      pos.setXYZ(1, p.x + 2 * dir.x, .07, p.z + 2 * dir.z);
      pos.needsUpdate = true;
    }
    for (const [id, ring] of rings) {
      // Das Schnitt-Ereignis kann einen Frame vor dem nächsten Spielstand eintreffen.
      const enemy = world.monsters.get(id);
      ring.visible = !!enemy;
      if (!enemy) continue;
      const p = enemy.mesh.position;
      ring.position.set(p.x, .03, p.z);
    }

    gunPose.children[0].getWorldPosition(grip);
    hunter.pose(eye.position, viewCone.rotation.y, dt, hunterLift, gunPose.visible ? grip : null);
    master.pose(walker.position, controls.yaw, dt, controls.motion.feet);
    hunter.model.visible = roaming && walker.position.distanceTo(eye.position) > .62;
    master.model.visible = false;
    if (roaming) {
      walker.updateMatrixWorld();
      controls.reticle.classList.toggle('valid', aimSpawn());
    } else if (inside) aimSpawn();
    scene.background = roaming ? sky : mapColor;
    scene.fog = roaming ? fog : null;
    markers.visible = !roaming;
    world.firstPerson.visible = false;
    const showWeapon = gunPose.visible;
    gunPose.visible = showWeapon && hunter.model.visible;
    renderer.render(scene, roaming ? walker : camera);
    gunPose.visible = showWeapon;
    hunter.model.visible = ghost.visible = false;
    master.model.visible = roaming && walker.position.distanceTo(eye.position) > .6;

    scene.background = sky;
    scene.fog = fog;
    markers.visible = false;
    world.firstPerson.visible = true;
    monitor.render(scene, eye);
  });

  openRoom();
}
