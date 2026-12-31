import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getTerrainHeight,
  getTrailCenterX,
  getTrailSlopeX,
  getSurfaceType,
  COURSE_LENGTH,
} from './track.js';

let _cachedKnobGeo = null;
function getTireKnobsGeometry() {
  if (_cachedKnobGeo) return _cachedKnobGeo;
  const parts = [];
  const count = 28;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // Center tread lug + alternating side shoulder lugs
    const lug = new THREE.BoxGeometry(0.11, 0.024, 0.042);
    lug.rotateX(-a);
    lug.translate(0, Math.sin(a) * 0.445, Math.cos(a) * 0.445);
    parts.push(lug);

    const side = i % 2 === 0 ? 0.055 : -0.055;
    const shoulder = new THREE.BoxGeometry(0.036, 0.026, 0.038);
    shoulder.rotateX(-a);
    shoulder.translate(side, Math.sin(a) * 0.435, Math.cos(a) * 0.435);
    parts.push(shoulder);
  }
  _cachedKnobGeo = mergeGeometries(parts, false);
  return _cachedKnobGeo;
}

export function createBikeAndRider(jerseyHex = 0xc92218, helmetHex = 0x181c22) {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const matFrame = new THREE.MeshStandardMaterial({
    color: jerseyHex,
    roughness: 0.24,
    metalness: 0.62,
  });
  const matCarbon = new THREE.MeshStandardMaterial({
    color: 0x171a1f,
    roughness: 0.34,
    metalness: 0.48,
  });
  const matAlloy = new THREE.MeshStandardMaterial({
    color: 0x9aa2ad,
    roughness: 0.22,
    metalness: 0.88,
  });
  const matGoldStanchion = new THREE.MeshStandardMaterial({
    color: 0xd49b2a,
    roughness: 0.16,
    metalness: 0.9,
  });
  const matForkLower = new THREE.MeshStandardMaterial({
    color: 0x20242b,
    roughness: 0.3,
    metalness: 0.55,
  });
  const matTire = new THREE.MeshStandardMaterial({
    color: 0x151619,
    roughness: 0.92,
    metalness: 0.04,
  });
  const matGrip = new THREE.MeshStandardMaterial({
    color: 0x22252a,
    roughness: 0.88,
  });
  const matGlove = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    roughness: 0.72,
  });
  const matRotor = new THREE.MeshStandardMaterial({
    color: 0xc2cad2,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.9,
  });

  function buildWheel() {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.088, 12, 28), matTire);
    tire.rotation.y = Math.PI * 0.5;
    tire.castShadow = true;
    wheelGroup.add(tire);

    const knobs = new THREE.Mesh(getTireKnobsGeometry(), matTire);
    wheelGroup.add(knobs);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.024, 8, 24), matCarbon);
    rim.rotation.y = Math.PI * 0.5;
    wheelGroup.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.15, 12), matAlloy);
    hub.rotation.z = Math.PI * 0.5;
    wheelGroup.add(hub);

    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.01, 16), matRotor);
    rotor.rotation.z = Math.PI * 0.5;
    rotor.position.x = -0.065;
    wheelGroup.add(rotor);

    const spokeGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.55, 4);
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(spokeGeo, matAlloy);
      sp.rotation.x = (i * Math.PI) / 8;
      wheelGroup.add(sp);
    }
    return wheelGroup;
  }

  const frontWheel = buildWheel();
  frontWheel.position.set(0, 0.44, -0.86);
  chassis.add(frontWheel);

  const rearWheel = buildWheel();
  rearWheel.position.set(0, 0.44, 0.82);
  chassis.add(rearWheel);

  // Curved Hydroformed Carbon Downhill Frame
  function addCurvedTube(pts, radius, mat) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 12, radius, 8, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    chassis.add(mesh);
  }

  addCurvedTube(
    [
      new THREE.Vector3(0, 0.46, 0.14),
      new THREE.Vector3(0, 0.53, -0.18),
      new THREE.Vector3(0, 0.84, -0.56),
    ],
    0.048,
    matFrame
  );
  addCurvedTube(
    [
      new THREE.Vector3(0, 0.90, 0.28),
      new THREE.Vector3(0, 0.92, -0.12),
      new THREE.Vector3(0, 0.99, -0.53),
    ],
    0.038,
    matFrame
  );
  addCurvedTube(
    [new THREE.Vector3(0, 0.46, 0.14), new THREE.Vector3(0, 0.96, 0.30)],
    0.034,
    matCarbon
  );
  addCurvedTube(
    [new THREE.Vector3(0, 0.81, -0.57), new THREE.Vector3(0, 1.02, -0.52)],
    0.048,
    matCarbon
  );

  // Swingarm stays & coil shock
  for (const sx of [-0.08, 0.08]) {
    addCurvedTube(
      [new THREE.Vector3(sx * 0.5, 0.47, 0.16), new THREE.Vector3(sx, 0.44, 0.82)],
      0.022,
      matCarbon
    );
    addCurvedTube(
      [new THREE.Vector3(sx * 0.4, 0.84, 0.26), new THREE.Vector3(sx, 0.46, 0.82)],
      0.019,
      matFrame
    );
  }
  addCurvedTube(
    [new THREE.Vector3(0, 0.54, 0.16), new THREE.Vector3(0, 0.76, -0.14)],
    0.036,
    matGoldStanchion
  );

  // Crankset & Saddle
  const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.016, 14), matCarbon);
  chainring.rotation.z = Math.PI * 0.5;
  chainring.position.set(0.055, 0.46, 0.14);
  chassis.add(chainring);

  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.048, 0.27), matCarbon);
  saddle.position.set(0, 0.99, 0.33);
  saddle.rotation.x = 0.2;
  chassis.add(saddle);

  // --- High-Detail Dual-Crown Fork & First-Person Cockpit (steerGroup) ---
  const steerGroup = new THREE.Group();
  steerGroup.position.set(0, 0.94, -0.54);
  chassis.add(steerGroup);

  // Upper & lower triple-clamp crowns
  for (const cy of [0.07, -0.11]) {
    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.028, 0.08), matCarbon);
    crown.position.set(0, cy, -0.03);
    steerGroup.add(crown);
  }

  // Kashima gold upper stanchions + cast lower fork legs + arch + mudguard
  for (const side of [-0.09, 0.09]) {
    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.021, 0.42, 10),
      matGoldStanchion
    );
    upper.position.set(side, -0.08, -0.07);
    upper.rotation.x = 0.44;
    upper.castShadow = true;
    steerGroup.add(upper);

    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 10), matFrame);
    bumper.position.set(side, -0.03, -0.045);
    bumper.rotation.x = 0.44;
    steerGroup.add(bumper);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.025, 0.46, 10), matForkLower);
    lower.position.set(side, -0.36, -0.21);
    lower.rotation.x = 0.44;
    lower.castShadow = true;
    steerGroup.add(lower);
  }

  // Fork arch & front MTB mudguard
  const mudguard = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.016, 0.34), matCarbon);
  mudguard.position.set(0, -0.23, -0.20);
  mudguard.rotation.x = 0.32;
  steerGroup.add(mudguard);

  // Number plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.16, 0.018), matFrame);
  plate.position.set(0, 0.02, -0.09);
  plate.rotation.x = 0.36;
  steerGroup.add(plate);

  // Direct-mount stem + swept carbon riser handlebar
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.08), matAlloy);
  stem.position.set(0, 0.105, -0.02);
  steerGroup.add(stem);

  const barCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.40, 0.145, 0.045),
    new THREE.Vector3(-0.18, 0.135, 0.0),
    new THREE.Vector3(0, 0.118, -0.015),
    new THREE.Vector3(0.18, 0.135, 0.0),
    new THREE.Vector3(0.40, 0.145, 0.045),
  ]);
  const handlebar = new THREE.Mesh(new THREE.TubeGeometry(barCurve, 16, 0.016, 8, false), matCarbon);
  handlebar.castShadow = true;
  steerGroup.add(handlebar);

  // Ergonomic Rubber Grips, Hydraulic Brake Levers & Gloved Rider Hands (visible in Helmet POV!)
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.14, 10), matGrip);
    grip.rotation.z = Math.PI * 0.5;
    grip.rotation.y = side * -0.18;
    grip.position.set(side * 0.34, 0.144, 0.034);
    steerGroup.add(grip);

    // Hydraulic brake master cylinder & alloy lever blade
    const master = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.032, 0.055), matCarbon);
    master.position.set(side * 0.25, 0.14, -0.01);
    steerGroup.add(master);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.01, 0.018), matAlloy);
    blade.position.set(side * 0.31, 0.125, -0.048);
    blade.rotation.y = side * 0.24;
    steerGroup.add(blade);

    // Sculpted gloved hand + fingers + index finger on brake lever!
    const handGroup = new THREE.Group();
    handGroup.position.set(side * 0.335, 0.15, 0.045);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.045, 0.085), matGlove);
    palm.rotation.x = -0.35;
    handGroup.add(palm);

    const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.024, 0.035), matFrame);
    knuckles.position.set(0, 0.024, -0.015);
    handGroup.add(knuckles);

    const indexFinger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.055, 4, 6), matGlove);
    indexFinger.rotation.x = Math.PI * 0.45;
    indexFinger.position.set(side * -0.025, -0.018, -0.065);
    handGroup.add(indexFinger);

    steerGroup.add(handGroup);
  }

  // --- Anatomical Armored 3D Downhill Rider ---
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, 0.98, 0.14);
  chassis.add(riderGroup);

  const matJersey = new THREE.MeshStandardMaterial({
    color: jerseyHex,
    roughness: 0.68,
    metalness: 0.05,
  });
  const matPants = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.78,
  });
  const matArmor = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.42,
    metalness: 0.3,
  });
  const matHelmet = new THREE.MeshStandardMaterial({
    color: helmetHex,
    roughness: 0.24,
    metalness: 0.45,
  });
  const matGoggles = new THREE.MeshStandardMaterial({
    color: 0xff6210,
    roughness: 0.08,
    metalness: 0.88,
    envMapIntensity: 2.2,
  });

  // Pelvis / Shorts
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.22), matPants);
  pelvis.position.set(0, 0.04, 0.06);
  pelvis.rotation.x = -0.25;
  pelvis.castShadow = true;
  riderGroup.add(pelvis);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.08, 0.04);
  riderGroup.add(torsoPivot);

  // Athletic tapered chest/jacket + articulated spine protector
  const lowerTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.14, 0.24, 10), matJersey);
  lowerTorso.position.set(0, 0.12, -0.06);
  lowerTorso.rotation.x = -0.64;
  lowerTorso.scale.set(1.15, 1, 0.82);
  lowerTorso.castShadow = true;
  torsoPivot.add(lowerTorso);

  const upperChest = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.165, 0.26, 10), matJersey);
  upperChest.position.set(0, 0.28, -0.20);
  upperChest.rotation.x = -0.68;
  upperChest.scale.set(1.24, 1, 0.82);
  upperChest.castShadow = true;
  torsoPivot.add(upperChest);

  // Segmented Spine Armor & Hydration Pack
  for (let s = 0; s < 4; s++) {
    const plateSeg = new THREE.Mesh(new THREE.BoxGeometry(0.18 - s * 0.012, 0.08, 0.06), matArmor);
    plateSeg.position.set(0, 0.36 - s * 0.065, -0.09 + s * 0.055);
    plateSeg.rotation.x = -0.66;
    torsoPivot.add(plateSeg);
  }

  // Sculpted Full-Face MTB Helmet (shell, aero ridge, chin bar, visor, goggles, strap)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.48, -0.36);
  torsoPivot.add(headGroup);

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), matHelmet);
  shell.scale.set(0.94, 1.0, 1.18);
  shell.castShadow = true;
  headGroup.add(shell);

  const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.19), matHelmet);
  jawL.position.set(-0.095, -0.055, -0.06);
  jawL.rotation.y = 0.18;
  headGroup.add(jawL);

  const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.19), matHelmet);
  jawR.position.set(0.095, -0.055, -0.06);
  jawR.rotation.y = -0.18;
  headGroup.add(jawR);

  const chinVent = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.085, 0.09), matArmor);
  chinVent.position.set(0, -0.07, -0.145);
  headGroup.add(chinVent);

  const visorPeak = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.21), matJersey);
  visorPeak.position.set(0, 0.115, -0.12);
  visorPeak.rotation.x = 0.18;
  headGroup.add(visorPeak);

  const goggleStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.048, 14), matArmor);
  goggleStrap.scale.set(0.97, 1, 1.19);
  goggleStrap.position.y = 0.015;
  headGroup.add(goggleStrap);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.075, 0.055), matGoggles);
  goggles.position.set(0, 0.015, -0.158);
  headGroup.add(goggles);

  // Two-Segment Arms (Shoulder + Upper Arm + Elbow Pad + Forearm reaching Grips)
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.078, 8, 8), matArmor);
    shoulder.position.set(side * 0.23, 0.34, -0.25);
    torsoPivot.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.26, 8), matJersey);
    upperArm.position.set(side * 0.29, 0.26, -0.35);
    upperArm.rotation.set(-0.75, 0, side * -0.32);
    upperArm.castShadow = true;
    torsoPivot.add(upperArm);

    const elbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), matArmor);
    elbowPad.position.set(side * 0.34, 0.19, -0.45);
    torsoPivot.add(elbowPad);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.26, 8), matJersey);
    forearm.position.set(side * 0.34, 0.14, -0.56);
    forearm.rotation.set(-1.18, 0, side * 0.05);
    forearm.castShadow = true;
    torsoPivot.add(forearm);
  }

  // Two-Segment Articulated Legs (Thigh + Knee Armor + Shin + Shoe)
  function buildLeg(side) {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.14, -0.04, 0.04);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.30, 8), matPants);
    thigh.position.set(0, -0.10, -0.08);
    thigh.rotation.x = 0.58;
    thigh.castShadow = true;
    legGroup.add(thigh);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), matArmor);
    kneePad.position.set(0, -0.22, -0.17);
    kneePad.rotation.x = 0.2;
    legGroup.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.048, 0.30, 8), matPants);
    shin.position.set(0, -0.36, -0.11);
    shin.rotation.x = -0.28;
    shin.castShadow = true;
    legGroup.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.07, 0.20), matArmor);
    shoe.position.set(0, -0.50, -0.11);
    legGroup.add(shoe);

    return legGroup;
  }

  const leftLeg = buildLeg(-1);
  riderGroup.add(leftLeg);

  const rightLeg = buildLeg(1);
  riderGroup.add(rightLeg);

  return {
    root,
    chassis,
    frontWheel,
    rearWheel,
    steerGroup,
    riderGroup,
    torsoPivot,
    headGroup,
    leftLeg,
    rightLeg,
    matRotor,
  };
}

