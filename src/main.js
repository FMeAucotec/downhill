import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createTextureSuite } from './textures.js';
import { SoundEngine } from './audio.js';
import { ParticleDirector } from './particles.js';
import {
  AlpineTrack,
  COURSE_LENGTH,
  FINISH_Z,
  getTerrainHeight,
  getTerrainNormal,
  getZoneInfo,
} from './track.js';
import { DownhillPlayer, RivalManager } from './player.js';

// --- Device Capability Detection ---
const isTouchDevice =
  window.matchMedia('(pointer: coarse)').matches ||
  'ontouchstart' in window ||
  navigator.maxTouchPoints > 0;
const isIOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Prevent iOS Safari pinch-zoom & rubber-band scroll
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

// --- DOM References ---
const container = document.getElementById('canvas-container');
const bloodOverlay = document.getElementById('blood-overlay');
const boostOverlay = document.getElementById('boost-overlay');
const actionFeed = document.getElementById('action-feed');

const hudZone = document.getElementById('hud-zone');
const hudDistance = document.getElementById('hud-distance');
const hudProgressFill = document.getElementById('hud-progress-fill');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudSmashes = document.getElementById('hud-smashes');
const hudTakedowns = document.getElementById('hud-takedowns');
const hudHealthText = document.getElementById('hud-health-text');
const hudHealthBar = document.getElementById('hud-health-bar');
const hudBoostText = document.getElementById('hud-boost-text');
const hudBoostBar = document.getElementById('hud-boost-bar');
const hudSpeed = document.getElementById('hud-speed');
const hudSurface = document.getElementById('hud-surface');
const hudTime = document.getElementById('hud-time');

const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const endEyebrow = document.getElementById('end-eyebrow');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const sumDist = document.getElementById('sum-dist');
const sumScore = document.getElementById('sum-score');
const sumSpeed = document.getElementById('sum-speed');
const sumChaos = document.getElementById('sum-chaos');
const btnCheckpoint = document.getElementById('btn-checkpoint');

const lblCamera = document.getElementById('lbl-camera');
const lblQuality = document.getElementById('lbl-quality');
const lblMute = document.getElementById('lbl-mute');
const lblTilt = document.getElementById('lbl-tilt');
const steerPad = document.getElementById('steer-pad');
const steerKnob = document.getElementById('steer-knob');
const actionPad = document.getElementById('action-pad');

// --- Renderer & Scene Setup ---
function getViewportSize() {
  const vv = window.visualViewport;
  return {
    width: Math.round(vv ? vv.width : window.innerWidth),
    height: Math.round(vv ? vv.height : window.innerHeight),
  };
}

const initialSize = getViewportSize();
const renderer = new THREE.WebGLRenderer({
  antialias: !isIOS,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 2 : 2));
renderer.setSize(initialSize.width, initialSize.height);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

let isSoftwareWebGL = false;
try {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  isSoftwareWebGL = /swiftshader|llvmpipe|software/i.test(gpuName);
} catch {}

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbfd2e6, 0.00185);

const textures = createTextureSuite(renderer, isSoftwareWebGL);
if (textures.envMap) {
  scene.environment = textures.envMap;
}

const camera = new THREE.PerspectiveCamera(
  65,
  initialSize.width / initialSize.height,
  0.14,
  2100
);

// --- Post-Processing Pipeline (Desktop Ultra/High; Direct ACES on Mobile for 60 FPS) ---
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(initialSize.width, initialSize.height),
  0.22,
  0.5,
  0.88
);
composer.addPass(bloomPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

// --- Realistic Alpine Atmospheric Sky & Cirrus Clouds Dome ---
function createSkyDome() {
  const skyGeo = new THREE.SphereGeometry(1650, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.58, 0.36, -0.73).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);

        vec3 zenith = vec3(0.11, 0.27, 0.52);
        vec3 midSky = vec3(0.38, 0.58, 0.80);
        vec3 horizon = vec3(0.82, 0.88, 0.94);
        vec3 valley = vec3(0.68, 0.77, 0.86);

        vec3 col = mix(valley, horizon, smoothstep(0.34, 0.50, h));
        col = mix(col, midSky, smoothstep(0.50, 0.68, h));
        col = mix(col, zenith, smoothstep(0.68, 0.96, h));

        // High-altitude wind-swept alpine cirrus wisps
        if (d.y > 0.04) {
          vec2 skyUv = d.xz / (d.y + 0.18) * 1.8;
          float c1 = vnoise(skyUv * vec2(1.6, 3.4));
          float c2 = vnoise(skyUv * vec2(3.8, 7.2) + 4.1);
          float cirrus = smoothstep(0.54, 0.88, c1 * 0.68 + c2 * 0.35) * smoothstep(0.04, 0.28, d.y);
          col = mix(col, vec3(0.96, 0.97, 0.99), cirrus * 0.34);
        }

        float sunAmt = max(0.0, dot(d, uSunDir));
        col += vec3(1.0, 0.82, 0.58) * pow(sunAmt, 10.0) * 0.34;
        col += vec3(1.0, 0.95, 0.86) * pow(sunAmt, 120.0) * 0.85;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.9985, 0.9997, sunAmt) * 2.2;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  return mesh;
}

