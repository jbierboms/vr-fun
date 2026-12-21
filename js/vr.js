import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createWorld } from './world.js';
import { move } from './arena.js';
import { desktopControls } from './controls.js';
import { makeAvatar } from './models.js';
import { Simulation } from './simulation.js';
import { weapons, fire } from './weapons.js';
import { playAttack, bladeSound, enableAudio, footSound } from './sound.js';
import { Motion } from './motion.js';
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
  let masterYaw = 0, masterActive = false, masterLift = 0;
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
  renderer.localClippingEnabled = true;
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
      <small>WASD · Shift sprinten · C ducken · Esc Maus frei<br>
      Leertaste springen · 1–3 Waffenwahl<br>
      ${world.weapon === 1 ? 'Halten für Hiebe · Rechtsklick für Ausfall<br>' : 'Linksklick zum Schießen<br>'}
      VR: Stick drücken sprintet · A springt · B duckt</small>`;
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
  let held = false;

  function pulse(amount, duration) {
    gunController?.userData.source?.gamepad?.hapticActuators?.[0]?.pulse?.(amount, duration);
  }

  function scoreHit(id) {
    const hit = { t: 'hit', id };
    if (playing) simulation.update(hit);
    else conn?.send(hit);
  }

  function attack(origin, dir) {
    const now = performance.now();
    const slot = world.weapon, weapon = weapons[slot];
    if (game.over || now < readyAt[slot]) return;
    if (slot === 1) {
      combo = now - lastCut < 620 ? combo % 3 + 1 : 1;
      lastCut = now;
      readyAt[1] = now + (combo === 3 ? 295 : weapon.cooldown);
      const xr = renderer.xr.isPresenting;
      world.swing(combo, false, xr);
      conn?.send({ t: 'swing', combo, xr });
      return;
    }
    combo = 0;
    readyAt[slot] = now + weapon.cooldown;
    const muzzle = gunPose.localToWorld(new THREE.Vector3(0, 0, -weapon.length));
    const { ids, ends, impacts } = fire(world, origin, dir);
    if (ids.length > 0) {
      showFeedback('Treffer' + (ids.length > 1 ? ' × ' + ids.length : ''), 390);
      controls.reticle.classList.add('hit');
    }
    for (const id of ids) scoreHit(id);
    world.attack(slot, muzzle, ends, impacts);
    playAttack(slot, ids.length > 0);
    conn?.send({ t: 'shot', weapon: slot, o: muzzle.toArray(), ends: ends.map(p => p.toArray()),
      impacts: impacts.map(p => p.toArray()), e: ends[0].toArray() });
    pulse(weapon.vibration, slot === 3 ? 115 : 45);
  }

  function bladeEvents(events) {
    let sounded = false;
    for (const e of events) {
      if (e.type === 'swing') {
        conn?.send({ t: 'swing', combo: 1, xr: true, manual: true });
      } else if (e.type === 'air') {
        bladeSound(e);
      } else {
        const { id, point, plane, direction, blocked } = e;
        // Schnitt vor dem neuen Spielstand senden, solange die andere Seite den Gegner noch hat.
        conn?.send({ t: 'cut', id, p: point.toArray(), n: plane.toArray(), d: direction.toArray(), blocked });
        world.cut(e);
        if (!sounded) {
          bladeSound(e);
          pulse(blocked ? .65 : .95, blocked ? 34 : 62);
          sounded = true;
        }
        if (!blocked) scoreHit(id);
      }
    }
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
      if (gunController === c) { gunController = null; held = false; }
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

  const aim = new THREE.Vector3();

  // ---------- Maus, Tastatur und Fortbewegung ----------
  let dashUntil = 0, dashReady = 0, dashHit = false, dashDistance = 0;
  const xrMotion = new Motion();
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
    dashDistance = 2;
    readyAt[1] = dashUntil - 100;
  }
  const controls = desktopControls(renderer.domElement, camera,
    () => !renderer.xr.isPresenting, desktopAttack, dash);
  renderer.xr.addEventListener('sessionstart', () => {
    controls.unlock();
    xrMotion.feet = controls.motion.feet;
    rig.position.set(headPos.x, 0, headPos.z);
  });
  renderer.xr.addEventListener('sessionend', () => {
    rig.position.set(0, 0, 0);
    controls.motion.feet = xrMotion.feet;
    camera.position.set(headPos.x, 1.6 + xrMotion.feet, headPos.z);
    held = false;
  });

  function moveXR(pose, dt) {
    const { position, orientation } = pose.transform;
    headQ.set(orientation.x, orientation.y, orientation.z, orientation.w);
    move(headPos, position.x + rig.position.x - headPos.x, position.z + rig.position.z - headPos.z, xrMotion.feet);
    const axes = leftPad?.axes;
    let x = axes?.at(-2) || 0, z = axes?.at(-1) || 0;
    if (game.over || Math.hypot(x, z) < .17) x = z = 0;
    view.set(0, 0, -1).applyQuaternion(headQ).setY(0).normalize();
    const buttons = gunController?.userData.source?.gamepad?.buttons;
    const offset = xrMotion.update(headPos, dt, -view.z*x - view.x*z, view.x*x - view.z*z, {
      sprint: !!leftPad?.buttons[3]?.pressed,
      jump: !game.over && !!buttons?.[4]?.pressed,
      crouch: !!buttons?.[5]?.pressed,
      xr: true,
    }, footSound);
    headPos.y = position.y + offset;
    rig.position.set(headPos.x - position.x, offset, headPos.z - position.z);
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
        masterLift = msg.lift || 0;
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
    if (world.weapon === 1) controls.reticle.hidden = true;
    if (renderer.xr.isPresenting) {
      const pose = frame?.getViewerPose(renderer.xr.getReferenceSpace());
      if (pose) moveXR(pose, dt);
      gunPose.visible = !!gunController?.visible;
      if (gunPose.visible) {
        gunController.getWorldPosition(gunPose.position);
        gunController.getWorldQuaternion(gunPose.quaternion);
        if (held && world.weapon === 1) attack(gunPose.position, aim);
      }
    } else {
      if (dashUntil && dashDistance > 0 && !game.over) {
        // Vor dem ersten Körper abbremsen, damit die Schneide ihn noch erreichen kann.
        let step = Math.max(0, dashDistance - Math.max(0, dashUntil - stamp) * 2/145);
        for (const { mesh } of world.monsters.values()) {
          const dx = mesh.position.x - camera.position.x, dz = mesh.position.z - camera.position.z;
          const ahead = dx*dashDir.x + dz*dashDir.z;
          if (ahead <= 0 || Math.abs(dx*dashDir.z - dz*dashDir.x) > .6) continue;
          step = Math.min(step, Math.max(0, ahead - 1.24));
        }
        dashDistance -= step;
        move(camera.position, dashDir.x * step, dashDir.z * step, controls.motion.feet);
      }
      headPos.copy(camera.position);
      headQ.copy(camera.quaternion);
      gunPose.visible = true;
      const motion = controls.motion;
      const sway = motion.grounded ? Math.min(1, Math.hypot(motion.vx, motion.vz) / 4) : 0;
      const phase = motion.step * Math.PI;
      gunPose.position.set(.13 + Math.sin(phase)*.014*sway,
        -.15 + Math.cos(phase*2)*.012*sway - .008*motion.vy,
        -.26 + .012*sway).applyQuaternion(headQ).add(headPos);
      gunPose.quaternion.copy(headQ).multiply(desktopAim);
    }
    if (playing) simulation.update();

    if (!renderer.xr.isPresenting && world.weapon === 1) {
      if (!dashHit && dashUntil && stamp >= dashUntil - 100) {
        desktopAttack();
        dashHit = true;
      } else if (controls.held) desktopAttack();
      if (stamp >= dashUntil) dashUntil = 0;
    }
    masterPos.lerp(masterTarget, 1 - Math.exp(-25 * dt));
    master.model.visible = masterActive && masterPos.distanceTo(headPos) > .62;
    if (master.model.visible) master.pose(masterPos, masterYaw, dt, masterLift);
    const events = world.update(headPos, headQ, dt, now / 1000, !game.over, renderer.xr.isPresenting);
    if (events.length) bladeEvents(events);

    if (conn?.open && now - lastPose >= 49) {
      lastPose = now;
      conn.send({
        lift: renderer.xr.isPresenting ? xrMotion.feet : controls.motion.feet,
        t: 'pose', weapon: world.weapon, h: headPos.toArray(), q: headQ.toArray(),
        g: gunPose.visible ? gunPose.position.toArray() : null,
        gq: gunPose.quaternion.toArray(),
      });
    }
    renderer.render(scene, camera);
  });
}
