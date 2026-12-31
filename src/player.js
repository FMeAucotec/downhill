import * as THREE from 'three';
import {
  getTerrainHeight,
  getTrailCenterX,
  getTrailSlopeX,
  getSurfaceType,
  COURSE_LENGTH,
} from './track.js';

export function createBikeAndRider(jerseyHex = 0xd9261c, helmetHex = 0x1a1e24) {
  const root = new THREE.Group();
  const chassis = new THREE.Group(); // Suspends & leans
  root.add(chassis);

  const matFrame = new THREE.MeshStandardMaterial({
    color: jerseyHex,
    roughness: 0.28,
    metalness: 0.65,
  });
  const matCarbon = new THREE.MeshStandardMaterial({
    color: 0x1b1e23,
    roughness: 0.36,
    metalness: 0.45,
  });
  const matGoldStanchion = new THREE.MeshStandardMaterial({
    color: 0xd9a838,
    roughness: 0.18,
    metalness: 0.88,
  });
  const matTire = new THREE.MeshStandardMaterial({
    color: 0x17181b,
    roughness: 0.9,
    metalness: 0.05,
  });
  const matRim = new THREE.MeshStandardMaterial({
    color: 0x8e96a0,
    roughness: 0.25,
    metalness: 0.85,
  });
  const matRotor = new THREE.MeshStandardMaterial({
    color: 0xbcc4cc,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.28,
    metalness: 0.88,
  });

  // Helper to build spoked MTB wheel facing along Z (axle along X)
  function buildWheel() {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.085, 10, 22), matTire);
    tire.rotation.y = Math.PI * 0.5;
    tire.castShadow = true;
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.022, 8, 20), matRim);
    rim.rotation.y = Math.PI * 0.5;
    wheelGroup.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 10), matCarbon);
    hub.rotation.z = Math.PI * 0.5;
    wheelGroup.add(hub);

    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 14), matRotor);
    rotor.rotation.z = Math.PI * 0.5;
    rotor.position.x = -0.065;
    wheelGroup.add(rotor);

    // Cross spokes
    const spokeGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.56, 4);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(spokeGeo, matRim);
      sp.rotation.x = (i * Math.PI) / 6;
      wheelGroup.add(sp);
    }
    return wheelGroup;
  }

  const frontWheel = buildWheel();
  frontWheel.position.set(0, 0.43, -0.84);
  chassis.add(frontWheel);

  const rearWheel = buildWheel();
  rearWheel.position.set(0, 0.43, 0.82);
  chassis.add(rearWheel);

  // Hydroformed Downhill MTB Frame Tubes
  function addTube(p1, p2, r, mat) {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    mesh.position.copy(p1).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    chassis.add(mesh);
    return mesh;
  }

  const bb = new THREE.Vector3(0, 0.47, 0.14); // Bottom bracket
  const headTop = new THREE.Vector3(0, 0.99, -0.52);
  const headBot = new THREE.Vector3(0, 0.83, -0.56);
  const seatTop = new THREE.Vector3(0, 0.92, 0.30);
  const rearAxleL = new THREE.Vector3(-0.08, 0.43, 0.82);
  const rearAxleR = new THREE.Vector3(0.08, 0.43, 0.82);

  addTube(bb, headBot, 0.045, matFrame); // Down tube
  addTube(seatTop, headTop, 0.036, matFrame); // Top tube
  addTube(bb, seatTop, 0.035, matCarbon); // Seat tube
  addTube(headBot, headTop, 0.046, matCarbon); // Head tube
  addTube(bb, rearAxleL, 0.022, matCarbon);
  addTube(bb, rearAxleR, 0.022, matCarbon);
  addTube(seatTop, rearAxleL, 0.02, matFrame);
  addTube(seatTop, rearAxleR, 0.02, matFrame);

  // Rear coil shock
  addTube(new THREE.Vector3(0, 0.58, 0.18), new THREE.Vector3(0, 0.78, -0.12), 0.038, matGoldStanchion);

  // Saddle
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.28), matCarbon);
  saddle.position.set(0, 0.98, 0.34);
  saddle.rotation.x = 0.16;
  chassis.add(saddle);

  // Steering Assembly (Dual-Crown Fork + Handlebars)
  const steerGroup = new THREE.Group();
  steerGroup.position.set(0, 0.92, -0.54);
  chassis.add(steerGroup);

  for (const side of [-0.085, 0.085]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.66, 8), matGoldStanchion);
    leg.position.set(side, -0.24, -0.16);
    leg.rotation.x = 0.42;
    leg.castShadow = true;
    steerGroup.add(leg);
  }

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8), matCarbon);
  handlebar.rotation.z = Math.PI * 0.5;
  handlebar.position.set(0, 0.14, 0.02);
  handlebar.castShadow = true;
  steerGroup.add(handlebar);

  // --- Articulated 3D Armored Rider ---
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, 0.96, 0.12);
  chassis.add(riderGroup);

  const matJersey = new THREE.MeshStandardMaterial({
    color: jerseyHex,
    roughness: 0.62,
    metalness: 0.08,
  });
  const matPants = new THREE.MeshStandardMaterial({
    color: 0x1e2229,
    roughness: 0.75,
  });
  const matHelmet = new THREE.MeshStandardMaterial({
    color: helmetHex,
    roughness: 0.22,
    metalness: 0.45,
  });
  const matGoggles = new THREE.MeshStandardMaterial({
    color: 0xff6a14,
    roughness: 0.08,
    metalness: 0.85,
    envMapIntensity: 2.0,
  });

  // Torso + chest armor + backpack
  const torsoPivot = new THREE.Group();
  riderGroup.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.36, 6, 10), matJersey);
  torso.position.set(0, 0.26, -0.1);
  torso.rotation.x = -0.62; // Aggressive downhill attack stance
  torso.castShadow = true;
  torsoPivot.add(torso);

  const armorPack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.13), matCarbon);
  armorPack.position.set(0, 0.32, 0.02);
  armorPack.rotation.x = -0.62;
  armorPack.castShadow = true;
  torsoPivot.add(armorPack);

  // Full-face Downhill Helmet + Goggles
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.52, -0.34);
  torsoPivot.add(headGroup);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 12), matHelmet);
  helmet.scale.set(0.95, 1.0, 1.14);
  helmet.castShadow = true;
  headGroup.add(helmet);

  const chinBar = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.11, 0.18), matCarbon);
  chinBar.position.set(0, -0.06, -0.11);
  headGroup.add(chinBar);

  const visorPeak = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.18), matJersey);
  visorPeak.position.set(0, 0.11, -0.13);
  visorPeak.rotation.x = 0.22;
  headGroup.add(visorPeak);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.08, 0.06), matGoggles);
  goggles.position.set(0, 0.02, -0.155);
  headGroup.add(goggles);

  // Arms reaching handlebars
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.42, 4, 8), matJersey);
    arm.position.set(side * 0.27, 0.24, -0.38);
    arm.rotation.set(-0.92, 0, side * -0.22);
    arm.castShadow = true;
    torsoPivot.add(arm);
  }

  // Articulated Pedaling Legs
  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.48, 5, 8), matPants);
  leftLeg.position.set(-0.15, -0.22, 0.02);
  leftLeg.castShadow = true;
  riderGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.48, 5, 8), matPants);
  rightLeg.position.set(0.15, -0.22, 0.02);
  rightLeg.castShadow = true;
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

    this.rig = createBikeAndRider(0xe0281e, 0x181c22);
    this.scene.add(this.rig.root);

    // Detached ragdoll body mesh spawned/animated during wipeouts
    this.ragdollRider = this._createRagdollDummy();
    this.ragdollRider.visible = false;
    this.scene.add(this.ragdollRider);

    this.reset(0);
  }

  _createRagdollDummy() {
    const g = new THREE.Group();
    const matJ = new THREE.MeshStandardMaterial({ color: 0xe0281e, roughness: 0.65 });
    const matP = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.78 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.44, 6, 8), matJ);
    torso.castShadow = true;
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), matP);
    head.position.y = 0.46;
    head.castShadow = true;
    g.add(head);

    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 4, 6), matJ);
      arm.position.set(s * 0.32, 0.16, 0);
      arm.rotation.z = s * 0.85;
      arm.castShadow = true;
      g.add(arm);

      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.48, 4, 6), matP);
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
    this.speed = 11.5; // m/s (~41 km/h rolling start!)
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
    this.boost = 55;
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

    // Detach rider from bike into full tumbling 3D ragdoll!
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

    // Tumbling bike velocities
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

    // Massive visceral crash burst: Blood, Splinters, Sparks, Snow & Dust!
    this.particles.emitBloodBurst(this.x, this.y + 1.1, this.z, this.vx, this.vz, 1.9);
    this.particles.emitDebrisAndSparks(this.x, this.y + 0.7, this.z, this.vx, this.vz, 1.9, true);
    this.particles.emitWoodSplinters(this.x, this.y + 0.6, this.z, this.vx, this.vz, 18, true);
    this.particles.emitSnowSpray(this.x, this.y + 0.2, this.z, this.vx, this.vz, 3.5);
    this.audio.playBloodHit(true);
  }

  applyDamage(amount, hitX, hitZ, knockX = 0) {
    if (this.crashed || this.finished || this.invulnTimer > 0) return false;
    this.invulnTimer = 0.42;
    this.health = Math.max(0, this.health - amount);

    // Visceral blood burst & snow stain right at rider position!
    const intensity = THREE.MathUtils.clamp(amount / 32, 0.75, 1.8);
    this.particles.emitBloodBurst(this.x, this.y + 1.05, this.z, this.vx * 0.4, this.vz * 0.4, intensity);
    this.particles.emitDebrisAndSparks(hitX, this.y + 0.6, hitZ, this.vx * 0.3, this.vz * 0.3, 0.9, true);
    this.audio.playBloodHit(amount >= 35);

    this.x += knockX;
    this.speed = Math.max(9, this.speed * 0.82);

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

    // --- Active Riding Physics ---
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    this.braking = input.down && !this.finished;
    this.boosting = input.boost && this.boost > 2 && !this.finished;

    if (this.boosting) {
      this.boost = Math.max(0, this.boost - 27 * dt);
    } else {
      this.boost = Math.min(100, this.boost + 4.2 * dt);
    }

    // Measure local downhill slope along heading
    const dirX = -Math.sin(this.yaw);
    const dirZ = -Math.cos(this.yaw);
    const hAhead = getTerrainHeight(this.x + dirX * 0.9, this.z + dirZ * 0.9);
    const hBehind = getTerrainHeight(this.x - dirX * 0.9, this.z - dirZ * 0.9);
    const slopeDrop = (hBehind - hAhead) / 1.8; // positive when pointing downhill

    if (this.grounded) {
      // Gravity downhill acceleration + pedaling + boost vs aerodynamic drag & braking
      const gravityAccel = slopeDrop * 24.5;
      const pedalAccel = input.up && !this.finished ? 10.5 : 2.2;
      const boostAccel = this.boosting ? 21.0 : 0;
      const brakeDecel = this.braking ? 23.0 : 0;

      // Off-trail deep snow drag
      const trailDist = Math.abs(this.x - getTrailCenterX(this.z));
      const deepSnowDrag = trailDist > 6.5 ? (trailDist - 6.5) * 1.45 : 0;
      const aeroDrag = 0.0125 * this.speed * this.speed;

      const netAccel = gravityAccel + pedalAccel + boostAccel - brakeDecel - aeroDrag - deepSnowDrag;
      const maxCap = this.boosting ? 39.5 : input.up ? 31.5 : 26.5; // ~142 / 113 / 95 km/h
      this.speed = THREE.MathUtils.clamp(this.speed + netAccel * dt, 5.5, maxCap);

      // Drifting & Carving
      this.drifting = input.space && Math.abs(steerInput) > 0.05 && this.speed > 13;
      const turnRate = (this.drifting ? 2.15 : 1.62) * (0.65 + 0.35 * Math.min(1, this.speed / 22));
      this.yaw += steerInput * turnRate * dt;

      // Keep heading within reasonable downhill hemisphere [-72 deg, +72 deg]
      this.yaw = THREE.MathUtils.clamp(this.yaw, -1.25, 1.25);

      // Gently pull rider back from extreme valley walls so they never get stuck out of bounds
      const signedWall = this.x - getTrailCenterX(this.z);
      if (Math.abs(signedWall) > 15.5) {
        this.x -= Math.sign(signedWall) * (Math.abs(signedWall) - 15.5) * 4.5 * dt;
        this.yaw = THREE.MathUtils.lerp(this.yaw, -Math.sign(signedWall) * 0.35, 3.5 * dt);
      }

      const targetDrift = this.drifting ? steerInput * 0.44 : 0;
      this.driftAngle = THREE.MathUtils.lerp(this.driftAngle, targetDrift, 10 * dt);

      const targetRoll = steerInput * (this.drifting ? 0.66 : 0.48) * Math.min(1.1, this.speed / 18);
      this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, 11 * dt);

      // Bunny-hop jump on fresh spacebar tap when not drifting
      if (input.jumpPressed) {
        this.grounded = false;
        this.vy = 7.6 + Math.min(3.0, this.speed * 0.1);
        this.suspensionOffset = -0.14;
        this.audio.playJump();
        input.jumpPressed = false;
      }
    } else {
      // Airborne control & tailwhip tricks!
      this.drifting = false;
      this.yaw += steerInput * 0.65 * dt;
      this.yaw = THREE.MathUtils.clamp(this.yaw, -1.25, 1.25);
      this.airTime += dt;

      const whipTarget = steerInput * 0.58;
      this.driftAngle = THREE.MathUtils.lerp(this.driftAngle, whipTarget, 6 * dt);
      this.roll = THREE.MathUtils.lerp(this.roll, steerInput * 0.42, 6 * dt);
      this.airSpin += Math.abs(steerInput) * dt;
      input.jumpPressed = false;
    }

    // Integrate horizontal velocity
    const moveDirX = -Math.sin(this.yaw);
    const moveDirZ = -Math.cos(this.yaw);
    this.vx = moveDirX * this.speed;
    this.vz = moveDirZ * this.speed;

    const prevRamp = track.getRampHeightBoost(this.x, this.z);
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Check terrain + wooden mega-ramp surface height
    const rampInfo = track.getRampHeightBoost(this.x, this.z);
    const groundY = getTerrainHeight(this.x, this.z) + rampInfo.boostY;

    if (this.grounded) {
      // Launch off mega-ramp lip or steep terrain drop!
      if (prevRamp.onRamp && !rampInfo.onRamp && this.vz < -5) {
        this.grounded = false;
        this.vy = 7.2 + this.speed * 0.36;
        this.audio.playJump();
      } else {
        const prevY = this.y;
        const slopeFollowVel = (groundY - prevY) / Math.max(0.001, dt);
        if (slopeFollowVel < -11.5 && this.speed > 21) {
          // Natural crest / drop launch!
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

        // Compress suspension on landing
        this.suspensionVel = -Math.min(4.2, impactSpeed * 0.24);
        this.audio.playLand(impactSpeed / 14);

        // Big landing particle burst (Schnee + Staub!)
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

    // Spring-damper suspension animation
    this.suspensionVel += (-this.suspensionOffset * 115 - this.suspensionVel * 14) * dt;
    this.suspensionOffset = THREE.MathUtils.clamp(
      this.suspensionOffset + this.suspensionVel * dt,
      -0.22,
      0.14
    );

    // Pitch alignment to slope or air trajectory
    const targetPitch = this.grounded
      ? Math.atan2(hAhead - hBehind, 1.8) + (rampInfo.onRamp ? 0.3 : 0)
      : THREE.MathUtils.clamp(this.vy * 0.038, -0.48, 0.38);
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, (this.grounded ? 13 : 5) * dt);

    // Wheel spin, steering visual, brake disc cherry-red glow, and rider animation
    const wheelOmega = (this.speed / 0.36) * dt;
    this.rig.frontWheel.rotation.x -= wheelOmega;
    this.rig.rearWheel.rotation.x -= wheelOmega * (this.braking ? 0.25 : 1);

    this.steerVisual = THREE.MathUtils.lerp(this.steerVisual, steerInput * 0.38, 14 * dt);
    this.rig.steerGroup.rotation.y = this.steerVisual;

    const rotorHeat = this.braking || this.drifting ? 2.4 : 0;
    this.rig.matRotor.emissive.setHex(0xff3408);
    this.rig.matRotor.emissiveIntensity = THREE.MathUtils.lerp(
      this.rig.matRotor.emissiveIntensity,
      rotorHeat,
      8 * dt
    );

    // Rider pedaling & aero-tuck animation
    if (this.grounded && (input.up || this.speed < 18) && !this.drifting) {
      this.pedalPhase += dt * (6 + this.speed * 0.28);
    }
    this.rig.leftLeg.position.y = -0.22 + Math.sin(this.pedalPhase) * 0.09;
    this.rig.leftLeg.position.z = 0.02 + Math.cos(this.pedalPhase) * 0.08;
    this.rig.rightLeg.position.y = -0.22 - Math.sin(this.pedalPhase) * 0.09;
    this.rig.rightLeg.position.z = 0.02 - Math.cos(this.pedalPhase) * 0.08;

    const tuckTarget = this.boosting || input.up ? -0.22 : 0;
    this.rig.torsoPivot.rotation.x = THREE.MathUtils.lerp(
      this.rig.torsoPivot.rotation.x,
      tuckTarget,
      9 * dt
    );

    // Continuous tire particle emission (Schnee, Staub & Rauch!)
    this.surface = getSurfaceType(this.x, this.z);
    const speedKmh = this.speed * 3.6;
    if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;

    if (this.grounded && this.speed > 7) {
      const rearX = this.x - moveDirX * 0.85;
      const rearZ = this.z - moveDirZ * 0.85;
      const intensity = THREE.MathUtils.clamp(this.speed / 24, 0.35, 1.55) * (this.drifting ? 1.7 : 1);

      if (this.surface === 'snow' || this.surface === 'ice') {
        this.particles.emitSnowSpray(rearX, this.y, rearZ, this.vx, this.vz, intensity);
      } else {
        this.particles.emitDust(rearX, this.y, rearZ, this.vx, this.vz, intensity);
      }

      if (this.drifting || (this.braking && this.speed > 12)) {
        this.particles.emitSmoke(rearX, this.y + 0.18, rearZ, 'tire', this.drifting ? 1.35 : 0.9);
      }
    }

    this._syncTransform();
  }

  _updateRagdoll(dt) {
    this.crashTimer += dt;

    // 1. Tumbling Ragdoll Rider down the snowy slope (staining snow with blood on heavy bounces!)
    this.ragdollVel.y -= 21.0 * dt;
    this.ragdollPos.addScaledVector(this.ragdollVel, dt);
    const rGround = getTerrainHeight(this.ragdollPos.x, this.ragdollPos.z) + 0.38;

    if (this.ragdollPos.y <= rGround) {
      const impact = Math.abs(this.ragdollVel.y);
      this.ragdollPos.y = rGround;
      if (impact > 2.4) {
        this.ragdollVel.y = impact * 0.42;
        this.ragdollVel.x *= 0.78;
        this.ragdollVel.z = this.ragdollVel.z * 0.8 - 1.6; // Continue tumbling downhill!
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

    // 2. Tumbling Empty Bike Frame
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
        this.particles.emitDebrisAndSparks(this.x, this.y, this.z, this.bikeVel.x, this.bikeVel.z, 0.7, false);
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

    const palette = [0x2274e0, 0x26b856, 0xe88b14, 0x9b30e0, 0x16b8c4, 0xd4c21c];
    const count = 14;

    for (let i = 0; i < count; i++) {
      const z = -95 - i * ((COURSE_LENGTH - 260) / count);
      const laneOffset = ((i % 3) - 1) * 2.1;
      const x = getTrailCenterX(z) + laneOffset;
      const y = getTerrainHeight(x, z);
      const rig = createBikeAndRider(palette[i % palette.length], 0x242932);
      rig.root.position.set(x, y, z);
      this.group.add(rig.root);

      this.rivals.push({
        rig,
        x,
        y,
        z,
        laneOffset,
        phase: i * 1.3,
        baseSpeed: 15.5 + (i % 4) * 1.6, // ~56 - 73 km/h so player catches & slams them!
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
    this.particles.emitDebrisAndSparks(rival.x, rival.y + 0.7, rival.z, rival.vx, rival.vz, 1.8, true);
    this.particles.emitWoodSplinters(rival.x, rival.y + 0.6, rival.z, rival.vx, rival.vz, 16, false);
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
        // Active AI riding when player approaches within 240m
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
        // Tumbling crashed rival ragdoll!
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