export class DownhillPlayer {
  constructor(scene, particles, audio) {
    this.scene = scene;
    this.particles = particles;
    this.audio = audio;

    this.rig = createBikeAndRider(0xc92218, 0x181c22);
    this.scene.add(this.rig.root);

    this.ragdollRider = this._createRagdollDummy();
    this.ragdollRider.visible = false;
    this.scene.add(this.ragdollRider);

    this.reset(0);
  }

  _createRagdollDummy() {
    const g = new THREE.Group();
    const matJ = new THREE.MeshStandardMaterial({ color: 0xc92218, roughness: 0.68 });
    const matP = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.78 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.44, 6, 8), matJ);
    torso.castShadow = true;
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 10), matP);
    head.position.y = 0.46;
    head.castShadow = true;
    g.add(head);

    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.42, 4, 6), matJ);
      arm.position.set(s * 0.31, 0.16, 0);
      arm.rotation.z = s * 0.85;
      arm.castShadow = true;
      g.add(arm);

      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.48, 4, 6), matP);
      leg.position.set(s * 0.14, -0.45, 0);
      leg.rotation.z = s * 0.22;
      leg.castShadow = true;
      g.add(leg);
    }
    return g;
  }

  reset(checkpointZ = 0) {
    this.z = checkpointZ;
    this.x = getTrailCenterX(checkpointZ);
    this.y = getTerrainHeight(this.x, this.z);

    const slopeX = getTrailSlopeX(checkpointZ);
    this.yaw = Math.atan2(-slopeX, 1);
    this.speed = 12.0;
    this.vx = -Math.sin(this.yaw) * this.speed;
    this.vy = 0;
    this.vz = -Math.cos(this.yaw) * this.speed;

    this.roll = 0;
    this.pitch = -0.24;
    this.driftAngle = 0;
    this.steerVisual = 0;
    this.pedalPhase = 0;
    this.suspensionOffset = 0;
    this.suspensionVel = 0;

    this.grounded = true;
    this.airTime = 0;
    this.airSpin = 0;
    this.drifting = false;
    this.boosting = false;
    this.braking = false;
    this.surface = 'snow';

    this.health = 100;
    this.boost = 60;
    this.invulnTimer = 0;
    this.crashed = false;
    this.finished = false;
    this.crashTimer = 0;
    this.lastCheckpointZ = checkpointZ;
    this.maxSpeedKmh = 0;

    this.rig.riderGroup.visible = true;
    this.rig.root.visible = true;
    this.ragdollRider.visible = false;
    this._syncTransform();
  }

  triggerRagdollCrash(impactVx = 0, impactVz = 0) {
    if (this.crashed || this.finished) return;
    this.crashed = true;
    this.health = 0;
    this.crashTimer = 0;

    this.rig.riderGroup.visible = false;
    this.ragdollRider.visible = true;
    this.ragdollPos = new THREE.Vector3(this.x, this.y + 1.25, this.z);
    this.ragdollVel = new THREE.Vector3(
      this.vx * 0.78 + impactVx + (Math.random() - 0.5) * 7,
      6.5 + Math.min(8, this.speed * 0.25),
      this.vz * 0.82 + impactVz - 3.5
    );
    this.ragdollRot = new THREE.Vector3(0, this.yaw, 0);
    this.ragdollSpin = new THREE.Vector3(
      (Math.random() - 0.5) * 14 + 7,
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 14
    );

    this.bikeVel = new THREE.Vector3(
      this.vx * 0.55 - impactVx * 0.5 + (Math.random() - 0.5) * 8,
      4.2 + Math.random() * 4,
      this.vz * 0.6
    );
    this.bikeSpin = new THREE.Vector3(
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 11,
      (Math.random() - 0.5) * 15
    );

    this.particles.emitBloodBurst(this.x, this.y + 1.1, this.z, this.vx, this.vz, 1.9);
    this.particles.emitDebrisAndSparks(this.x, this.y + 0.7, this.z, this.vx, this.vz, 1.9, true);
    this.particles.emitWoodSplinters(this.x, this.y + 0.6, this.z, this.vx, this.vz, 18, true);
    this.particles.emitSnowSpray(this.x, this.y + 0.2, this.z, this.vx, this.vz, 3.5);
    this.audio.playBloodHit(true);
  }

  applyDamage(amount, hitX, hitZ, knockX = 0) {
    if (this.crashed || this.finished || this.invulnTimer > 0) return false;
    this.invulnTimer = 0.45;
    this.health = Math.max(0, this.health - amount);

    const intensity = THREE.MathUtils.clamp(amount / 32, 0.75, 1.8);
    this.particles.emitBloodBurst(
      this.x,
      this.y + 1.05,
      this.z,
      this.vx * 0.4,
      this.vz * 0.4,
      intensity
    );
    this.particles.emitDebrisAndSparks(
      hitX,
      this.y + 0.6,
      hitZ,
      this.vx * 0.3,
      this.vz * 0.3,
      0.9,
      true
    );
    this.audio.playBloodHit(amount >= 35);

    this.x += knockX;
    this.speed = Math.max(9.5, this.speed * 0.84);

    if (this.health <= 0) {
      this.triggerRagdollCrash(knockX * 5, 0);
    }
    return true;
  }

  update(dt, input, track, onTrickCallback) {
    if (this.invulnTimer > 0) this.invulnTimer -= dt;

    if (this.crashed) {
      this._updateRagdoll(dt);
      return;
    }

    // Support both discrete keyboard steering AND smooth proportional iPhone touch/tilt analog steering!
    const keySteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const steerInput =
      Math.abs(input.steerAnalog || 0) > 0.02
        ? THREE.MathUtils.clamp(input.steerAnalog, -1, 1)
        : keySteer;

    this.braking = input.down && !this.finished;
    this.boosting = input.boost && this.boost > 2 && !this.finished;
    const pedaling = (input.up || input.autoAccel) && !this.braking && !this.finished;

    if (this.boosting) {
      this.boost = Math.max(0, this.boost - 26 * dt);
    } else {
      this.boost = Math.min(100, this.boost + 4.5 * dt);
    }

    const dirX = -Math.sin(this.yaw);
    const dirZ = -Math.cos(this.yaw);
    const hAhead = getTerrainHeight(this.x + dirX * 0.9, this.z + dirZ * 0.9);
    const hBehind = getTerrainHeight(this.x - dirX * 0.9, this.z - dirZ * 0.9);
    const slopeDrop = (hBehind - hAhead) / 1.8;

    if (this.grounded) {
      const gravityAccel = slopeDrop * 24.5;
      const pedalAccel = pedaling ? 10.2 : 2.8;
      const boostAccel = this.boosting ? 21.0 : 0;
      const brakeDecel = this.braking ? 23.0 : 0;

      const trailDist = Math.abs(this.x - getTrailCenterX(this.z));
      const deepSnowDrag = trailDist > 6.5 ? (trailDist - 6.5) * 1.4 : 0;
      const aeroDrag = 0.0125 * this.speed * this.speed;

      const netAccel =
        gravityAccel + pedalAccel + boostAccel - brakeDecel - aeroDrag - deepSnowDrag;
      const maxCap = this.boosting ? 39.5 : pedaling ? 31.2 : 26.8;
      this.speed = THREE.MathUtils.clamp(this.speed + netAccel * dt, 6.0, maxCap);

      this.drifting = input.space && Math.abs(steerInput) > 0.12 && this.speed > 13;
      const turnRate =
        (this.drifting ? 2.15 : 1.65) * (0.65 + 0.35 * Math.min(1, this.speed / 22));
      this.yaw += steerInput * turnRate * dt;

      // Gentle natural trail-flow banking assist when not actively steering on mobile/touch
      if (Math.abs(steerInput) < 0.05) {
        const idealYaw = Math.atan2(-getTrailSlopeX(this.z), 1);
        this.yaw = THREE.MathUtils.lerp(this.yaw, idealYaw, (input.autoAccel ? 1.55 : 0.45) * dt);
      }

      this.yaw = THREE.MathUtils.clamp(this.yaw, -1.22, 1.22);

      const signedWall = this.x - getTrailCenterX(this.z);
      if (Math.abs(signedWall) > 15.0) {
        this.x -= Math.sign(signedWall) * (Math.abs(signedWall) - 15.0) * 4.8 * dt;
        this.yaw = THREE.MathUtils.lerp(this.yaw, -Math.sign(signedWall) * 0.35, 3.8 * dt);
      }

      const targetDrift = this.drifting ? steerInput * 0.44 : 0;
      this.driftAngle = THREE.MathUtils.lerp(this.driftAngle, targetDrift, 10 * dt);

      const targetRoll =
        steerInput * (this.drifting ? 0.66 : 0.48) * Math.min(1.1, this.speed / 18);
      this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, 11 * dt);

      if (input.jumpPressed) {
        this.grounded = false;
        this.vy = 7.6 + Math.min(3.0, this.speed * 0.1);
        this.suspensionOffset = -0.14;
        this.audio.playJump();
        input.jumpPressed = false;
      }
    } else {
      this.drifting = false;
      this.yaw += steerInput * 0.68 * dt;
      this.yaw = THREE.MathUtils.clamp(this.yaw, -1.22, 1.22);
      this.airTime += dt;

      const whipTarget = steerInput * 0.58;
      this.driftAngle = THREE.MathUtils.lerp(this.driftAngle, whipTarget, 6 * dt);
      this.roll = THREE.MathUtils.lerp(this.roll, steerInput * 0.42, 6 * dt);
      this.airSpin += Math.abs(steerInput) * dt;
      input.jumpPressed = false;
    }

    const moveDirX = -Math.sin(this.yaw);
    const moveDirZ = -Math.cos(this.yaw);
    this.vx = moveDirX * this.speed;
    this.vz = moveDirZ * this.speed;

    const prevRamp = track.getRampHeightBoost(this.x, this.z);
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    const rampInfo = track.getRampHeightBoost(this.x, this.z);
    const groundY = getTerrainHeight(this.x, this.z) + rampInfo.boostY;

    if (this.grounded) {
      if (prevRamp.onRamp && !rampInfo.onRamp && this.vz < -5) {
        this.grounded = false;
        this.vy = 7.2 + this.speed * 0.36;
        this.audio.playJump();
      } else {
        const prevY = this.y;
        const slopeFollowVel = (groundY - prevY) / Math.max(0.001, dt);
        if (slopeFollowVel < -11.5 && this.speed > 21) {
          this.grounded = false;
          this.vy = Math.max(-3.5, slopeFollowVel * 0.35 + 2.5);
        } else {
          this.y = groundY;
          this.vy = 0;
        }
      }
    } else {
      this.vy -= 21.5 * dt;
      this.y += this.vy * dt;

      if (this.y <= groundY) {
        const impactSpeed = Math.abs(this.vy);
        this.y = groundY;
        this.vy = 0;
        this.grounded = true;

        this.suspensionVel = -Math.min(4.2, impactSpeed * 0.24);
        this.audio.playLand(impactSpeed / 14);

        this.surface = getSurfaceType(this.x, this.z);
        if (this.surface === 'snow' || this.surface === 'ice') {
          this.particles.emitSnowSpray(this.x, this.y, this.z, this.vx, this.vz, 3.2);
        } else {
          this.particles.emitDust(this.x, this.y, this.z, this.vx, this.vz, 3.4);
        }

        if (this.airTime > 0.55 && onTrickCallback) {
          const pts = Math.round(this.airTime * 180 + this.airSpin * 160);
          const label = this.airSpin > 0.5 ? `TAILWHIP AIR +${pts}` : `BIG AIR +${pts}`;
          this.boost = Math.min(100, this.boost + Math.min(25, this.airTime * 14));
          onTrickCallback(pts, label);
        }
        this.airTime = 0;
        this.airSpin = 0;
      }
    }

    this.suspensionVel += (-this.suspensionOffset * 115 - this.suspensionVel * 14) * dt;
    this.suspensionOffset = THREE.MathUtils.clamp(
      this.suspensionOffset + this.suspensionVel * dt,
      -0.22,
      0.14
    );

    const targetPitch = this.grounded
      ? Math.atan2(hAhead - hBehind, 1.8) + (rampInfo.onRamp ? 0.3 : 0)
      : THREE.MathUtils.clamp(this.vy * 0.038, -0.48, 0.38);
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, (this.grounded ? 13 : 5) * dt);

    const wheelOmega = (this.speed / 0.36) * dt;
    this.rig.frontWheel.rotation.x -= wheelOmega;
    this.rig.rearWheel.rotation.x -= wheelOmega * (this.braking ? 0.25 : 1);

    this.steerVisual = THREE.MathUtils.lerp(this.steerVisual, steerInput * 0.36, 14 * dt);
    this.rig.steerGroup.rotation.y = this.steerVisual;

    const rotorHeat = this.braking || this.drifting ? 2.4 : 0;
    this.rig.matRotor.emissive.setHex(0xff3408);
    this.rig.matRotor.emissiveIntensity = THREE.MathUtils.lerp(
      this.rig.matRotor.emissiveIntensity,
      rotorHeat,
      8 * dt
    );

    if (this.grounded && (pedaling || this.speed < 18) && !this.drifting) {
      this.pedalPhase += dt * (6 + this.speed * 0.28);
    }
    this.rig.leftLeg.position.y = -0.04 + Math.sin(this.pedalPhase) * 0.075;
    this.rig.leftLeg.position.z = 0.04 + Math.cos(this.pedalPhase) * 0.07;
    this.rig.rightLeg.position.y = -0.04 - Math.sin(this.pedalPhase) * 0.075;
    this.rig.rightLeg.position.z = 0.04 - Math.cos(this.pedalPhase) * 0.07;

    const tuckTarget = this.boosting || pedaling ? -0.18 : 0;
    this.rig.torsoPivot.rotation.x = THREE.MathUtils.lerp(
      this.rig.torsoPivot.rotation.x,
      tuckTarget,
      9 * dt
    );

    this.surface = getSurfaceType(this.x, this.z);
    const speedKmh = this.speed * 3.6;
    if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;

    if (this.grounded && this.speed > 7) {
      const rearX = this.x - moveDirX * 0.85;
      const rearZ = this.z - moveDirZ * 0.85;
      const intensity =
        THREE.MathUtils.clamp(this.speed / 23, 0.4, 1.65) * (this.drifting ? 1.75 : 1);

      if (this.surface === 'snow' || this.surface === 'ice') {
        this.particles.emitSnowSpray(rearX, this.y, rearZ, this.vx, this.vz, intensity);
      } else {
        this.particles.emitDust(rearX, this.y, rearZ, this.vx, this.vz, intensity);
      }

      if (this.drifting || (this.braking && this.speed > 12)) {
        this.particles.emitSmoke(
          rearX,
          this.y + 0.18,
          rearZ,
          'tire',
          this.drifting ? 1.4 : 0.95
        );
      }
    }

    this._syncTransform();
  }

  _updateRagdoll(dt) {
    this.crashTimer += dt;

    this.ragdollVel.y -= 21.0 * dt;
    this.ragdollPos.addScaledVector(this.ragdollVel, dt);
    const rGround = getTerrainHeight(this.ragdollPos.x, this.ragdollPos.z) + 0.38;

    if (this.ragdollPos.y <= rGround) {
      const impact = Math.abs(this.ragdollVel.y);
      this.ragdollPos.y = rGround;
      if (impact > 2.4) {
        this.ragdollVel.y = impact * 0.42;
        this.ragdollVel.x *= 0.78;
        this.ragdollVel.z = this.ragdollVel.z * 0.8 - 1.6;
        this.particles.emitBloodBurst(
          this.ragdollPos.x,
          this.ragdollPos.y + 0.2,
          this.ragdollPos.z,
          this.ragdollVel.x * 0.3,
          this.ragdollVel.z * 0.3,
          Math.min(1.3, impact / 7)
        );
        this.particles.emitSnowSpray(
          this.ragdollPos.x,
          this.ragdollPos.y,
          this.ragdollPos.z,
          this.ragdollVel.x,
          this.ragdollVel.z,
          1.8
        );
      } else {
        this.ragdollVel.y = 0;
        this.ragdollVel.multiplyScalar(Math.max(0, 1 - 2.6 * dt));
        this.ragdollSpin.multiplyScalar(Math.max(0, 1 - 3.2 * dt));
      }
    }

    this.ragdollRot.addScaledVector(this.ragdollSpin, dt);
    this.ragdollRider.position.copy(this.ragdollPos);
    this.ragdollRider.rotation.set(this.ragdollRot.x, this.ragdollRot.y, this.ragdollRot.z);

    this.bikeVel.y -= 22.0 * dt;
    this.x += this.bikeVel.x * dt;
    this.y += this.bikeVel.y * dt;
    this.z += this.bikeVel.z * dt;

    const bGround = getTerrainHeight(this.x, this.z) + 0.35;
    if (this.y <= bGround) {
      const bImpact = Math.abs(this.bikeVel.y);
      this.y = bGround;
      if (bImpact > 2.2) {
        this.bikeVel.y = bImpact * 0.38;
        this.bikeVel.x *= 0.75;
        this.bikeVel.z = this.bikeVel.z * 0.78 - 1.2;
        this.particles.emitDebrisAndSparks(
          this.x,
          this.y,
          this.z,
          this.bikeVel.x,
          this.bikeVel.z,
          0.7,
          false
        );
      } else {
        this.bikeVel.y = 0;
        this.bikeVel.multiplyScalar(Math.max(0, 1 - 2.8 * dt));
        this.bikeSpin.multiplyScalar(Math.max(0, 1 - 3.4 * dt));
      }
    }

    this.pitch += this.bikeSpin.x * dt;
    this.yaw += this.bikeSpin.y * dt;
    this.roll += this.bikeSpin.z * dt;
    this.speed = Math.hypot(this.ragdollVel.x, this.ragdollVel.z);
    this._syncTransform();
  }

  _syncTransform() {
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.order = 'YXZ';
    this.rig.root.rotation.y = this.yaw + this.driftAngle;
    this.rig.root.rotation.x = this.pitch;
    this.rig.root.rotation.z = this.roll;

    this.rig.chassis.position.y = this.suspensionOffset;
  }
}