const skyDome = createSkyDome();
scene.add(skyDome);

// --- Low-Angle Raking Alpine Sunlight & Cool Sky Bounce ---
const hemiLight = new THREE.HemisphereLight(0xd4e8ff, 0x4f647d, 0.92);
scene.add(hemiLight);

const sunOffset = new THREE.Vector3(62, 42, -55);
const sunLight = new THREE.DirectionalLight(0xffe9cc, 2.55);
sunLight.castShadow = true;
const shadowMapRes = isTouchDevice ? 1024 : 2048;
sunLight.shadow.mapSize.set(shadowMapRes, shadowMapRes);
sunLight.shadow.camera.near = 8;
sunLight.shadow.camera.far = 210;
const shadowExtent = 46;
sunLight.shadow.camera.left = -shadowExtent;
sunLight.shadow.camera.right = shadowExtent;
sunLight.shadow.camera.top = shadowExtent;
sunLight.shadow.camera.bottom = -shadowExtent;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);

// --- Core Game Subsystems ---
const audio = new SoundEngine();
const particles = new ParticleDirector(scene, textures, {
  getHeight: getTerrainHeight,
  getNormal: getTerrainNormal,
});
const track = new AlpineTrack(scene, textures, particles);
const player = new DownhillPlayer(scene, particles, audio);
const rivals = new RivalManager(scene, particles, audio);
rivals.spawnRivals();

// --- Game State ---
const state = {
  mode: 'title',
  cameraMode: 0, // 0 = Low Action Chase, 1 = First-Person Cockpit/Helmet POV
  qualityIndex: isTouchDevice ? 1 : 0, // Mobile defaults to crisp fast 'Hoch' (real shadows, direct ACES)
  tiltEnabled: false,
  score: 0,
  combo: 1,
  comboTimer: 0,
  smashes: 0,
  takedowns: 0,
  elapsed: 0,
  shake: 0,
  bloodFlash: 0,
  endModalShown: false,
  runSeed: 1337,
};

const input = {
  up: false,
  down: false,
  left: false,
  right: false,
  space: false,
  jumpPressed: false,
  boost: false,
  autoAccel: isTouchDevice,
  steerAnalog: 0,
};

function addCallout(text, isBlood = false) {
  const el = document.createElement('div');
  el.className = `callout-item${isBlood ? ' callout-blood' : ''}`;
  el.textContent = text;
  actionFeed.appendChild(el);
  while (actionFeed.children.length > 3) {
    actionFeed.removeChild(actionFeed.firstChild);
  }
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 1250);
}

function awardPoints(basePts, label, isBlood = false) {
  const gained = Math.round(basePts * state.combo);
  state.score += gained;
  state.combo = Math.min(8, state.combo + 1);
  state.comboTimer = 4.2;
  if (label) {
    addCallout(`${label} +${gained}`, isBlood);
  }
}

function addCameraShake(amount) {
  state.shake = Math.min(1.6, state.shake + amount);
}

function triggerBloodFlash(amount = 0.75) {
  state.bloodFlash = Math.min(1.0, Math.max(state.bloodFlash, amount));
}

// --- Desktop Keyboard Controls ---
const KEY_MAP = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.mode === 'title') {
      startNewRun();
      return;
    }
    if (state.mode === 'ended' || (player.crashed && player.crashTimer > 0.6)) {
      if (player.finished) startNewRun();
      else resumeFromCheckpoint();
      return;
    }
    if (!input.space) {
      input.jumpPressed = true;
    }
    input.space = true;
    return;
  }

  if (e.code === 'KeyR') {
    startNewRun();
    return;
  }
  if (e.code === 'KeyC') {
    toggleCamera();
    return;
  }
  if (e.code === 'KeyQ') {
    cycleQuality();
    return;
  }
  if (e.code === 'KeyM') {
    toggleMute();
    return;
  }

  const mapped = KEY_MAP[e.code];
  if (mapped) {
    input[mapped] = true;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    input.space = false;
    input.jumpPressed = false;
    return;
  }
  const mapped = KEY_MAP[e.code];
  if (mapped) {
    input[mapped] = false;
  }
});

