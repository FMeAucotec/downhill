import * as THREE from 'three';

export const COURSE_LENGTH = 3200;
export const FINISH_Z = -COURSE_LENGTH;

const CHUNK_COUNT = 9;
const CHUNK_LEN = 80;
const CHUNK_WIDTH = 112;
const SEG_X = 68;
const SEG_Z = 56;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function valueNoise2D(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);

  const h = (ix, iz) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };

  const n00 = h(xi, zi);
  const n10 = h(xi + 1, zi);
  const n01 = h(xi, zi + 1);
  const n11 = h(xi + 1, zi + 1);
  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

export function getTrailCenterX(z) {
  const startEase = THREE.MathUtils.smoothstep(-z, 80, 240);
  const endEase = 1 - THREE.MathUtils.smoothstep(-z, COURSE_LENGTH - 180, COURSE_LENGTH - 35);
  const ease = startEase * endEase;
  return ease * (Math.sin(z * 0.0056) * 23.0 + Math.sin(z * 0.0155) * 9.5);
}

export function getTrailSlopeX(z) {
  const eps = 1.0;
  return (getTrailCenterX(z - eps) - getTrailCenterX(z + eps)) / (2 * eps);
}

export function getZoneInfo(z) {
  const dist = -z;
  if (dist < 1050) {
    return { id: 'glacier', name: 'Gletscher-Gipfel' };
  }
  if (dist < 2150) {
    return { id: 'forest', name: 'Todeswald-Schneise' };
  }
  return { id: 'canyon', name: 'Blutschlucht' };
}

export function getSurfaceType(x, z) {
  const trailX = getTrailCenterX(z);
  const d = Math.abs(x - trailX);
  if (d > 5.2) return 'snow';

  const dist = -z;
  const patch = valueNoise2D(x * 0.14, z * 0.075);

  if (dist < 1050) {
    if (d < 3.4 && patch > 0.63) return 'dirt';
    if (patch < 0.24) return 'ice';
    return 'snow';
  }
  if (dist < 2150) {
    if (d < 3.8 && patch > 0.26) return 'dirt';
    return 'snow';
  }
  if (d < 4.2) {
    return patch > 0.52 ? 'rock' : 'dirt';
  }
  return 'snow';
}

export function getTerrainHeight(x, z) {
  const trailX = getTrailCenterX(z);
  const d = x - trailX;
  const absD = Math.abs(d);

  // Continuous downhill gradient (~15.5 deg average) + natural rollers & drops
  const baseDescent = z * 0.275;
  const startFlat = THREE.MathUtils.smoothstep(-z, 10, 90);
  const rollers = startFlat * (Math.sin(z * 0.037) * 2.15 + Math.cos(z * 0.092) * 0.62);

  // Subtle banked camber on sweeping corners
  const curveSecondDeriv =
    getTrailCenterX(z - 8) - 2 * trailX + getTrailCenterX(z + 8);
  const camber = THREE.MathUtils.clamp(curveSecondDeriv * 0.18, -0.5, 0.5) * THREE.MathUtils.clamp(d / 6, -1, 1);

  // Halfpipe / canyon walls framing the trail
  const wallOffset = Math.max(0, absD - 5.4);
  const canyonWall = Math.pow(wallOffset, 1.62) * 0.34;

  // Craggy alpine mountain detail along the walls & off-trail snowdrifts
  const cragAmp = THREE.MathUtils.smoothstep(absD, 4.2, 18.0);
  const crag =
    cragAmp *
    ((valueNoise2D(x * 0.08, z * 0.08) - 0.35) * 4.8 +
      (valueNoise2D(x * 0.22, z * 0.22) - 0.5) * 1.45);

  // Micro tire-rut depression in trail center
  const rut = Math.exp(-(d * d) / 5.5) * -0.14;

  return baseDescent + rollers + camber + canyonWall + crag + rut;
}

export function getTerrainNormal(x, z, out = new THREE.Vector3()) {
  const eps = 0.28;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hB = getTerrainHeight(x, z - eps);
  const hF = getTerrainHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hB - hF).normalize();
}