export class RivalManager {
  constructor(scene, particles, audio) {
    this.scene = scene;
    this.particles = particles;
    this.audio = audio;
    this.rivals = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);
  }

  spawnRivals() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.rivals.length = 0;

    const palette = [0x1f66c9, 0x249e4b, 0xd97d14, 0x8229c4, 0x169aa6, 0xc2ab19];
    const count = 14;

    for (let i = 0; i < count; i++) {
      const z = -95 - i * ((COURSE_LENGTH - 260) / count);
      const laneOffset = ((i % 3) - 1) * 2.1;
      const x = getTrailCenterX(z) + laneOffset;
      const y = getTerrainHeight(x, z);
      const rig = createBikeAndRider(palette[i % palette.length], 0x222730);
      rig.root.position.set(x, y, z);
      this.group.add(rig.root);

      this.rivals.push({
        rig,
        x,
        y,
        z,
        laneOffset,
        phase: i * 1.3,
        baseSpeed: 15.5 + (i % 4) * 1.6,
        crashed: false,
        vx: 0,
        vy: 0,
        vz: -16,
        rx: 0,
        ry: 0,
        rz: 0,
        spinX: 0,
        spinZ: 0,
        crashAge: 0,
      });
    }
  }

  takedownRival(rival, impactVx, impactVz) {
    if (rival.crashed) return;
    rival.crashed = true;
    rival.vx = impactVx * 0.65 + (Math.random() - 0.5) * 11;
    rival.vy = 6.5 + Math.random() * 4.5;
    rival.vz = impactVz * 0.72 - 4.0;
    rival.spinX = (Math.random() - 0.5) * 16 + 6;
    rival.spinZ = (Math.random() - 0.5) * 16;

    this.particles.emitBloodBurst(rival.x, rival.y + 1.1, rival.z, rival.vx, rival.vz, 1.85);
    this.particles.emitDebrisAndSparks(
      rival.x,
      rival.y + 0.7,
      rival.z,
      rival.vx,
      rival.vz,
      1.8,
      true
    );
    this.particles.emitWoodSplinters(
      rival.x,
      rival.y + 0.6,
      rival.z,
      rival.vx,
      rival.vz,
      16,
      false
    );
    this.audio.playBloodHit(true);
  }

  update(dt, playerZ) {
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      const dz = r.z - playerZ;
      const inRange = dz < 85 && dz > -360 && r.z > -COURSE_LENGTH - 30;
      r.rig.root.visible = inRange;
      if (!inRange && !r.crashed) continue;

      if (!r.crashed) {
        const activeFactor = dz > -240 && dz < 60 ? 1 : 0.25;
        r.phase += dt * 1.6;
        const speed = r.baseSpeed * activeFactor;
        r.z -= speed * dt;

        const targetX = getTrailCenterX(r.z) + r.laneOffset + Math.sin(r.phase) * 1.65;
        const prevX = r.x;
        r.x = THREE.MathUtils.lerp(r.x, targetX, 3.8 * dt);
        r.y = getTerrainHeight(r.x, r.z);

        const vx = (r.x - prevX) / Math.max(0.001, dt);
        const yaw = Math.atan2(-vx, speed);
        const hAhead = getTerrainHeight(r.x, r.z - 0.9);
        const hBehind = getTerrainHeight(r.x, r.z + 0.9);

        r.rig.root.position.set(r.x, r.y, r.z);
        r.rig.root.rotation.order = 'YXZ';
        r.rig.root.rotation.y = yaw;
        r.rig.root.rotation.x = Math.atan2(hAhead - hBehind, 1.8);
        r.rig.root.rotation.z = THREE.MathUtils.clamp(-vx * 0.06, -0.45, 0.45);

        r.rig.frontWheel.rotation.x -= (speed / 0.36) * dt;
        r.rig.rearWheel.rotation.x -= (speed / 0.36) * dt;

        if (inRange && activeFactor > 0.5 && Math.random() < 0.45) {
          const surf = getSurfaceType(r.x, r.z);
          if (surf === 'snow' || surf === 'ice') {
            this.particles.emitSnowSpray(r.x, r.y, r.z + 0.8, vx, -speed, 0.55);
          } else {
            this.particles.emitDust(r.x, r.y, r.z + 0.8, vx, -speed, 0.55);
          }
        }
      } else {
        r.crashAge += dt;
        if (r.crashAge > 4.5) {
          r.rig.root.visible = false;
          continue;
        }
        r.vy -= 21 * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.z += r.vz * dt;
        const gY = getTerrainHeight(r.x, r.z) + 0.45;
        if (r.y <= gY) {
          const imp = Math.abs(r.vy);
          r.y = gY;
          if (imp > 2.2) {
            r.vy = imp * 0.4;
            r.vx *= 0.76;
            r.vz = r.vz * 0.78 - 1.2;
            this.particles.emitBloodBurst(r.x, r.y, r.z, r.vx * 0.3, r.vz * 0.3, 0.8);
          } else {
            r.vy = 0;
            r.vx *= 0.85;
            r.vz *= 0.85;
            r.spinX *= 0.85;
            r.spinZ *= 0.85;
          }
        }
        r.rx += r.spinX * dt;
        r.rz += r.spinZ * dt;
        r.rig.root.position.set(r.x, r.y, r.z);
        r.rig.root.rotation.set(r.rx, 0, r.rz);
      }
    }
  }
}