// --- Native-Feel iPhone Multi-Touch Steering & Action Engine ---
let steerTouchId = null;
let steerOriginX = 0;
let steerMaxRadius = 62;

function setSteerKnobVisual(normRight) {
  // normRight in [-1 (left) .. +1 (right)]
  if (!steerKnob) return;
  const px = Math.round(normRight * 52);
  steerKnob.style.transform = `translate(calc(-50% + ${px}px), -50%)`;
}

function handleSteerTouchUpdate(clientX) {
  const deltaRight = THREE.MathUtils.clamp((clientX - steerOriginX) / steerMaxRadius, -1, 1);
  // Positive steerAnalog in player.js = turn LEFT (-X); Negative = turn RIGHT (+X)
  input.steerAnalog = -deltaRight;
  setSteerKnobVisual(deltaRight);
}

function resetSteerTouch() {
  steerTouchId = null;
  if (!state.tiltEnabled) {
    input.steerAnalog = 0;
    setSteerKnobVisual(0);
  }
}

if (steerPad) {
  steerPad.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      audio.init();
      input.autoAccel = true;
      if (steerTouchId !== null) return;
      const t = e.changedTouches[0];
      steerTouchId = t.identifier;
      const rect = steerPad.getBoundingClientRect();
      // Center-based so tapping left/right works immediately AND sliding works proportionally!
      steerOriginX = rect.left + rect.width * 0.5;
      steerMaxRadius = Math.max(42, rect.width * 0.36);
      handleSteerTouchUpdate(t.clientX);
    },
    { passive: false }
  );
}

// Also allow dragging anywhere on the left half of the 3D canvas to steer smoothly on iPhone!
container.addEventListener(
  'touchstart',
  (e) => {
    if (state.mode !== 'playing') return;
    audio.init();
    input.autoAccel = true;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (steerTouchId === null && t.clientX < window.innerWidth * 0.52) {
        e.preventDefault();
        steerTouchId = t.identifier;
        steerOriginX = t.clientX;
        steerMaxRadius = 56;
        handleSteerTouchUpdate(t.clientX);
      }
    }
  },
  { passive: false }
);

window.addEventListener(
  'touchmove',
  (e) => {
    if (steerTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === steerTouchId) {
        e.preventDefault();
        handleSteerTouchUpdate(t.clientX);
        break;
      }
    }
  },
  { passive: false }
);

function onGlobalTouchEnd(e) {
  if (steerTouchId === null) return;
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === steerTouchId) {
      resetSteerTouch();
      break;
    }
  }
}
window.addEventListener('touchend', onGlobalTouchEnd, { passive: true });
window.addEventListener('touchcancel', onGlobalTouchEnd, { passive: true });

// Multi-touch right-thumb action buttons (Boost, Sprung/Drift, Bremse)
const actionButtons = Array.from(document.querySelectorAll('.touch-btn[data-action]'));
function syncActionTouches(e) {
  if (e.cancelable) e.preventDefault();
  audio.init();
  input.autoAccel = true;

  const activeActions = new Set();
  for (let i = 0; i < e.touches.length; i++) {
    const t = e.touches[i];
    const el = document.elementFromPoint(t.clientX, t.clientY);
    const btn = el && el.closest ? el.closest('.touch-btn[data-action]') : null;
    if (btn && btn.dataset.action) {
      activeActions.add(btn.dataset.action);
    }
  }

  const wasSpace = input.space;
  const nowSpace = activeActions.has('space');
  if (nowSpace && !wasSpace) {
    input.jumpPressed = true;
  }
  input.space = nowSpace;
  input.boost = activeActions.has('boost');
  input.down = activeActions.has('down');

  for (const btn of actionButtons) {
    btn.classList.toggle('is-pressed', activeActions.has(btn.dataset.action));
  }
}

if (actionPad) {
  actionPad.addEventListener('touchstart', syncActionTouches, { passive: false });
  actionPad.addEventListener('touchmove', syncActionTouches, { passive: false });
  actionPad.addEventListener('touchend', syncActionTouches, { passive: false });
  actionPad.addEventListener('touchcancel', syncActionTouches, { passive: false });
}