export class AlpineTrack {
  constructor(scene, textures, particles) {
    this.scene = scene;
    this.textures = textures;
    this.particles = particles;

    // World-space UVs are used on terrain chunks, so reset texture repeat to 1
    textures.terrainNormal.repeat.set(1, 1);
    textures.terrainRoughness.repeat.set(1, 1);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: textures.terrainNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: textures.terrainRoughness,
      roughness: 0.84,
      metalness: 0.04,
    });

    this.chunks = [];
    this._normalTmp = new THREE.Vector3();
    this._initChunks();
    this._buildDistantAlps();
    this._buildSharedMaterials();

    this.obstacles = [];
    this.obstacleGroup = new THREE.Group();
    this.scene.add(this.obstacleGroup);

    this.forestTrunks = null;
    this.forestSnowCones = null;
    this._buildForest(1337);
    this.buildCourse(1337);
  }

  _buildSharedMaterials() {
    this.matWood = new THREE.MeshStandardMaterial({
      map: this.textures.woodMap,
      roughness: 0.82,
      metalness: 0.04,
    });
    this.matHazardWood = new THREE.MeshStandardMaterial({
      map: this.textures.hazardWoodMap,
      roughness: 0.72,
      metalness: 0.06,
    });
    this.matIce = new THREE.MeshStandardMaterial({
      color: 0xb9ecff,
      roughness: 0.07,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.85,
    });
    this.matRock = new THREE.MeshStandardMaterial({
      color: 0x555b64,
      roughness: 0.88,
      metalness: 0.08,
      flatShading: true,
    });
    this.matBarrel = new THREE.MeshStandardMaterial({
      color: 0xb92218,
      roughness: 0.42,
      metalness: 0.58,
    });
    this.matDarkMetal = new THREE.MeshStandardMaterial({
      color: 0x282c32,
      roughness: 0.38,
      metalness: 0.75,
    });
    this.matBloodTip = new THREE.MeshStandardMaterial({
      color: 0x7a090e,
      roughness: 0.25,
      metalness: 0.08,
    });
    this.matFlareGlow = new THREE.MeshStandardMaterial({
      color: 0xff3b14,
      emissive: 0xff3308,
      emissiveIntensity: 3.2,
      roughness: 0.3,
    });
    this.matBanner = new THREE.MeshStandardMaterial({
      color: 0xd9261c,
      emissive: 0x3b0704,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    this.matFinishBanner = new THREE.MeshStandardMaterial({
      color: 0xf5b81d,
      emissive: 0x523400,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
  }

  _initChunks() {
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const vertCount = (SEG_X + 1) * (SEG_Z + 1);
      const positions = new Float32Array(vertCount * 3);
      const normals = new Float32Array(vertCount * 3);
      const colors = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const indices = [];

      for (let iz = 0; iz < SEG_Z; iz++) {
        for (let ix = 0; ix < SEG_X; ix++) {
          const a = iz * (SEG_X + 1) + ix;
          const b = a + 1;
          const c = a + (SEG_X + 1);
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setIndex(indices);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

      const mesh = new THREE.Mesh(geo, this.terrainMat);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);

      const chunk = {
        index: -9999,
        mesh,
        geo,
        positions,
        normals,
        colors,
        uvs,
      };
      this.chunks.push(chunk);
      this._populateChunk(chunk, i - 1);
    }
  }

  _populateChunk(chunk, chunkIndex) {
    if (chunk.index === chunkIndex) return;
    chunk.index = chunkIndex;

    const zStart = -chunkIndex * CHUNK_LEN;
    const dx = CHUNK_WIDTH / SEG_X;
    const dz = CHUNK_LEN / SEG_Z;
    const norm = this._normalTmp;

    let ptr3 = 0;
    let ptr2 = 0;

    for (let iz = 0; iz <= SEG_Z; iz++) {
      const z = zStart - iz * dz;
      const trailX = getTrailCenterX(z);
      const distDown = -z;

      for (let ix = 0; ix <= SEG_X; ix++) {
        const x = trailX + (ix * dx - CHUNK_WIDTH * 0.5);
        const y = getTerrainHeight(x, z);
        getTerrainNormal(x, z, norm);

        chunk.positions[ptr3] = x;
        chunk.positions[ptr3 + 1] = y;
        chunk.positions[ptr3 + 2] = z;

        chunk.normals[ptr3] = norm.x;
        chunk.normals[ptr3 + 1] = norm.y;
        chunk.normals[ptr3 + 2] = norm.z;

        chunk.uvs[ptr2] = x * 0.17;
        chunk.uvs[ptr2 + 1] = z * 0.17;

        // Biome & slope-driven realistic vertex coloring
        const d = Math.abs(x - trailX);
        const patch = valueNoise2D(x * 0.14, z * 0.075);
        const grit = (valueNoise2D(x * 0.55, z * 0.55) - 0.5) * 0.06;

        // Base crisp alpine snow
        let r = 0.91 + grit * 0.4;
        let g = 0.95 + grit * 0.4;
        let b = 0.99;

        // Trail surface blending
        const trailFactor = 1 - THREE.MathUtils.smoothstep(d, 2.4, 5.4);
        if (trailFactor > 0.01) {
          let tr = 0.85;
          let tg = 0.90;
          let tb = 0.96;

          if (distDown < 1050) {
            if (patch < 0.28) {
              // Glacier blue ice sheen
              tr = 0.66;
              tg = 0.85;
              tb = 0.97;
            } else if (patch > 0.6) {
              // Exposed high-alpine scree gravel
              tr = 0.44;
              tg = 0.39;
              tb = 0.34;
            }
          } else if (distDown < 2150) {
            // Forest dirt & mud singletrack
            const dirtMix = THREE.MathUtils.smoothstep(patch, 0.18, 0.48);
            tr = THREE.MathUtils.lerp(0.84, 0.42, dirtMix);
            tg = THREE.MathUtils.lerp(0.88, 0.33, dirtMix);
            tb = THREE.MathUtils.lerp(0.94, 0.24, dirtMix);
          } else {
            // Rocky dusty canyon bed
            const rockMix = THREE.MathUtils.smoothstep(patch, 0.4, 0.68);
            tr = THREE.MathUtils.lerp(0.50, 0.36, rockMix);
            tg = THREE.MathUtils.lerp(0.41, 0.36, rockMix);
            tb = THREE.MathUtils.lerp(0.32, 0.38, rockMix);
          }

          // Subtle twin tire ruts darkening
          const rutDark = 1 - Math.exp(-Math.pow(Math.abs(d - 0.85), 2) / 0.35) * 0.14;
          r = THREE.MathUtils.lerp(r, tr * rutDark + grit, trailFactor);
          g = THREE.MathUtils.lerp(g, tg * rutDark + grit, trailFactor);
          b = THREE.MathUtils.lerp(b, tb * rutDark + grit, trailFactor);
        }

        // Exposed dark granite cliff rock on steep faces
        const steep = THREE.MathUtils.smoothstep(1 - norm.y, 0.19, 0.44);
        if (steep > 0.01) {
          r = THREE.MathUtils.lerp(r, 0.26 + grit, steep);
          g = THREE.MathUtils.lerp(g, 0.28 + grit, steep);
          b = THREE.MathUtils.lerp(b, 0.32 + grit, steep);
        }

        chunk.colors[ptr3] = THREE.MathUtils.clamp(r, 0.05, 1);
        chunk.colors[ptr3 + 1] = THREE.MathUtils.clamp(g, 0.05, 1);
        chunk.colors[ptr3 + 2] = THREE.MathUtils.clamp(b, 0.05, 1);

        ptr3 += 3;
        ptr2 += 2;
      }
    }

    chunk.geo.attributes.position.needsUpdate = true;
    chunk.geo.attributes.normal.needsUpdate = true;
    chunk.geo.attributes.color.needsUpdate = true;
    chunk.geo.attributes.uv.needsUpdate = true;
  }

  _buildDistantAlps() {
    this.vistaGroup = new THREE.Group();
    const peakMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
      flatShading: true,
    });

    const rand = seededRandom(9001);
    for (let i = 0; i < 38; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const radius = 95 + rand() * 145;
      const height = 160 + rand() * 260;
      const geo = new THREE.ConeGeometry(radius, height, 7, 4);
      const pos = geo.attributes.position;
      const cols = new Float32Array(pos.count * 3);

      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vy = pos.getY(v);
        const vz = pos.getZ(v);
        const jitter = (rand() - 0.5) * radius * 0.22 * (1 - (vy + height * 0.5) / height);
        pos.setXYZ(v, vx + jitter, vy, vz + jitter);

        const snowLine = THREE.MathUtils.smoothstep(vy, -height * 0.15, height * 0.22);
        cols[v * 3] = THREE.MathUtils.lerp(0.24, 0.94, snowLine);
        cols[v * 3 + 1] = THREE.MathUtils.lerp(0.27, 0.97, snowLine);
        cols[v * 3 + 2] = THREE.MathUtils.lerp(0.33, 1.0, snowLine);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.computeVertexNormals();

      const peak = new THREE.Mesh(geo, peakMat);
      const z = 120 - (i / 38) * (COURSE_LENGTH + 950);
      const x = side * (165 + rand() * 290);
      const y = z * 0.275 + height * 0.26 - 30;
      peak.position.set(x, y, z);
      peak.rotation.y = rand() * Math.PI * 2;
      this.vistaGroup.add(peak);
    }

    // Towering distant horizon peaks directly ahead behind finish valley
    for (let j = 0; j < 9; j++) {
      const radius = 180 + j * 18;
      const height = 310 + (j % 3) * 110;
      const geo = new THREE.ConeGeometry(radius, height, 8, 3);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: 0xdce8f5,
          roughness: 0.85,
          flatShading: true,
        })
      );
      mesh.position.set((j - 4) * 155, FINISH_Z * 0.275 + 75, FINISH_Z - 520 - (j % 2) * 160);
      this.vistaGroup.add(mesh);
    }

    this.scene.add(this.vistaGroup);
  }

  _buildForest(seed) {
    const rand = seededRandom(seed + 55);
    const treeCount = 920;

    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4b321c,
      roughness: 0.92,
    });

    // Multi-tier pine foliage cone
    const coneGeo = new THREE.ConeGeometry(2.15, 6.8, 7);
    coneGeo.translate(0, 5.1, 0);
    const conePos = coneGeo.attributes.position;
    const coneCols = new Float32Array(conePos.count * 3);
    for (let i = 0; i < conePos.count; i++) {
      const py = conePos.getY(i);
      const snowCap = py > 6.5 ? 0.85 : py > 4.2 ? 0.3 : 0.05;
      coneCols[i * 3] = THREE.MathUtils.lerp(0.11, 0.92, snowCap);
      coneCols[i * 3 + 1] = THREE.MathUtils.lerp(0.26, 0.96, snowCap);
      coneCols[i * 3 + 2] = THREE.MathUtils.lerp(0.16, 1.0, snowCap);
    }
    coneGeo.setAttribute('color', new THREE.BufferAttribute(coneCols, 3));

    const coneMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      flatShading: true,
    });

    this.forestTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    this.forestSnowCones = new THREE.InstancedMesh(coneGeo, coneMat, treeCount);
    this.forestTrunks.castShadow = true;
    this.forestSnowCones.castShadow = true;
    this.forestSnowCones.receiveShadow = true;
    this.forestTrunks.frustumCulled = false;
    this.forestSnowCones.frustumCulled = false;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < treeCount; i++) {
      const z = -15 - rand() * (COURSE_LENGTH + 80);
      const trailX = getTrailCenterX(z);
      const side = rand() < 0.5 ? -1 : 1;
      const inForestZone = -z > 900 && -z < 2250;
      const minOffset = inForestZone ? 6.4 : 8.2;
      const x = trailX + side * (minOffset + Math.pow(rand(), 1.35) * 34);
      const y = getTerrainHeight(x, z) - 0.25;
      const scale = 0.78 + rand() * 0.85;

      dummy.position.set(x, y, z);
      dummy.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
      dummy.scale.set(scale, scale * (0.9 + rand() * 0.35), scale);
      dummy.updateMatrix();

      this.forestTrunks.setMatrixAt(i, dummy.matrix);
      this.forestSnowCones.setMatrixAt(i, dummy.matrix);
    }

    this.forestTrunks.instanceMatrix.needsUpdate = true;
    this.forestSnowCones.instanceMatrix.needsUpdate = true;
    this.scene.add(this.forestTrunks);
    this.scene.add(this.forestSnowCones);
  }

  buildCourse(seed = 1337) {
    // Clear existing dynamic course obstacles
    while (this.obstacleGroup.children.length > 0) {
      this.obstacleGroup.remove(this.obstacleGroup.children[0]);
    }
    this.obstacles.length = 0;

    const rand = seededRandom(seed);

    // Guaranteed immediate opening action sequence (-58m to -260m) showcasing every particle FX!
    this._spawnWoodFence(-58, getTrailCenterX(-58));
    this._spawnBarrel(-96, getTrailCenterX(-96) + 1.8);
    this._spawnIceGate(-134, getTrailCenterX(-134));
    this._spawnRamp(-178, getTrailCenterX(-178));
    this._spawnWoodCrateStack(-222, getTrailCenterX(-222) - 0.8);
    this._spawnSpikeGate(-260, getTrailCenterX(-260) + 1.5);

    // Procedural dense action course from -295m to -3130m
    let z = -295;
    let nextCheckpoint = -650;
    let nextRamp = -390;

    while (z > FINISH_Z + 80) {
      const trailX = getTrailCenterX(z);
      const zone = getZoneInfo(z).id;

      if (z <= nextCheckpoint) {
        this._spawnCheckpoint(z, trailX, false);
        nextCheckpoint -= 650;
        z -= 26;
        continue;
      }

      if (z <= nextRamp) {
        const rx = trailX + (rand() - 0.5) * 3.2;
        this._spawnRamp(z, rx);
        // Optional smashable crate/fence right before or after landing for cinematic combos!
        if (rand() < 0.65) {
          const targetZ = z - 34;
          const tx = getTrailCenterX(targetZ) + (rx - trailX) * 0.5;
          if (zone === 'glacier') this._spawnIceGate(targetZ, tx);
          else this._spawnWoodFence(targetZ, tx);
        }
        nextRamp -= 185 + rand() * 85;
        z -= 44;
        continue;
      }

      const roll = rand();
      const offset = (rand() - 0.5) * 7.6;
      const ox = trailX + offset;

      if (roll < 0.20) {
        this._spawnWoodFence(z, trailX + (rand() - 0.5) * 4.5);
      } else if (roll < 0.34) {
        if (zone === 'glacier' || rand() < 0.3) {
          this._spawnIceGate(z, trailX + (rand() - 0.5) * 4.2);
        } else {
          this._spawnWoodCrateStack(z, ox);
        }
      } else if (roll < 0.48) {
        this._spawnBarrel(z, ox);
        if (rand() < 0.45) {
          this._spawnWoodCrateStack(z - 2.5, ox + (offset > 0 ? -2.2 : 2.2));
        }
      } else if (roll < 0.62) {
        this._spawnSpikeGate(z, trailX + (rand() - 0.5) * 5.6);
      } else if (roll < 0.82) {
        this._spawnBoulder(z, ox, 1.15 + rand() * 0.85);
      } else {
        this._spawnSlalomTree(z, trailX + (rand() < 0.5 ? -1 : 1) * (2.2 + rand() * 2.8));
      }

      z -= 21 + rand() * 15;
    }

    // Grand Finish Arch at FINISH_Z
    this._spawnCheckpoint(FINISH_Z, getTrailCenterX(FINISH_Z), true);
  }

  _placeOnSlope(group, x, z, alignYawToTrail = true) {
    const y = getTerrainHeight(x, z);
    group.position.set(x, y, z);
    if (alignYawToTrail) {
      const slopeX = getTrailSlopeX(z);
      group.rotation.y = Math.atan2(-slopeX, 1);
    }
    this.obstacleGroup.add(group);
    return y;
  }

  _spawnWoodFence(z, x) {
    const group = new THREE.Group();
    const postGeo = new THREE.BoxGeometry(0.18, 1.65, 0.18);
    const plankGeo = new THREE.BoxGeometry(4.2, 0.34, 0.1);

    for (const px of [-1.85, 0, 1.85]) {
      const post = new THREE.Mesh(postGeo, this.matWood);
      post.position.set(px, 0.75, 0);
      post.castShadow = true;
      group.add(post);
    }
    for (const py of [0.58, 1.08, 1.48]) {
      const plank = new THREE.Mesh(plankGeo, py === 1.08 ? this.matHazardWood : this.matWood);
      plank.position.set(0, py, 0.08);
      plank.castShadow = true;
      group.add(plank);
    }

    const y = this._placeOnSlope(group, x, z);
    this.obstacles.push({
      type: 'wood_fence',
      x,
      y,
      z,
      halfWidth: 2.25,
      halfDepth: 0.75,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnWoodCrateStack(z, x) {
    const group = new THREE.Group();
    const crateGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
    const layouts = [
      [-0.62, 0.55, 0],
      [0.62, 0.55, 0.08],
      [0.0, 1.68, -0.04],
    ];
    for (let i = 0; i < layouts.length; i++) {
      const mesh = new THREE.Mesh(crateGeo, i === 2 ? this.matHazardWood : this.matWood);
      mesh.position.set(layouts[i][0], layouts[i][1], layouts[i][2]);
      mesh.rotation.y = (i - 1) * 0.12;
      mesh.castShadow = true;
      group.add(mesh);
    }
    const y = this._placeOnSlope(group, x, z);
    this.obstacles.push({
      type: 'wood_crate',
      x,
      y,
      z,
      halfWidth: 1.45,
      halfDepth: 0.85,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnIceGate(z, x) {
    const group = new THREE.Group();
    const offsets = [-1.35, -0.65, 0.0, 0.7, 1.35];
    for (let i = 0; i < offsets.length; i++) {
      const h = 1.9 + (i % 2) * 0.85 + (i === 2 ? 0.5 : 0);
      const spireGeo = new THREE.ConeGeometry(0.42, h, 5);
      const spire = new THREE.Mesh(spireGeo, this.matIce);
      spire.position.set(offsets[i], h * 0.45, (i % 2 - 0.5) * 0.25);
      spire.rotation.z = (offsets[i] * -0.14);
      spire.castShadow = true;
      group.add(spire);
    }
    const y = this._placeOnSlope(group, x, z);
    this.obstacles.push({
      type: 'ice_gate',
      x,
      y,
      z,
      halfWidth: 1.9,
      halfDepth: 0.85,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnBarrel(z, x) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.38, 12), this.matBarrel);
    body.position.y = 0.68;
    body.castShadow = true;
    group.add(body);

    const ringGeo = new THREE.TorusGeometry(0.53, 0.04, 6, 14);
    ringGeo.rotateX(Math.PI * 0.5);
    for (const ry of [0.35, 1.02]) {
      const ring = new THREE.Mesh(ringGeo, this.matDarkMetal);
      ring.position.y = ry;
      group.add(ring);
    }

    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), this.matFlareGlow);
    ember.position.set(0.12, 1.42, 0);
    group.add(ember);

    const y = this._placeOnSlope(group, x, z, false);
    this.obstacles.push({
      type: 'barrel',
      x,
      y,
      z,
      radius: 0.95,
      active: true,
      nearMissed: false,
      smokeTimer: Math.random() * 0.1,
      mesh: group,
    });
  }

  _spawnSpikeGate(z, x) {
    const group = new THREE.Group();
    const crossBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 3.1, 7), this.matWood);
    crossBeam.rotation.z = Math.PI * 0.5;
    crossBeam.position.y = 0.72;
    crossBeam.castShadow = true;
    group.add(crossBeam);

    const spikeBodyGeo = new THREE.CylinderGeometry(0.05, 0.12, 1.45, 6);
    const spikeTipGeo = new THREE.ConeGeometry(0.08, 0.45, 6);

    for (let sx = -1.25; sx <= 1.26; sx += 0.5) {
      const spikeHolder = new THREE.Group();
      spikeHolder.position.set(sx, 0.65, 0.15);
      spikeHolder.rotation.x = 0.58; // Pointing menacingly uphill toward oncoming rider!

      const shaft = new THREE.Mesh(spikeBodyGeo, this.matWood);
      shaft.castShadow = true;
      spikeHolder.add(shaft);

      const tip = new THREE.Mesh(spikeTipGeo, this.matBloodTip);
      tip.position.y = 0.9;
      spikeHolder.add(tip);

      group.add(spikeHolder);
    }

    const y = this._placeOnSlope(group, x, z);
    this.obstacles.push({
      type: 'spike_gate',
      x,
      y,
      z,
      halfWidth: 1.65,
      halfDepth: 0.9,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnBoulder(z, x, radius = 1.5) {
    const group = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(radius, 1);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.82 + valueNoise2D(vx * 1.5 + z, vz * 1.5 + x) * 0.36;
      pos.setXYZ(i, vx * n, vy * (0.78 + n * 0.18), vz * n);
    }
    rockGeo.computeVertexNormals();

    const rock = new THREE.Mesh(rockGeo, this.matRock);
    rock.position.y = radius * 0.52;
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);

    const y = this._placeOnSlope(group, x, z, false);
    this.obstacles.push({
      type: 'rock',
      x,
      y,
      z,
      radius: radius * 0.88,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnSlalomTree(z, x) {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 3.6, 7), this.matWood);
    trunk.position.y = 1.7;
    trunk.castShadow = true;
    group.add(trunk);

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x1e4229,
      roughness: 0.86,
      flatShading: true,
    });
    for (let tier = 0; tier < 3; tier++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.1 - tier * 0.42, 2.9 - tier * 0.3, 7),
        foliageMat
      );
      cone.position.y = 3.6 + tier * 1.55;
      cone.castShadow = true;
      group.add(cone);
    }

    const y = this._placeOnSlope(group, x, z, false);
    this.obstacles.push({
      type: 'tree',
      x,
      y,
      z,
      radius: 0.72,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnRamp(z, x) {
    const group = new THREE.Group();
    const width = 5.4;
    const length = 7.6;
    const height = 2.35;

    // Wedge geometry rising from z = +length/2 (entry) to z = -length/2 (lip)
    const shape = new THREE.Shape();
    shape.moveTo(-length * 0.5, 0);
    shape.lineTo(length * 0.5, 0);
    shape.lineTo(length * 0.5, height);
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: false,
    });
    // Orient extruded wedge so width is along X, entry at +Z, launch lip at -Z!
    extrudeGeo.translate(0, 0, -width * 0.5);
    extrudeGeo.rotateY(Math.PI * 0.5);

    const deck = new THREE.Mesh(extrudeGeo, this.matWood);
    deck.position.y = -0.06;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // Side hazard rails & twin glowing alpine signal flares at the launch lip
    for (const side of [-1, 1]) {
      const flareStick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.65, 6),
        this.matBarrel
      );
      flareStick.position.set(side * (width * 0.5 + 0.25), height + 0.1, -length * 0.5);
      group.add(flareStick);

      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), this.matFlareGlow);
      glow.position.set(side * (width * 0.5 + 0.25), height + 0.45, -length * 0.5);
      group.add(glow);
    }

    const y = this._placeOnSlope(group, x, z, false);
    const hEntry = getTerrainHeight(x, z + length * 0.5);
    const hExit = getTerrainHeight(x, z - length * 0.5);
    group.rotation.x = -Math.atan2(hEntry - hExit, length);
    this.obstacles.push({
      type: 'ramp',
      x,
      y,
      z,
      width,
      length,
      height,
      active: true,
      smokeTimer: 0,
      mesh: group,
    });
  }

  _spawnCheckpoint(z, x, isFinish = false) {
    const group = new THREE.Group();
    const span = 11.5;
    const poleGeo = new THREE.CylinderGeometry(0.22, 0.26, 7.6, 8);

    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, this.matWood);
      pole.position.set(side * span * 0.5, 3.6, 0);
      pole.castShadow = true;
      group.add(pole);

      const flare = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), this.matFlareGlow);
      flare.position.set(side * (span * 0.5 + 0.6), 0.45, 0.4);
      group.add(flare);
    }

    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(span, 1.55),
      isFinish ? this.matFinishBanner : this.matBanner
    );
    banner.position.set(0, 6.3, 0);
    banner.castShadow = true;
    group.add(banner);

    const y = this._placeOnSlope(group, x, z);
    this.obstacles.push({
      type: isFinish ? 'finish' : 'checkpoint',
      x,
      y,
      z,
      halfWidth: span * 0.55,
      active: true,
      triggered: false,
      smokeTimer: 0,
      mesh: group,
    });
  }

  getRampHeightBoost(x, z) {
    for (let i = 0; i < this.obstacles.length; i++) {
      const ob = this.obstacles[i];
      if (ob.type !== 'ramp') continue;
      if (Math.abs(z - ob.z) > ob.length * 0.54) continue;
      if (Math.abs(x - ob.x) > ob.width * 0.52) continue;

      // Progress from +length/2 (entry = 0) to -length/2 (lip = 1)
      const t = THREE.MathUtils.clamp((ob.z + ob.length * 0.5 - z) / ob.length, 0, 1);
      return {
        boostY: t * ob.height,
        onRamp: true,
        nearLip: t > 0.82,
        ramp: ob,
      };
    }
    return { boostY: 0, onRamp: false, nearLip: false, ramp: null };
  }

  update(dt, playerZ) {
    // 1. Recycle rolling terrain chunks seamlessly around playerZ
    const currentChunkIdx = Math.floor(-playerZ / CHUNK_LEN);
    const desiredStart = currentChunkIdx - 1;

    // Collect desired indices [desiredStart .. desiredStart + CHUNK_COUNT - 1]
    const used = new Set();
    for (const chunk of this.chunks) {
      if (chunk.index >= desiredStart && chunk.index < desiredStart + CHUNK_COUNT) {
        used.add(chunk.index);
      }
    }
    let nextAssign = desiredStart;
    for (const chunk of this.chunks) {
      if (chunk.index < desiredStart || chunk.index >= desiredStart + CHUNK_COUNT) {
        while (used.has(nextAssign)) nextAssign++;
        this._populateChunk(chunk, nextAssign);
        used.add(nextAssign);
      }
    }

    // 2. Toggle visibility window & emit continuous smoke from nearby barrels, ramps & checkpoint flares!
    for (let i = 0; i < this.obstacles.length; i++) {
      const ob = this.obstacles[i];
      const dz = ob.z - playerZ;
      const inWindow = ob.active && dz < 75 && dz > -420;
      ob.mesh.visible = inWindow;
      if (!inWindow) continue;

      if (ob.type === 'barrel') {
        ob.smokeTimer -= dt;
        if (ob.smokeTimer <= 0) {
          ob.smokeTimer = 0.07 + Math.random() * 0.05;
          this.particles.emitSmoke(ob.x, ob.y + 1.48, ob.z, 'black', 0.65);
        }
      } else if (ob.type === 'ramp') {
        ob.smokeTimer -= dt;
        if (ob.smokeTimer <= 0) {
          ob.smokeTimer = 0.055;
          const lipZ = ob.z - ob.length * 0.5;
          const lipY = getTerrainHeight(ob.x, lipZ) + ob.height + 0.3;
          this.particles.emitSmoke(ob.x - ob.width * 0.52, lipY, lipZ, 'flare', 0.7);
          this.particles.emitSmoke(ob.x + ob.width * 0.52, lipY, lipZ, 'flare', 0.7);
        }
      } else if (ob.type === 'checkpoint' || ob.type === 'finish') {
        ob.smokeTimer -= dt;
        if (ob.smokeTimer <= 0) {
          ob.smokeTimer = 0.06;
          this.particles.emitSmoke(ob.x - 6.2, ob.y + 0.6, ob.z, 'flare', 0.9);
          this.particles.emitSmoke(ob.x + 6.2, ob.y + 0.6, ob.z, 'flare', 0.9);
        }
      }
    }
  }
}
