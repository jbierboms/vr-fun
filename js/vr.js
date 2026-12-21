import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createWorld } from './world.js';
import { move } from './arena.js';
import { desktopControls } from './controls.js';
import { makeAvatar } from './models.js';
import { Simulation } from './simulation.js';
import { weapons, strike, playAttack, enableAudio } from './weapons.js';
import { joinHost } from './net.js';

export function startVR(hud, code) {
  let conn = null;
  let netStatus = 'Verbinde mit Raum ' + code + '…';
  const world = createWorld();
  const { scene, game, gunPose } = world;

  const master = makeAvatar(0x9d58f6);
  master.model.visible = false;
  scene.add(master.model);
  const masterPos = new THREE.Vector3(), masterTarget = new THREE.Vector3();
  let masterYaw = 0, masterActive = false;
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
  navigator.xr?.isSessionSupported('immersive-vr').then(supported => {
    if (supported) document.body.appendChild(VRButton.createButton(renderer));
  }).catch(() => {});

  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 100);
  camera.position.set(0, 1.6, 0);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  function select(slot) {
    held = false;
    tracking = false;
    combo = 0;
    dashUntil = 0;
    world.equip(slot);
    renderHud();
  }
  function cycle() { select(world.weapon % 3 + 1); }
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (/^(Digit|Numpad)[123]$/.test(e.code)) select(Number(e.code.at(-1)));
  });
  document.addEventListener('pointerdown', enableAudio, { once: true });

  function renderHud() {
    hud.innerHTML = `
      <div>Raum: <b>${code}</b> · ${netStatus}</div>
      ${game.over ? '<div class="hp">GAME OVER</div>' : ''}
      <div id="weapons"></div>
      <small>WASD laufen · Shift sprinten · Esc Maus frei<br>
      ${world.weapon === 1 ? 'Halten für Kombo · Rechtsklick für Ausfall<br>' : 'Linksklick zum Schießen · 1–3 Waffenwahl<br>'}
      VR: Linker Stick laufen · Griff wechselt Waffe</small>`;
    for (const [id, weapon] of Object.entries(weapons)) {
      const button = document.createElement('button');
      button.textContent = id + ' ' + weapon.name;
      button.setAttribute('aria-pressed', Number(id) === world.weapon);
      button.onclick = () => select(Number(id));
      hud.querySelector('#weapons').appendChild(button);
    }
  }

  let combo = 0, lastCut = -Infinity;
  const feedback = document.createElement('div');
  feedback.id = 'combat';
  document.body.appendChild(feedback);
  let feedbackUntil = 0;
  function showFeedback(message, duration) {
    feedback.textContent = message;
    feedbackUntil = performance.now() + duration;
  }
  const readyAt = [0, 0, 0, 0];
  let held = false, tracking = false;
  function attack(origin, dir, manual = false) {
    const now = performance.now();
    const slot = world.weapon, weapon = weapons[slot];
    if (game.over || now < readyAt[slot]) return;
    readyAt[slot] = now + weapon.cooldown;
    const muzzle = gunPose.localToWorld(new THREE.Vector3(0, 0, -weapon.length));
    if (slot === 1) {
      combo = now - lastCut < 520 ? combo % 3 + 1 : 1;
      lastCut = now;
    } else combo = 0;
    const { ids, ends, impacts } = strike(world, headPos, origin, dir, combo);
    if (ids.length > 0) {
      const title = combo === 3 ? 'Rundhieb' : slot === 1 ? 'Schnitt' : 'Treffer';
      showFeedback(title + (ids.length > 1 ? ' × ' + ids.length : ''), 390);
      controls.reticle.classList.add('hit');
    }
    for (const id of ids) {
      const hit = { t: 'hit', id };
      if (playing) simulation.update(hit);
      else conn?.send(hit);
    }
    world.attack(slot, muzzle, ends, impacts, manual, combo);
    playAttack(slot, ids.length > 0, combo);
    conn?.send({ t: 'shot', weapon: slot, manual, combo, o: muzzle.toArray(), ends: ends.map(p => p.toArray()),
      impacts: impacts.map(p => p.toArray()), e: (ends[0] || muzzle).toArray() });
    const power = slot === 1 ? (ids.length ? .95 : combo === 3 ? .48 : .24) : weapon.vibration;
    gunController?.userData.source?.gamepad?.hapticActuators?.[0]?.pulse?.(power, slot === 3 ? 115 : 45);
  }

  // ---------- VR-Controller ----------
  let gunController = null, leftPad = null;
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    rig.add(c);
    c.addEventListener('connected', (e) => {
      c.userData.source = e.data;
      if (e.data.handedness === 'left') leftPad = e.data.gamepad;
      // Pistole in die rechte Hand (oder in die erste, falls keine Seite gemeldet wird)
      if (e.data.handedness === 'right' || (!gunController && e.data.handedness !== 'left')) {
        gunController = c;
      }
    });
    c.addEventListener('disconnected', () => {
      if (c.userData.source?.handedness === 'left') leftPad = null;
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

  // ---------- Maus, Tastatur und Fortbewegung ----------
  let dashUntil = 0, dashReady = 0, dashHit = false;
  const dashDir = new THREE.Vector3(), view = new THREE.Vector3();
  function desktopAttack() {
    headPos.copy(camera.position);
    attack(headPos, camera.getWorldDirection(aim));
  }
  function dash() {
    const now = performance.now();
    if (world.weapon !== 1 || game.over || now < dashReady) return;
    camera.getWorldDirection(dashDir).setY(0).normalize();
    dashUntil = now + 145;
    dashReady = now + 1050;
    dashHit = false;
    readyAt[1] = dashUntil - 55;
  }
  const controls = desktopControls(renderer.domElement, camera,
    () => !renderer.xr.isPresenting, desktopAttack, dash);
  renderer.xr.addEventListener('sessionstart', () => {
    controls.unlock();
    rig.position.set(headPos.x, 0, headPos.z);
  });
  renderer.xr.addEventListener('sessionend', () => {
    rig.position.set(0, 0, 0);
    camera.position.set(headPos.x, 1.6, headPos.z);
    held = false;
  });

  function moveXR(pose, dt) {
    const { position, orientation } = pose.transform;
    headQ.set(orientation.x, orientation.y, orientation.z, orientation.w);
    headPos.y = position.y;
    move(headPos, position.x + rig.position.x - headPos.x, position.z + rig.position.z - headPos.z);
    if (leftPad && !game.over) {
      const axes = leftPad.axes;
      const x = axes.at(-2) || 0, z = axes.at(-1) || 0;
      const length = Math.hypot(x, z);
      if (length > .17) {
        view.set(0, 0, -1).applyQuaternion(headQ).setY(0).normalize();
        const scale = Math.min(dt, .06) * 2.45 / Math.max(1, length);
        move(headPos, (-view.z * x - view.x * z) * scale, (view.x * x - view.z * z) * scale);
      }
    }
    rig.position.set(headPos.x - position.x, 0, headPos.z - position.z);
    rig.updateMatrixWorld(true);
  }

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
    if (msg.t === 'master') {
      if (msg.p) {
        masterTarget.fromArray(msg.p);
        if (!masterActive) masterPos.copy(masterTarget);
        masterYaw = msg.yaw;
      }
      masterActive = !!msg.p;
      return;
    }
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
    onClose: () => { playing = masterActive = false; conn = null; netStatus = 'Verbindung getrennt'; renderHud(); },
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
    controls.update(dt, !game.over);
    const stamp = performance.now();
    feedback.hidden = renderer.xr.isPresenting || stamp >= feedbackUntil;
    if (feedback.hidden) controls.reticle.classList.remove('hit');
    controls.reticle.classList.toggle('charged', world.weapon === 1 && combo === 2 && stamp - lastCut < 520);
    controls.reticle.classList.toggle('cooling', world.weapon === 1 && stamp < dashReady);
    if (renderer.xr.isPresenting) {
      const pose = frame?.getViewerPose(renderer.xr.getReferenceSpace());
      if (pose) moveXR(pose, dt);
      gunPose.visible = !!gunController?.visible;
      if (gunPose.visible) {
        gunController.getWorldPosition(gunPose.position);
        gunController.getWorldQuaternion(gunPose.quaternion);
      }
    } else {
      if (stamp < dashUntil && !game.over) {
        const step = Math.min(dt, .04) * 15;
        move(camera.position, dashDir.x * step, dashDir.z * step);
      }
      headPos.copy(camera.position);
      headQ.copy(camera.quaternion);
      gunPose.visible = true;
      gunPose.position.set(.13, -.15, -.26).applyQuaternion(headQ).add(headPos);
      gunPose.quaternion.copy(headQ).multiply(desktopAim);
    }
    if (playing) simulation.update();
    katanaInput(dt);
    if (!renderer.xr.isPresenting && world.weapon === 1) {
      if (!dashHit && dashUntil && stamp >= dashUntil - 55) {
        desktopAttack();
        dashHit = true;
      } else if (controls.held) desktopAttack();
      if (stamp >= dashUntil) dashUntil = 0;
    }
    masterPos.lerp(masterTarget, 1 - Math.exp(-25 * dt));
    master.model.visible = masterActive && masterPos.distanceTo(headPos) > .62;
    if (master.model.visible) master.pose(masterPos, masterYaw, dt);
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