// Optional iPhone Gyro / Tilt Steering
function onDeviceOrientation(e) {
  if (!state.tiltEnabled || steerTouchId !== null) return;
  const angle = window.innerWidth > window.innerHeight ? (e.beta || 0) : (e.gamma || 0);
  const normRight = THREE.MathUtils.clamp(angle / 24, -1, 1);
  input.steerAnalog = -normRight;
  setSteerKnobVisual(normRight);
}

async function toggleTiltSteering() {
  audio.init();
  if (state.tiltEnabled) {
    state.tiltEnabled = false;
    if (lblTilt) lblTilt.textContent = 'Touch';
    input.steerAnalog = 0;
    setSteerKnobVisual(0);
    return;
  }

  try {
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      const perm = await DeviceOrientationEvent.requestPermission();
      if (perm !== 'granted') {
        addCallout('SENSOR ABGELEHNT');
        return;
      }
    }
    window.addEventListener('deviceorientation', onDeviceOrientation, true);
    state.tiltEnabled = true;
    if (lblTilt) lblTilt.textContent = 'Neigen AN';
    addCallout('NEIGUNGS-LENKUNG AKTIV!');
  } catch {
    addCallout('NEIGEN NICHT VERFÜGBAR');
  }
}

const btnTilt = document.getElementById('btn-tilt');
if (btnTilt) {
  btnTilt.addEventListener('click', toggleTiltSteering);
}

// --- Settings & Lifecycle ---
function toggleCamera() {
  state.cameraMode = state.cameraMode === 0 ? 1 : 0;
  lblCamera.textContent = state.cameraMode === 0 ? 'Verfolger' : 'Cockpit';
  if (!player.crashed) {
    player.rig.riderGroup.visible = state.cameraMode === 0;
  }
}

function applyQualityIndex(idx) {
  state.qualityIndex = idx;
  const labels = ['Ultra', 'Hoch', 'Mittel'];
  const levels = ['ultra', 'high', 'medium'];
  if (lblQuality) lblQuality.textContent = labels[idx];
  particles.setQuality(levels[idx]);
  renderer.shadowMap.enabled = idx < 2;
  renderer.shadowMap.needsUpdate = true;
  renderer.setPixelRatio(idx === 2 ? 1 : Math.min(window.devicePixelRatio || 1, 2));
}

function cycleQuality() {
  applyQualityIndex((state.qualityIndex + 1) % 3);
}

if (isSoftwareWebGL) {
  applyQualityIndex(2);
} else {
  applyQualityIndex(state.qualityIndex);
}

function toggleMute() {
  audio.init();
  const muted = audio.toggleMute();
  lblMute.textContent = muted ? '🔇' : '🔊';
}

function startNewRun() {
  audio.init();
  startOverlay.classList.remove('is-visible');
  endOverlay.classList.remove('is-visible');

  state.mode = 'playing';
  state.score = 0;
  state.combo = 1;
  state.comboTimer = 0;
  state.smashes = 0;
  state.takedowns = 0;
  state.elapsed = 0;
  state.shake = 0;
  state.bloodFlash = 0;
  state.endModalShown = false;

  resetSteerTouch();
  particles.resetDecals();
  track.buildCourse(state.runSeed);
  rivals.spawnRivals();
  player.reset(0);
  player.rig.riderGroup.visible = state.cameraMode === 0;
  snapCameraToPlayer();
}

function resumeFromCheckpoint() {
  audio.init();
  endOverlay.classList.remove('is-visible');
  state.mode = 'playing';
  state.combo = 1;
  state.bloodFlash = 0;
  state.endModalShown = false;

  resetSteerTouch();
  const cpZ = player.lastCheckpointZ || 0;
  player.reset(cpZ);
  player.rig.riderGroup.visible = state.cameraMode === 0;
  snapCameraToPlayer();
  addCallout('CHECKPOINT-START!');
}

document.getElementById('btn-start-game').addEventListener('click', startNewRun);
document.getElementById('btn-restart').addEventListener('click', startNewRun);
document.getElementById('btn-retry').addEventListener('click', () => {
  state.runSeed += 7;
  startNewRun();
});
btnCheckpoint.addEventListener('click', resumeFromCheckpoint);
document.getElementById('btn-camera').addEventListener('click', toggleCamera);
document.getElementById('btn-quality').addEventListener('click', cycleQuality);
document.getElementById('btn-mute').addEventListener('click', toggleMute);

