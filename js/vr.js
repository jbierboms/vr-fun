import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { joinHost } from './net.js';

export function startVR(hud, code) {
  let conn = null;
  let netStatus = 'Verbinde mit Raum ' + code + '…';
  const game = { hp: 100, score: 0, over: false };

  // ---------- Szene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  document.body.appendChild(renderer.domElement);
  document.body.appendChild(VRButton.createButton(renderer));

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(0x203040);
  scene.background = skyColor.clone();
  scene.fog = new THREE.Fog(0x203040, 15, 40);

  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 100);
  camera.position.set(0, 1.6, 0);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  scene.add(new THREE.HemisphereLight(0xbbddff, 0x334422, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(5, 10, 3);
  scene.add(sun);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x2b2b33 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const ring = new THREE.Mesh(new THREE.RingGeometry(9.9, 10.1, 128),
    new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  scene.add(ring);
  const centerMark = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.55, 48), new THREE.MeshBasicMaterial({ color: 0x3399ff }));
  centerMark.rotation.x = -Math.PI / 2;
  centerMark.position.y = 0.01;
  scene.add(centerMark);

  // ---------- Anzeige-Tafel im Raum ----------
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 512; boardCanvas.height = 256;
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8),
    new THREE.MeshBasicMaterial({ map: boardTex, transparent: true }));
  board.position.set(0, 2.6, -4);
  scene.add(board);
  function drawBoard() {
    const g = boardCanvas.getContext('2d');
    g.clearRect(0, 0, 512, 256);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#fff';
    g.font = 'bold 48px sans-serif';
    g.textAlign = 'center';
    if (game.over) {
      g.fillStyle = '#f55';
      g.fillText('GAME OVER', 256, 100);
      g.fillStyle = '#fff';
      g.font = '36px sans-serif';
      g.fillText('Abschüsse: ' + game.score, 256, 170);
    } else {
      g.fillStyle = '#f66';
      g.fillText('HP ' + game.hp, 256, 90);
      g.fillStyle = '#fff';
      g.fillText('Abschüsse ' + game.score, 256, 160);
    }
    g.font = '24px sans-serif';
    g.fillStyle = '#aaa';
    g.fillText(netStatus, 256, 225);
    boardTex.needsUpdate = true;
  }

  function renderHud() {
    hud.innerHTML = `
      <div>Raum: <b>${code}</b> · ${netStatus}</div>
      <div class="hp">HP: ${game.hp}</div>
      <div>Abschüsse: ${game.score}${game.over ? ' · <b>GAME OVER</b>' : ''}</div>
      <hr><small>VR: unten „ENTER VR“, Trigger rechts = schießen<br>
      Ohne Brille: Maus ziehen = umsehen, Klick = schießen</small>`;
    drawBoard();
  }

  // ---------- Monster ----------
  const monsters = new Map(); // id -> { mesh, target: Vector3, phase }
  const killed = new Set();   // lokal schon abgeschossen, bis der Host es bestätigt
  const monsterGroup = new THREE.Group();
  scene.add(monsterGroup);

  const skin = new THREE.MeshStandardMaterial({ color: 0x5aa83a, roughness: 0.8 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 2 });
  function makeMonster() {
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.5), skin);
    body.position.y = 0.85;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.45), skin);
    head.position.y = 1.65;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.3), skin);
    legs.position.y = 0.17;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.6), skin);
    armL.position.set(-0.42, 1.2, 0.3);
    const armR = armL.clone();
    armR.position.x = 0.42;
    const eyeGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.12, 1.7, 0.23);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    m.add(body, head, legs, armL, armR, eyeL, eyeR);
    return m;
  }

  function applyState(msg) {
    const seen = new Set();
    for (const [id, x, z] of msg.m) {
      seen.add(id);
      if (killed.has(id)) continue;
      let mon = monsters.get(id);
      if (!mon) {
        const mesh = makeMonster();
        mesh.userData.id = id;
        mesh.position.set(x, 0, z);
        monsterGroup.add(mesh);
        mon = { mesh, target: new THREE.Vector3(x, 0, z), phase: Math.random() * 10 };
        monsters.set(id, mon);
      }
      mon.target.set(x, 0, z);
    }
    for (const [id, mon] of monsters) {
      if (!seen.has(id)) { monsterGroup.remove(mon.mesh); monsters.delete(id); }
    }
    for (const id of killed) if (!seen.has(id)) killed.delete(id);

    if (msg.hp < game.hp) flash = 0.3;
    const changed = msg.hp !== game.hp || msg.score !== game.score || msg.over !== game.over;
    game.hp = msg.hp; game.score = msg.score; game.over = msg.over;
    if (changed) renderHud();
  }

  // ---------- Pistole ----------
  function makeGun() {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.6, roughness: 0.4 });
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.2), metal);
    slide.position.set(0, 0, -0.07);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.045), metal);
    grip.position.set(0, -0.06, 0.01);
    grip.rotation.x = -0.25;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.01, 0.006), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
    sight.position.set(0, 0.027, -0.16);
    g.add(slide, grip, sight);
    return g;
  }

  const muzzle = new THREE.PointLight(0xffaa44, 0, 4);
  scene.add(muzzle);

  const raycaster = new THREE.Raycaster();
  const tracers = [];
  let flash = 0;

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

  function shoot(origin, dir) {
    if (game.over) return;
    raycaster.set(origin, dir);
    const hits = raycaster.intersectObject(monsterGroup, true);
    let end = origin.clone().addScaledVector(dir, 30);
    if (hits.length) {
      end = hits[0].point;
      let o = hits[0].object;
      while (o.parent !== monsterGroup) o = o.parent;
      const id = o.userData.id;
      killed.add(id);
      monsterGroup.remove(o);
      monsters.delete(id);
      conn?.send({ t: 'hit', id });
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin, end]),
      new THREE.LineBasicMaterial({ color: 0xffee88, transparent: true }));
    scene.add(line);
    tracers.push({ line, t: 0.1 });
    muzzle.position.copy(origin);
    muzzle.intensity = 5;
    bang();
    const r = (v) => Math.round(v * 100) / 100;
    conn?.send({ t: 'shot', o: origin.toArray().map(r), e: end.toArray().map(r) });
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
        if (gunController) gunController.remove(gunController.userData.gun);
        gunController = c;
        c.userData.gun = makeGun();
        c.add(c.userData.gun);
      }
    });
    c.addEventListener('disconnected', () => {
      if (gunController === c) { c.remove(c.userData.gun); gunController = null; }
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
      shoot(raycaster.ray.origin.clone().add(new THREE.Vector3(0, -0.2, 0)), raycaster.ray.direction.clone());
    }
    down = null;
  });

  // ---------- Netzwerk ----------
  joinHost(code, {
    onOpen: (c) => {
      conn = c;
      netStatus = 'Verbunden ✔';
      renderHud();
      c.on('data', (msg) => { if (msg.t === 'state') applyState(msg); });
    },
    onClose: () => { conn = null; netStatus = 'Verbindung getrennt'; renderHud(); },
    onError: (e) => { netStatus = 'Fehler: ' + (e.type || e.message || e); renderHud(); },
  });
  renderHud();

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  const headPos = new THREE.Vector3();
  const gunPos = new THREE.Vector3();
  const gunDir = new THREE.Vector3();
  const q = new THREE.Quaternion();
  let sendTimer = 0;
  let time = 0;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    time += dt;

    if (!renderer.xr.isPresenting) camera.rotation.set(pitch, yaw, 0, 'YXZ');
    const viewCam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
    viewCam.getWorldPosition(headPos);

    const k = 1 - Math.exp(-12 * dt);
    for (const mon of monsters.values()) {
      mon.mesh.position.lerp(mon.target, k);
      mon.mesh.position.y = Math.abs(Math.sin(time * 6 + mon.phase)) * 0.08;
      mon.mesh.lookAt(headPos.x, mon.mesh.position.y, headPos.z);
    }

    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i];
      tr.t -= dt;
      tr.line.material.opacity = Math.max(0, tr.t / 0.1);
      if (tr.t <= 0) { scene.remove(tr.line); tr.line.geometry.dispose(); tracers.splice(i, 1); }
    }
    muzzle.intensity = Math.max(0, muzzle.intensity - dt * 60);

    flash = Math.max(0, flash - dt);
    scene.background.copy(skyColor).lerp(new THREE.Color(0xaa0000), flash / 0.3);

    sendTimer += dt;
    if (conn && sendTimer > 0.05) {
      sendTimer = 0;
      if (gunController) {
        gunController.getWorldPosition(gunPos);
        gunController.getWorldQuaternion(q);
      } else {
        gunPos.copy(headPos);
        viewCam.getWorldQuaternion(q);
      }
      gunDir.set(0, 0, -1).applyQuaternion(q);
      const r = (v) => Math.round(v * 100) / 100;
      conn.send({
        t: 'pose',
        h: headPos.toArray().map(r),
        g: [...gunPos.toArray(), ...gunDir.toArray()].map(r),
      });
    }

    renderer.render(scene, camera);
  });
}
