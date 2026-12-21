import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createWorld } from './world.js';
import { Simulation } from './simulation.js';
import { weapons, strike, playAttack, enableAudio } from './weapons.js';
import { joinHost } from './net.js';

export function startVR(hud, code) {
  let conn = null;
  let netStatus = 'Verbinde mit Raum ' + code + '…';
  const world = createWorld();
  const { scene, game, gunPose } = world;

  const headPos = new THREE.Vector3(0, 1.6, 0);
  let playing = false;
  const simulation = new Simulation(headPos, state => {
    if (world.applyState(state)) renderHud();
    if (conn?.open) conn.send(state);
  });
  // Manche Browser stoppen bei verdecktem Fenster nur die Zeichenaufrufe.
  setInterval(() => { if (playing) simulation.update(); }, 50);

  // ---------- Szene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  document.body.appendChild(renderer.domElement);
  document.body.appendChild(VRButton.createButton(renderer));

  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 100);
  camera.position.set(0, 1.6, 0);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  function select(slot) {
    held = false;
    tracking = false;
    world.equip(slot);
    renderHud();
  }
  function cycle() { select(world.weapon % 3 + 1); }
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (/^[123]$/.test(e.key)) select(Number(e.key));
  });
  document.addEventListener('pointerdown', enableAudio, { once: true });

  function renderHud() {
    hud.innerHTML = `
      <div>Raum: <b>${code}</b> · ${netStatus}</div>
      <div class="hp">HP: ${game.hp}</div>
      <div>Abschüsse: ${game.score}${game.over ? ' · <b>GAME OVER</b>' : ''}</div>
      <div id="weapons"></div>
      <small>VR: Griff zum Wechseln · Trigger zum Angreifen<br>
      Maus ziehen zum Umsehen · Klick zum Angreifen<br>
      ${world.weapon === 1 ? 'Katana: Halten für schnelle Schlagfolgen<br>' : ''}
      Pfeile zeigen Gegner, unten bedeutet hinten</small>`;
    for (const [id, weapon] of Object.entries(weapons)) {
      const button = document.createElement('button');
      button.textContent = id + ' ' + weapon.name;
      button.setAttribute('aria-pressed', Number(id) === world.weapon);
      button.onclick = () => select(Number(id));
      hud.querySelector('#weapons').appendChild(button);
    }
  }

  const raycaster = new THREE.Raycaster();
  const readyAt = [0, 0, 0, 0];
  let held = false, tracking = false;
  function attack(origin, dir, manual = false) {
    const now = performance.now();
    const slot = world.weapon, weapon = weapons[slot];
    if (game.over || now < readyAt[slot]) return;
    readyAt[slot] = now + weapon.cooldown;
    const muzzle = gunPose.localToWorld(new THREE.Vector3(0, 0, -weapon.length));
    const { ids, ends, impacts } = strike(world, headPos, origin, dir);
    for (const id of ids) {
      const hit = { t: 'hit', id };
      if (playing) simulation.update(hit);
      else conn?.send(hit);
    }
    world.attack(slot, muzzle, ends, impacts, manual);
    playAttack(slot, ids.length > 0);
    conn?.send({ t: 'shot', weapon: slot, manual, o: muzzle.toArray(), ends: ends.map(p => p.toArray()),
      impacts: impacts.map(p => p.toArray()), e: (ends[0] || muzzle).toArray() });
    const power = slot === 1 ? (ids.length ? .95 : .24) : weapon.vibration;
    gunController?.userData.source?.gamepad?.hapticActuators?.[0]?.pulse?.(power, slot === 3 ? 115 : 45);
  }

  // ---------- VR-Controller ----------
  let gunController = null;
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    scene.add(c);
    c.addEventListener('connected', (e) => {
      c.userData.source = e.data;
      // Pistole in die rechte Hand (oder in die erste, falls keine Seite gemeldet wird)
      if (e.data.handedness === 'right' || (!gunController && e.data.handedness !== 'left')) {
        gunController = c;
      }
    });
    c.addEventListener('disconnected', () => {
      if (gunController === c) { gunController = null; held = tracking = false; }
    });
    c.addEventListener('squeezestart', cycle);
    c.addEventListener('selectstart', () => {
      if (c.userData.source?.handedness === 'left') { cycle(); return; }
      if (c !== gunController) return;
      const o = new THREE.Vector3(), q = new THREE.Quaternion();
      c.getWorldPosition(o);
      c.getWorldQuaternion(q);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      held = world.weapon === 1;
      attack(o, dir);
    });
    c.addEventListener('selectend', () => { if (c === gunController) held = false; });
  }

  const tip = new THREE.Vector3(), lastTip = new THREE.Vector3(), aim = new THREE.Vector3();
  let swinging = false;
  function katanaInput(dt) {
    if (!renderer.xr.isPresenting || !gunPose.visible || world.weapon !== 1) {
      tracking = false;
      return;
    }
    // Aus der unveränderten Controller-Pose messen, nie aus der Schlaganimation.
    tip.set(.23, .58, -.69).applyQuaternion(gunPose.quaternion).add(gunPose.position);
    const speed = tracking && dt > 0 && dt < .1 ? tip.distanceTo(lastTip) / dt : 0;
    if (held) {
      attack(gunPose.position, aim.set(0, 0, -1).applyQuaternion(gunPose.quaternion));
    } else if (speed > 1.65 && !swinging) {
      swinging = true;
      attack(gunPose.position, aim.subVectors(tip, headPos).normalize(), true);
    }
    if (speed < .85) swinging = false;
    lastTip.copy(tip);
    tracking = true;
  }

  // ---------- Desktop-Fallback (ohne Brille testen) ----------
  let yaw = 0, pitch = 0, down = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    down = { x: e.clientX, y: e.clientY, moved: false, time: performance.now() };
  });
  function release() { down = null; held = tracking = false; }
  addEventListener('blur', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 4) down.moved = true;
    yaw -= e.movementX * 0.005;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.005, -1.4, 1.4);
  });
  function desktopAttack(x, y) {
    const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    attack(raycaster.ray.origin, raycaster.ray.direction);
  }
  el.addEventListener('pointerup', (e) => {
    if (down && !down.moved && !renderer.xr.isPresenting) desktopAttack(e.clientX, e.clientY);
    down = null;
  });

  // ---------- Netzwerk ----------
  // Der Schütze berechnet Gegner und Schaden direkt. Ein pausierter PC
  // verzögert damit nur seine eigene Darstellung, nicht den Kampf in VR.
  function requestControl() {
    if (conn?.open) conn.send({ t: document.hidden && !renderer.xr.isPresenting ? 'pause' : 'play' });
  }
  document.addEventListener('visibilitychange', requestControl);
  renderer.xr.addEventListener('sessionstart', requestControl);
  renderer.xr.addEventListener('sessionend', requestControl);
  function receive(msg) {
    if (msg.t === 'play') {
      simulation.load(msg.state);
      playing = true;
      if (world.applyState(msg.state)) renderHud();
    } else if (msg.t === 'state') {
      playing = false;
      if (world.applyState(msg)) renderHud();
    } else if (playing && (msg.t === 'spawn' || msg.t === 'restart')) {
      simulation.update(msg);
    }
  }
  joinHost(code, {
    onOpen: (c) => {
      conn = c;
      netStatus = 'Verbunden ✔';
      renderHud();
      c.on('data', receive);
      requestControl();
    },
    onClose: () => { playing = false; conn = null; netStatus = 'Verbindung getrennt'; renderHud(); },
    onError: (e) => { netStatus = 'Fehler: ' + (e.type || e.message || e); renderHud(); },
  });
  renderHud();

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  const headQ = new THREE.Quaternion();
  const desktopAim = new THREE.Quaternion().setFromEuler(new THREE.Euler(.075, .085, 0));
  let lastPose = -Infinity;

  renderer.setAnimationLoop((now, frame) => {
    const dt = clock.getDelta();
    if (renderer.xr.isPresenting) {
      const pose = frame?.getViewerPose(renderer.xr.getReferenceSpace());
      if (pose) {
        const { position, orientation } = pose.transform;
        headPos.copy(position);
        headQ.set(orientation.x, orientation.y, orientation.z, orientation.w);
      }
      gunPose.visible = !!gunController?.visible;
      if (gunPose.visible) {
        gunController.getWorldPosition(gunPose.position);
        gunController.getWorldQuaternion(gunPose.quaternion);
      }
    } else {
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      headPos.copy(camera.position);
      headQ.copy(camera.quaternion);
      gunPose.visible = true;
      gunPose.position.set(.13, -.15, -.26).applyQuaternion(headQ).add(headPos);
      gunPose.quaternion.copy(headQ).multiply(desktopAim);
    }
    if (playing) simulation.update();
    katanaInput(dt);
    if (!renderer.xr.isPresenting && down && !down.moved && world.weapon === 1 && performance.now() - down.time > 120) {
      desktopAttack(down.x, down.y);
    }
    world.update(headPos, headQ, dt, now / 1000);

    if (conn?.open && now - lastPose >= 49) {
      lastPose = now;
      conn.send({
        t: 'pose', weapon: world.weapon, h: headPos.toArray(), q: headQ.toArray(),
        g: gunPose.visible ? gunPose.position.toArray() : null,
        gq: gunPose.quaternion.toArray(),
      });
    }
    renderer.render(scene, camera);
  });
}