// --- Collision & Carnage Resolution ---
function evaluateCollisions() {
  if (player.crashed || player.finished) return;

  const px = player.x;
  const py = player.y;
  const pz = player.z;

  for (let i = 0; i < track.obstacles.length; i++) {
    const ob = track.obstacles[i];
    if (!ob.active) continue;

    const dz = pz - ob.z;
    if (dz > 6 || dz < -6) continue;
    const dx = px - ob.x;

    if (ob.type === 'checkpoint' || ob.type === 'finish') {
      if (!ob.triggered && Math.abs(dz) < 2.6 && Math.abs(dx) < ob.halfWidth + 2.5) {
        ob.triggered = true;
        audio.playCheckpoint();

        if (ob.type === 'finish') {
          player.finished = true;
          awardPoints(1500, 'ZIEL ERREICHT!');
          particles.emitDebrisAndSparks(ob.x - 4, ob.y + 3, ob.z, 0, -10, 2.2, false);
          particles.emitDebrisAndSparks(ob.x + 4, ob.y + 3, ob.z, 0, -10, 2.2, false);
          showEndModal(true);
          return;
        } else {
          player.lastCheckpointZ = ob.z;
          player.health = Math.min(100, player.health + 30);
          player.boost = Math.min(100, player.boost + 35);
          awardPoints(400, 'CHECKPOINT +HEILUNG');
        }
      }
      continue;
    }

    if (ob.type === 'ramp') continue;

    if (
      ob.type === 'wood_fence' ||
      ob.type === 'wood_crate' ||
      ob.type === 'ice_gate' ||
      ob.type === 'spike_gate'
    ) {
      if (py > ob.y + 1.85) continue;

      if (Math.abs(dz) < ob.halfDepth + 0.75 && Math.abs(dx) < ob.halfWidth + 0.45) {
        if (ob.type === 'wood_fence' || ob.type === 'wood_crate') {
          ob.active = false;
          ob.mesh.visible = false;
          state.smashes++;
          particles.emitWoodSplinters(
            ob.x,
            ob.y + 0.3,
            ob.z,
            player.vx,
            player.vz,
            ob.type === 'wood_fence' ? 54 : 44,
            true
          );
          audio.playWoodSmash(1.1);
          addCameraShake(0.44);
          player.boost = Math.min(100, player.boost + 16);
          player.speed = Math.max(12, player.speed * 0.95);
          awardPoints(220, 'HOLZ-SPLITTER!');
        } else if (ob.type === 'ice_gate') {
          ob.active = false;
          ob.mesh.visible = false;
          state.smashes++;
          particles.emitIceSplinters(ob.x, ob.y + 0.4, ob.z, player.vx, player.vz, 48);
          audio.playIceShatter();
          addCameraShake(0.46);
          player.boost = Math.min(100, player.boost + 18);
          player.speed = Math.max(12, player.speed * 0.95);
          awardPoints(260, 'EIS-SPLITTER!');
        } else if (ob.type === 'spike_gate') {
          ob.active = false;
          ob.mesh.visible = false;
          state.smashes++;
          particles.emitWoodSplinters(ob.x, ob.y + 0.3, ob.z, player.vx, player.vz, 30, false);
          const edgeHit = Math.abs(dx) > ob.halfWidth * 0.58;
          const dmg = edgeHit ? 25 : 44;
          if (player.applyDamage(dmg, ob.x, ob.z, Math.sign(dx || 1) * 0.55)) {
            triggerBloodFlash(edgeHit ? 0.65 : 0.92);
            addCameraShake(0.75);
            addCallout('STACHEL-TREFFER!', true);
          }
        }
      }
      continue;
    }

    const dist = Math.hypot(dx, dz);
    const hitRadius = (ob.radius || 1.0) + 0.45;

    if (ob.type === 'barrel') {
      if (dist < hitRadius + 0.25 && py < ob.y + 1.9) {
        ob.active = false;
        ob.mesh.visible = false;
        state.smashes++;
        particles.emitBarrelExplosion(ob.x, ob.y, ob.z, player.vx * 0.4, player.vz * 0.4);
        audio.playExplosion();
        addCameraShake(0.95);

        for (const r of rivals.rivals) {
          if (!r.crashed && Math.hypot(r.x - ob.x, r.z - ob.z) < 6.5) {
            rivals.takedownRival(r, (r.x - ob.x) * 4, -18);
            state.takedowns++;
            awardPoints(550, 'SPRENG-TAKEDOWN!', true);
          }
        }

        if (player.boosting || dist > hitRadius * 0.68) {
          player.boost = Math.min(100, player.boost + 20);
          awardPoints(320, 'FASS-EXPLOSION!');
        } else if (player.applyDamage(22, ob.x, ob.z, Math.sign(dx || 1) * 0.7)) {
          triggerBloodFlash(0.62);
          awardPoints(200, 'EXPLOSIONS-STREIFER!', true);
        }
      }
      continue;
    }

    if (ob.type === 'rock' || ob.type === 'tree') {
      if (py > ob.y + (ob.type === 'rock' ? ob.radius * 1.35 : 5.5)) continue;

      if (dist < hitRadius) {
        const centerFactor = 1 - dist / hitRadius;
        const speedKmh = player.speed * 3.6;

        if (centerFactor > 0.48 && speedKmh > 54) {
          triggerBloodFlash(1.0);
          addCameraShake(1.3);
          player.triggerRagdollCrash(Math.sign(dx || 1) * 6, 4);
          return;
        } else {
          const push = Math.sign(dx || 1) * 0.95;
          if (player.applyDamage(28, ob.x, ob.z, push)) {
            if (ob.type === 'tree') {
              particles.emitWoodSplinters(
                ob.x,
                py + 0.6,
                ob.z,
                player.vx * 0.3,
                player.vz * 0.3,
                16,
                false
              );
            }
            triggerBloodFlash(0.72);
            addCameraShake(0.72);
            addCallout(ob.type === 'rock' ? 'FELS-STREIFER!' : 'BAUM-KOLLISION!', true);
          }
        }
      } else if (!ob.nearMissed && dist < hitRadius + 1.45 && dz < 0.4) {
        ob.nearMissed = true;
        player.boost = Math.min(100, player.boost + 10);
        awardPoints(140, 'KNAPP VORBEI!');
      }
    }
  }

  for (let i = 0; i < rivals.rivals.length; i++) {
    const r = rivals.rivals[i];
    if (r.crashed) continue;
    const dx = px - r.x;
    const dz = pz - r.z;
    if (Math.abs(dz) < 1.55 && Math.abs(dx) < 1.2 && Math.abs(py - r.y) < 1.8) {
      rivals.takedownRival(r, player.vx + Math.sign(-dx || 1) * 7, player.vz);
      state.takedowns++;
      player.boost = Math.min(100, player.boost + 28);
      addCameraShake(0.62);
      triggerBloodFlash(0.38);
      awardPoints(500, 'RIVALEN-TAKEDOWN!', true);
    }
  }

  if (pz <= FINISH_Z - 4 && !player.finished) {
    player.finished = true;
    awardPoints(1500, 'ZIEL ERREICHT!');
    showEndModal(true);
  }
}

