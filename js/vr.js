import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createWorld } from './world.js';
import { joinHost } from './net.js';

export function startVR(hud, code) {
  let conn = null;
  let netStatus = 'Verbinde mit Raum ' + code + '…';
  const world = createWorld();
  const { scene, game, gunPose } = world;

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

  function renderHud() {
    hud.innerHTML = `
      <div>Raum: <b>${code}</b> · ${netStatus}</div>
      <div class="hp">HP: ${game.hp}</div>
      <div>Abschüsse: ${game.score}${game.over ? ' · <b>GAME OVER</b>' : ''}</div>
      <hr><small>VR: unten „ENTER VR“, Trigger rechts = schießen<br>
      Ohne Brille: Maus ziehen = umsehen, Klick = schießen</small>`;
  }

  const raycaster = new THREE.Raycaster();

  // Einfacher Schuss-Sound per WebAudio
  let audio = null;
  function bang() {
    audio ??= new AudioContext();
    const len = audio.sampleRate * 0.12;
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = audio.createBufferSource();
    src.buffer = buf;
    const gain = audio.createGain();
    gain.gain.value = 0.4;
    src.connect(gain).connect(audio.destination);
    src.start();
  }

  function shoot(rayOrigin, dir, muzzle = rayOrigin) {
    if (game.over) return;
    raycaster.set(rayOrigin, dir);
    const [hit] = raycaster.intersectObject(world.enemies, true);
    const end = hit ? hit.point : rayOrigin.clone().addScaledVector(dir, 30);
    if (hit) conn?.send({ t: 'hit', id: world.hit(hit.object) });
    world.shot(muzzle, end);
    bang();
    conn?.send({ t: 'shot', o: muzzle.toArray(), e: end.toArray() });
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
      if (gunController === c) gunController = null;
    });
    c.addEventListener('selectstart', () => {
      if (c !== gunController) return;
      const o = new THREE.Vector3(), q = new THREE.Quaternion();
      c.getWorldPosition(o);
      c.getWorldQuaternion(q);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      shoot(o.addScaledVector(dir, 0.17), dir);
      c.userData.source?.gamepad?.hapticActuators?.[0]?.pulse?.(0.7, 60);
    });
  }

  // ---------- Desktop-Fallback (ohne Brille testen) ----------
  let yaw = 0, pitch = 0, down = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; });
  el.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 4) down.moved = true;
    yaw -= e.movementX * 0.005;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.005, -1.4, 1.4);
  });
  el.addEventListener('pointerup', (e) => {
    if (down && !down.moved && !renderer.xr.isPresenting) {
      const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const muzzle = gunPose.localToWorld(new THREE.Vector3(0, 0, -.18));
      shoot(raycaster.ray.origin, raycaster.ray.direction, muzzle);
    }
    down = null;
  });

  // ---------- Netzwerk ----------
  joinHost(code, {
    onOpen: (c) => {
      conn = c;
      netStatus = 'Verbunden ✔';
      renderHud();
      c.on('data', (msg) => { if (msg.t === 'state' && world.applyState(msg)) renderHud(); });
    },
    onClose: () => { conn = null; netStatus = 'Verbindung getrennt'; renderHud(); },
    onError: (e) => { netStatus = 'Fehler: ' + (e.type || e.message || e); renderHud(); },
  });
  renderHud();

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  const headPos = new THREE.Vector3();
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
    world.update(headPos, dt, now / 1000);

    if (conn?.open && now - lastPose >= 49) {
      lastPose = now;
      conn.send({
        t: 'pose', h: headPos.toArray(), q: headQ.toArray(),
        g: gunPose.visible ? gunPose.position.toArray() : null,
        gq: gunPose.quaternion.toArray(),
      });
    }
    renderer.render(scene, camera);
  });
}