function showEndModal(victory) {
  if (state.endModalShown) return;
  state.endModalShown = true;
  state.mode = 'ended';

  const distM = Math.min(COURSE_LENGTH, Math.max(0, Math.round(-player.z)));
  sumDist.textContent = `${distM} m`;
  sumScore.textContent = state.score.toLocaleString('de-DE');
  sumSpeed.textContent = `${Math.round(player.maxSpeedKmh)} km/h`;
  sumChaos.textContent = `${state.smashes} / ${state.takedowns}`;

  if (victory) {
    endEyebrow.textContent = 'ABFAHRT BEZWUNGEN';
    endTitle.textContent = 'TALSTATION ERREICHT!';
    endSubtitle.textContent = `Du hast die 3.200m Todesabfahrt in ${formatTime(state.elapsed)} überlebt!`;
    btnCheckpoint.style.display = 'none';
  } else {
    endEyebrow.textContent = 'FATALER WIPEOUT';
    endTitle.textContent = 'SCHWERER STURZ!';
    endSubtitle.textContent =
      player.lastCheckpointZ < -100
        ? 'Dein Fahrer ist im Schnee zerschellt. Starte direkt am letzten Checkpoint oder wage einen neuen Lauf!'
        : 'Dein Fahrer ist am Hang zerschellt. Wage sofort die nächste Abfahrt!';
    btnCheckpoint.style.display = 'inline-block';
  }

  endOverlay.classList.add('is-visible');
}

function formatTime(sec) {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const s = Math.floor(rem);
  const tenths = Math.floor((rem - s) * 10);
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

// --- Camera System (Punchy Close-Action Chase Cam & GoPro Cockpit POV) ---
const camPos = new THREE.Vector3(0, 4, 6);
const camLook = new THREE.Vector3(0, 1, -10);
const _helmetLocal = new THREE.Vector3();
const _helmetTarget = new THREE.Vector3();

function snapCameraToPlayer() {
  camPos.set(player.x, player.y + 2.25, player.z + 4.5);
  camLook.set(player.x, player.y + 0.5, player.z - 14);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}
snapCameraToPlayer();

function updateCamera(dt, timeSec) {
  const isPortrait = camera.aspect < 0.85;

  if (state.mode === 'title') {
    const angle = Math.sin(timeSec * 0.35) * 0.52;
    const dist = isPortrait ? 6.8 : 5.4;
    const tx = player.x + Math.sin(angle) * dist;
    const tz = player.z + Math.cos(angle) * dist;
    const ty = getTerrainHeight(tx, tz) + 2.35;
    camera.position.set(tx, ty, tz);
    camera.lookAt(player.x, player.y + 0.9, player.z - 15);
    camera.fov = isPortrait ? 72 : 63;
    camera.updateProjectionMatrix();
    return;
  }

  if (player.crashed) {
    const focus = player.ragdollPos || new THREE.Vector3(player.x, player.y, player.z);
    const desiredPos = new THREE.Vector3(focus.x + 2.0, focus.y + 3.1, focus.z + 6.0);
    const minGround = getTerrainHeight(desiredPos.x, desiredPos.z) + 1.2;
    if (desiredPos.y < minGround) desiredPos.y = minGround;

    camPos.lerp(desiredPos, Math.min(1, 5.5 * dt));
    camLook.lerp(focus, Math.min(1, 8.5 * dt));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  } else if (state.cameraMode === 1) {
    // First-Person GoPro Chest/Helmet Cockpit Cam (shows gloved hands, bars, gold fork & front wheel!)
    player.rig.riderGroup.visible = false;
    _helmetLocal.set(0, 1.44, -0.26);
    player.rig.root.localToWorld(_helmetLocal);

    _helmetTarget.set(0, 0.58, -16.0);
    player.rig.root.localToWorld(_helmetTarget);

    camera.position.copy(_helmetLocal);
    camera.lookAt(_helmetTarget);
    camera.rotateZ(-player.roll * 0.48);
  } else {
    // Low-Angle Dynamic Action Chase Cam
    player.rig.riderGroup.visible = true;
    const backX = Math.sin(player.yaw);
    const backZ = Math.cos(player.yaw);
    const distBack = (isPortrait ? 5.25 : 4.35) + (player.boosting ? 0.75 : 0);

    const desiredX = player.x + backX * distBack;
    const desiredZ = player.z + backZ * distBack;
    const terrainAtCam = getTerrainHeight(desiredX, desiredZ);
    const desiredY = Math.max(terrainAtCam + 1.35, player.y + (isPortrait ? 2.4 : 2.1));

    camPos.x = THREE.MathUtils.lerp(camPos.x, desiredX, Math.min(1, 10.5 * dt));
    camPos.y = THREE.MathUtils.lerp(camPos.y, desiredY, Math.min(1, 9.0 * dt));
    camPos.z = THREE.MathUtils.lerp(camPos.z, desiredZ, Math.min(1, 12.0 * dt));

    const lookAheadX = player.x - backX * 14.5;
    const lookAheadZ = player.z - backZ * 14.5;
    const lookAheadY = player.y - 1.25;

    camLook.x = THREE.MathUtils.lerp(camLook.x, lookAheadX, Math.min(1, 11.5 * dt));
    camLook.y = THREE.MathUtils.lerp(camLook.y, lookAheadY, Math.min(1, 9.5 * dt));
    camLook.z = THREE.MathUtils.lerp(camLook.z, lookAheadZ, Math.min(1, 11.5 * dt));

    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  if (state.shake > 0.005) {
    const s = state.shake * 0.26;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
    camera.position.z += (Math.random() - 0.5) * s;
    state.shake = Math.max(0, state.shake - 3.4 * dt);
  }

  const speedNorm = THREE.MathUtils.clamp((player.speed - 10) / 28, 0, 1);
  const baseFov =
    state.cameraMode === 1
      ? isPortrait
        ? 84
        : 76
      : isPortrait
        ? 72
        : 62;
  const targetFov = baseFov + speedNorm * 14 + (player.boosting ? 5 : 0);
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, 6 * dt));
  camera.updateProjectionMatrix();
}

// --- HUD Refresh ---
const SURFACE_LABELS = {
  snow: 'SCHNEE',
  ice: 'GLETSCHER-EIS',
  dirt: 'SCHOTTER',
  rock: 'GRANIT-FELS',
};

function updateHUD(dt) {
  const dist = Math.min(COURSE_LENGTH, Math.max(0, -player.z));
  const pct = (dist / COURSE_LENGTH) * 100;
  const zone = getZoneInfo(player.z);

  hudZone.textContent = zone.name;
  hudDistance.textContent = `${Math.round(dist)} / ${COURSE_LENGTH} m`;
  hudProgressFill.style.width = `${pct.toFixed(1)}%`;

  hudScore.textContent = state.score.toLocaleString('de-DE');
  hudCombo.textContent = `x${state.combo}`;
  hudSmashes.textContent = String(state.smashes);
  if (hudTakedowns) hudTakedowns.textContent = String(state.takedowns);

  const hp = Math.max(0, Math.round(player.health));
  hudHealthText.textContent = `${hp}%`;
  hudHealthBar.style.width = `${hp}%`;

  const bp = Math.max(0, Math.round(player.boost));
  hudBoostText.textContent = `${bp}%`;
  hudBoostBar.style.width = `${bp}%`;

  const kmh = state.mode === 'title' ? 0 : Math.round(player.speed * 3.6);
  hudSpeed.textContent = String(kmh);
  hudSurface.textContent = SURFACE_LABELS[player.surface] || 'SCHNEE';
  hudTime.textContent = formatTime(state.elapsed);

  if (state.bloodFlash > 0) {
    state.bloodFlash = Math.max(0, state.bloodFlash - 1.15 * dt);
  }
  const lowHpBlood = player.health < 40 && !player.crashed ? (40 - player.health) / 75 : 0;
  const totalBlood = Math.min(1, Math.max(state.bloodFlash, lowHpBlood));
  bloodOverlay.style.opacity = totalBlood.toFixed(3);

  boostOverlay.style.opacity = player.boosting && !player.crashed ? '1' : '0';
}

// --- Resize & iOS VisualViewport Handler ---
function handleResize() {
  const { width, height } = getViewportSize();
  if (width <= 0 || height <= 0) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  composer.setSize(width, height);
}
window.addEventListener('resize', handleResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleResize);
}

// --- Main Simulation & Render Loop ---
const clock = new THREE.Clock();
const _focusVec = new THREE.Vector3();

function stepSimulation(rawDt, timeSec) {
  const timeScale = player.crashed && player.crashTimer < 1.1 ? 0.45 : 1.0;
  const dt = rawDt * timeScale;

  if (state.mode === 'playing') {
    if (!player.crashed && !player.finished) {
      state.elapsed += rawDt;
      state.score += Math.round(player.speed * rawDt * 0.85);
    }

    if (state.comboTimer > 0) {
      state.comboTimer -= rawDt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    player.update(dt, input, track, (pts, label) => {
      awardPoints(pts, label);
    });
    rivals.update(dt, player.z);
    evaluateCollisions();

    if (player.crashed && player.crashTimer > 1.75 && !state.endModalShown) {
      showEndModal(false);
    }

    audio.updateContinuous({
      speedKmh: player.crashed ? 0 : player.speed * 3.6,
      grounded: player.grounded && !player.crashed,
      surface: player.surface,
      drifting: player.drifting,
      braking: player.braking,
      boosting: player.boosting,
    });
  } else {
    audio.updateContinuous({
      speedKmh: 0,
      grounded: false,
      surface: 'snow',
      drifting: false,
      braking: false,
      boosting: false,
    });
  }

  track.update(dt, player.z);

  if (player.crashed && player.ragdollPos) {
    _focusVec.copy(player.ragdollPos);
  } else {
    _focusVec.set(player.x, player.y, player.z);
  }

  updateCamera(rawDt, timeSec);
  particles.update(dt, _focusVec, timeSec, camera);

  skyDome.position.copy(camera.position);
  const snapX = Math.round(_focusVec.x * 2) * 0.5;
  const snapZ = Math.round((_focusVec.z - 14) * 2) * 0.5;
  const snapY = getTerrainHeight(snapX, snapZ);
  sunLight.target.position.set(snapX, snapY, snapZ);
  sunLight.position.set(snapX + sunOffset.x, snapY + sunOffset.y, snapZ + sunOffset.z);

  updateHUD(rawDt);
}

function animate() {
  requestAnimationFrame(animate);

  const rawDt = Math.min(0.05, clock.getDelta());
  const timeSec = clock.elapsedTime;
  stepSimulation(rawDt, timeSec);

  if (state.qualityIndex === 0) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

window.__DOWNHILL__ = {
  state,
  input,
  player,
  track,
  particles,
  rivals,
  startNewRun,
  resumeFromCheckpoint,
  toggleCamera,
  stepSimulation,
};

animate();
