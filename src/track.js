import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const COURSE_LENGTH = 3200;
export const FINISH_Z = -COURSE_LENGTH;

const CHUNK_COUNT = 9;
const CHUNK_LEN = 80;
const CHUNK_WIDTH = 124;
const SEG_X = 88;
const SEG_Z = 64;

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

function ridgedFbm2D(x, z, octaves = 5) {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  let weight = 1.0;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq + i * 31.7, z * freq - i * 19.3);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal = signal * signal * weight;
    weight = THREE.MathUtils.clamp(signal * 1.8, 0.15, 1.0);
    sum += signal * amp;
    norm += amp;
    freq *= 2.07;
    amp *= 0.49;
  }
  return sum / norm;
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
  if (d > 5.0) return 'snow';

  const dist = -z;
  const patch = valueNoise2D(x * 0.14, z * 0.075);

  if (dist < 1050) {
    if (d < 3.3 && patch > 0.63) return 'dirt';
    if (patch < 0.24) return 'ice';
    return 'snow';
  }
  if (dist < 2150) {
    if (d < 3.8 && patch > 0.25) return 'dirt';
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

  const baseDescent = z * 0.275;
  const startFlat = THREE.MathUtils.smoothstep(-z, 10, 90);
  const rollers = startFlat * (Math.sin(z * 0.037) * 2.15 + Math.cos(z * 0.092) * 0.62);

  const curveSecondDeriv =
    getTrailCenterX(z - 8) - 2 * trailX + getTrailCenterX(z + 8);
  const camber =
    THREE.MathUtils.clamp(curveSecondDeriv * 0.18, -0.5, 0.5) *
    THREE.MathUtils.clamp(d / 6, -1, 1);

  const wallOffset = Math.max(0, absD - 5.2);
  const canyonWall = Math.pow(wallOffset, 1.58) * 0.36;

  // Natural ridged alpine rock ledges & wind-sculpted snow cornices off-trail
  const cragAmp = THREE.MathUtils.smoothstep(absD, 4.0, 17.0);
  const ridged = ridgedFbm2D(x * 0.045, z * 0.045, 4);
  const detail = valueNoise2D(x * 0.24, z * 0.24) - 0.5;
  const crag = cragAmp * ((ridged - 0.32) * 9.5 + detail * 1.35);

  const rut = Math.exp(-(d * d) / 4.8) * -0.16;

  return baseDescent + rollers + camber + canyonWall + crag + rut;
}

export function getTerrainNormal(x, z, out = new THREE.Vector3()) {
  const eps = 0.26;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hB = getTerrainHeight(x, z - eps);
  const hF = getTerrainHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hB - hF).normalize();
}

function createRealisticSpruceBoughGeometry() {
  // Build 18 layered, drooping 3D spruce boughs in 5 radial tiers
  const parts = [];
  const tiers = [
    { y: 1.5, len: 2.35, width: 1.85, droop: 0.58, count: 5 },
    { y: 2.7, len: 2.0, width: 1.55, droop: 0.52, count: 4 },
    { y: 3.9, len: 1.62, width: 1.3, droop: 0.46, count: 4 },
    { y: 5.0, len: 1.22, width: 1.0, droop: 0.4, count: 3 },
    { y: 5.95, len: 0.85, width: 0.72, droop: 0.3, count: 3 },
  ];

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    for (let i = 0; i < tier.count; i++) {
      const yaw = (i / tier.count) * Math.PI * 2 + t * 0.85;
      const plane = new THREE.PlaneGeometry(tier.width, tier.len, 2, 2);

      // Slight arch/cupping in the bough so it has real 3D volume from every angle
      const pos = plane.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v);
        const py = pos.getY(v); // +len/2 at top (trunk), -len/2 at tip
        const distFromTrunk = Math.max(0, tier.len * 0.5 - py);
        const archZ = -Math.pow(distFromTrunk / tier.len, 1.7) * 0.32 - Math.abs(px) * 0.14;
        pos.setZ(v, archZ);
      }
      // Shift pivot to top-center (where branch meets trunk)
      plane.translate(0, -tier.len * 0.5, 0);
      // Pitch outward from vertical trunk so tip droops outward & downward
      plane.rotateX(0.96 - tier.droop * 0.35);
      plane.rotateY(yaw);
      plane.translate(0, tier.y + tier.len * 0.35, 0);
      plane.computeVertexNormals();
      parts.push(plane);
    }
  }

  // Crown spire crossed planes at top
  for (let c = 0; c < 2; c++) {
    const crown = new THREE.PlaneGeometry(0.68, 1.35);
    crown.rotateY((c * Math.PI) / 2);
    crown.translate(0, 6.55, 0);
    parts.push(crown);
  }

  return mergeGeometries(parts, false);
}

export class AlpineTrack {
  constructor(scene, textures, particles) {
    this.scene = scene;
    this.textures = textures;
    this.particles = particles;

    textures.terrainNormal.repeat.set(1, 1);
    textures.terrainRoughness.repeat.set(1, 1);

    this.terrainMat = this._createAlpineTerrainMaterial(textures);

    this.chunks = [];
    this._normalTmp = new THREE.Vector3();
    this._initChunks();
    this._buildDistantAlps();
    this._buildSharedMaterials();

    this.obstacles = [];
    this.obstacleGroup = new THREE.Group();
    this.scene.add(this.obstacleGroup);

    this.forestTrunks = null;
    this.forestBoughs = null;
    this._buildForest(1337);
    this.buildCourse(1337);
  }

  _createAlpineTerrainMaterial(textures) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: textures.terrainNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: textures.terrainRoughness,
      roughness: 0.82,
      metalness: 0.03,
    });

    // Inject per-pixel procedural rock strata, snow micro-glitter & gravel grit!
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
        `
        )
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          #include <beginnormal_vertex>
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;

          float hash31(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.yzx + 33.33);
            return fract((p.x + p.y) * p.z);
          }

          float noise3(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
                  mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
                  mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }
        `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>

          vec3 wp = vTerrainWorldPos;
          vec3 wn = normalize(vTerrainWorldNormal);

          // Multi-scale procedural rock strata & gravel grit
          float nMacro = noise3(wp * 0.28);
          float nMid = noise3(wp * 1.45);
          float nFine = noise3(wp * 7.5);
          float strata = sin(wp.y * 2.4 + nMacro * 5.2 + wp.x * 0.35) * 0.5 + 0.5;

          // Steepness rock transition with jagged noise mask (breaks up smooth vertex boundaries!)
          float rockMask = smoothstep(0.14, 0.40, (1.0 - wn.y) + (nMid - 0.5) * 0.18);
          vec3 graniteBase = mix(vec3(0.17, 0.18, 0.20), vec3(0.36, 0.35, 0.33), strata * 0.7 + nFine * 0.3);
          graniteBase *= 0.78 + 0.42 * nMid;

          // Crisp snow sastrugi shading & gravel contrast on flatter ground
          float isSnow = smoothstep(0.55, 0.82, diffuseColor.b);
          vec3 groundCol = diffuseColor.rgb * (0.90 + 0.18 * nMid + 0.08 * (nFine - 0.5));

          // Cool blue ambient tint in snow micro-hollows
          groundCol = mix(groundCol, groundCol * vec3(0.86, 0.93, 1.04), isSnow * (1.0 - nMid) * 0.55);

          diffuseColor.rgb = mix(groundCol, graniteBase, rockMask);

          // Sunlit snow crystal micro-glitter!
          vec3 viewDirW = normalize(cameraPosition - wp);
          float glitterCell = hash31(floor(wp * 26.0) + floor(viewDirW * 9.0));
          float sparkle = step(0.986, glitterCell) * isSnow * (1.0 - rockMask);
          diffuseColor.rgb += vec3(0.75, 0.85, 1.0) * sparkle;
        `
        );
    };

    return mat;
  }

  _buildSharedMaterials() {
    this.matWood = new THREE.MeshStandardMaterial({
      map: this.textures.woodMap,
      roughness: 0.85,
      metalness: 0.03,
    });
    this.matBark = new THREE.MeshStandardMaterial({
      map: this.textures.barkMap,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.matPineBough = new THREE.MeshStandardMaterial({
      map: this.textures.pineBranchMap,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.8,
      metalness: 0.02,
    });
    this.matHazardWood = new THREE.MeshStandardMaterial({
      map: this.textures.hazardWoodMap,
      roughness: 0.76,
      metalness: 0.05,
    });
    this.matIce = new THREE.MeshStandardMaterial({
      color: 0xc4eeff,
      roughness: 0.08,
      metalness: 0.16,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 2.1,
      flatShading: true,
    });
    this.matRock = new THREE.MeshStandardMaterial({
      color: 0x454a52,
      normalMap: this.textures.terrainNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.88,
      metalness: 0.06,
    });
    this.matSnowCap = new THREE.MeshStandardMaterial({
      color: 0xeef5fc,
      normalMap: this.textures.terrainNormal,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.matBarrel = new THREE.MeshStandardMaterial({
      color: 0xa81f16,
      roughness: 0.44,
      metalness: 0.58,
    });
    this.matDarkMetal = new THREE.MeshStandardMaterial({
      color: 0x25292e,
      roughness: 0.38,
      metalness: 0.78,
    });
    this.matBloodTip = new THREE.MeshStandardMaterial({
      color: 0x6b060a,
      roughness: 0.22,
      metalness: 0.08,
    });
    this.matFlareGlow = new THREE.MeshStandardMaterial({
      color: 0xff3b14,
      emissive: 0xff3308,
      emissiveIntensity: 3.0,
      roughness: 0.3,
    });
    this.matSafetyNet = new THREE.MeshStandardMaterial({
      color: 0xe84814,
      roughness: 0.65,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.86,
    });
    this.matBanner = new THREE.MeshStandardMaterial({
      color: 0xc92218,
      emissive: 0x2b0503,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    this.matFinishBanner = new THREE.MeshStandardMaterial({
      color: 0xe8aa18,
      emissive: 0x422a00,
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

        chunk.uvs[ptr2] = x * 0.22;
        chunk.uvs[ptr2 + 1] = z * 0.22;

        const d = Math.abs(x - trailX);
        const patch = valueNoise2D(x * 0.14, z * 0.075);
        const edgeJitter = (valueNoise2D(x * 0.42, z * 0.42) - 0.5) * 1.35;

        // Crisp natural alpine snowpack
        let r = 0.90;
        let g = 0.94;
        let b = 0.99;

        const trailFactor = 1 - THREE.MathUtils.smoothstep(d + edgeJitter, 2.0, 5.1);
        if (trailFactor > 0.01) {
          let tr = 0.84;
          let tg = 0.89;
          let tb = 0.96;

          if (distDown < 1050) {
            if (patch < 0.28) {
              tr = 0.64;
              tg = 0.82;
              tb = 0.95;
            } else if (patch > 0.58) {
              tr = 0.36;
              tg = 0.32;
              tb = 0.28;
            }
          } else if (distDown < 2150) {
            const dirtMix = THREE.MathUtils.smoothstep(patch, 0.16, 0.48);
            tr = THREE.MathUtils.lerp(0.82, 0.34, dirtMix);
            tg = THREE.MathUtils.lerp(0.86, 0.27, dirtMix);
            tb = THREE.MathUtils.lerp(0.92, 0.20, dirtMix);
          } else {
            const rockMix = THREE.MathUtils.smoothstep(patch, 0.38, 0.68);
            tr = THREE.MathUtils.lerp(0.42, 0.30, rockMix);
            tg = THREE.MathUtils.lerp(0.35, 0.30, rockMix);
            tb = THREE.MathUtils.lerp(0.28, 0.32, rockMix);
          }

          const rutDark = 1 - Math.exp(-Math.pow(Math.abs(d - 0.75), 2) / 0.28) * 0.22;
          r = THREE.MathUtils.lerp(r, tr * rutDark, trailFactor);
          g = THREE.MathUtils.lerp(g, tg * rutDark, trailFactor);
          b = THREE.MathUtils.lerp(b, tb * rutDark, trailFactor);
        }

        chunk.colors[ptr3] = THREE.MathUtils.clamp(r, 0.04, 1);
        chunk.colors[ptr3 + 1] = THREE.MathUtils.clamp(g, 0.04, 1);
        chunk.colors[ptr3 + 2] = THREE.MathUtils.clamp(b, 0.04, 1);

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
    // Continuous Ridged-Multifractal Eroded Alpine Mountain Ranges (NO CONES!)
    this.vistaGroup = new THREE.Group();
    const vistaMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: this.textures.terrainNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.88,
      metalness: 0.02,
    });

    const buildRangeMesh = (xSign, zMin, zMax, xInner, xOuter, segZ, segX) => {
      const vertCount = (segX + 1) * (segZ + 1);
      const pos = new Float32Array(vertCount * 3);
      const col = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const idx = [];

      for (let iz = 0; iz < segZ; iz++) {
        for (let ix = 0; ix < segX; ix++) {
          const a = iz * (segX + 1) + ix;
          const b = a + 1;
          const c = a + (segX + 1);
          const d = c + 1;
          if (xSign > 0) idx.push(a, c, b, b, c, d);
          else idx.push(a, b, c, b, d, c);
        }
      }

      let p3 = 0;
      let p2 = 0;
      for (let iz = 0; iz <= segZ; iz++) {
        const tz = iz / segZ;
        const z = THREE.MathUtils.lerp(zMin, zMax, tz);
        const baseSlopeY = z * 0.275;

        for (let ix = 0; ix <= segX; ix++) {
          const tx = ix / segX; // 0 = inner valley edge, 1 = outer high massif
          const distOut = THREE.MathUtils.lerp(xInner, xOuter, tx);
          const x = xSign * distOut;

          const envelope = Math.sin(Math.min(1, tx * 1.18) * Math.PI * 0.82);
          const ridgeMajor = ridgedFbm2D(x * 0.0028 + 3.1, z * 0.0028 - 1.7, 5);
          const ridgeDetail = ridgedFbm2D(x * 0.011, z * 0.011, 3);
          const elevation =
            envelope * (ridgeMajor * 460 + ridgeDetail * 85) - (1 - tx) * 28;

          const y = baseSlopeY + elevation;
          pos[p3] = x;
          pos[p3 + 1] = y;
          pos[p3 + 2] = z;
          uvs[p2] = x * 0.04;
          uvs[p2 + 1] = z * 0.04;
          p3 += 3;
          p2 += 2;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setIndex(idx);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.computeVertexNormals();

      // Realistic alpine rock-face vs snow-gully shading from computed slope normal & altitude!
      const normAttr = geo.attributes.normal;
      for (let v = 0; v < vertCount; v++) {
        const ny = Math.abs(normAttr.getY(v));
        const wy = pos[v * 3 + 1] - pos[v * 3 + 2] * 0.275;
        const nPatch = valueNoise2D(pos[v * 3] * 0.025, pos[v * 3 + 2] * 0.025);

        // Snow clings to gentler slopes & couloirs; sheer arêtes expose dark granite!
        const snowHold = THREE.MathUtils.smoothstep(ny + nPatch * 0.18 + wy * 0.0005, 0.56, 0.78);
        const rockTone = 0.16 + nPatch * 0.12;
        col[v * 3] = THREE.MathUtils.lerp(rockTone, 0.91, snowHold);
        col[v * 3 + 1] = THREE.MathUtils.lerp(rockTone * 1.04, 0.95, snowHold);
        col[v * 3 + 2] = THREE.MathUtils.lerp(rockTone * 1.15, 1.0, snowHold);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

      const mesh = new THREE.Mesh(geo, vistaMat);
      mesh.frustumCulled = false;
      return mesh;
    };

    // Left & Right flanking Alpine Massifs
    this.vistaGroup.add(buildRangeMesh(-1, 250, FINISH_Z - 1400, 56, 980, 120, 34));
    this.vistaGroup.add(buildRangeMesh(1, 250, FINISH_Z - 1400, 56, 980, 120, 34));

    // Grand Horizon Alpine Amphitheater Wall behind Finish Valley
    const backSegX = 76;
    const backSegZ = 28;
    const bCount = (backSegX + 1) * (backSegZ + 1);
    const bPos = new Float32Array(bCount * 3);
    const bCol = new Float32Array(bCount * 3);
    const bUv = new Float32Array(bCount * 2);
    const bIdx = [];

    for (let iz = 0; iz < backSegZ; iz++) {
      for (let ix = 0; ix < backSegX; ix++) {
        const a = iz * (backSegX + 1) + ix;
        const b = a + 1;
        const c = a + (backSegX + 1);
        const d = c + 1;
        bIdx.push(a, c, b, b, c, d);
      }
    }

    let bp3 = 0;
    let bp2 = 0;
    for (let iz = 0; iz <= backSegZ; iz++) {
      const tz = iz / backSegZ;
      const z = THREE.MathUtils.lerp(FINISH_Z - 120, FINISH_Z - 1450, tz);
      for (let ix = 0; ix <= backSegX; ix++) {
        const x = THREE.MathUtils.lerp(-1050, 1050, ix / backSegX);
        const env = THREE.MathUtils.smoothstep(tz, 0.04, 0.65);
        const r1 = ridgedFbm2D(x * 0.0024 + 7.4, z * 0.0024, 5);
        const r2 = ridgedFbm2D(x * 0.009, z * 0.009, 3);
        const y = FINISH_Z * 0.275 - 25 + env * (r1 * 540 + r2 * 90);
        bPos[bp3] = x;
        bPos[bp3 + 1] = y;
        bPos[bp3 + 2] = z;
        bUv[bp2] = x * 0.04;
        bUv[bp2 + 1] = z * 0.04;
        bp3 += 3;
        bp2 += 2;
      }
    }
    const backGeo = new THREE.BufferGeometry();
    backGeo.setIndex(bIdx);
    backGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    backGeo.setAttribute('uv', new THREE.BufferAttribute(bUv, 2));
    backGeo.computeVertexNormals();
    const bn = backGeo.attributes.normal;
    for (let v = 0; v < bCount; v++) {
      const ny = Math.abs(bn.getY(v));
      const np = valueNoise2D(bPos[v * 3] * 0.02, bPos[v * 3 + 2] * 0.02);
      const snow = THREE.MathUtils.smoothstep(ny + np * 0.2, 0.5, 0.74);
      bCol[v * 3] = THREE.MathUtils.lerp(0.18, 0.92, snow);
      bCol[v * 3 + 1] = THREE.MathUtils.lerp(0.20, 0.96, snow);
      bCol[v * 3 + 2] = THREE.MathUtils.lerp(0.25, 1.0, snow);
    }
    backGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
    const backMesh = new THREE.Mesh(backGeo, vistaMat);
    backMesh.frustumCulled = false;
    this.vistaGroup.add(backMesh);

    this.scene.add(this.vistaGroup);
  }

  _buildForest(seed) {
    const rand = seededRandom(seed + 55);
    const treeCount = 780;

    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.28, 6.8, 7);
    trunkGeo.translate(0, 3.3, 0);

    const boughGeo = createRealisticSpruceBoughGeometry();

    this.forestTrunks = new THREE.InstancedMesh(trunkGeo, this.matBark, treeCount);
    this.forestBoughs = new THREE.InstancedMesh(boughGeo, this.matPineBough, treeCount);
    this.forestTrunks.castShadow = false;
    this.forestBoughs.castShadow = true;
    this.forestBoughs.receiveShadow = true;
    this.forestTrunks.frustumCulled = false;
    this.forestBoughs.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    for (let i = 0; i < treeCount; i++) {
      const z = -18 - rand() * (COURSE_LENGTH + 80);
      const trailX = getTrailCenterX(z);
      const side = rand() < 0.5 ? -1 : 1;
      const inForestZone = -z > 900 && -z < 2250;
      const minOffset = inForestZone ? 6.2 : 8.0;
      const x = trailX + side * (minOffset + Math.pow(rand(), 1.35) * 38);
      const y = getTerrainHeight(x, z) - 0.3;
      const scale = 0.85 + rand() * 0.95;

      dummy.position.set(x, y, z);
      dummy.rotation.set((rand() - 0.5) * 0.07, rand() * Math.PI * 2, (rand() - 0.5) * 0.07);
      dummy.scale.set(scale, scale * (0.92 + rand() * 0.35), scale);
      dummy.updateMatrix();

      this.forestTrunks.setMatrixAt(i, dummy.matrix);
      this.forestBoughs.setMatrixAt(i, dummy.matrix);

      const shade = 0.82 + rand() * 0.32;
      tint.setRGB(shade, shade * (0.96 + rand() * 0.08), shade);
      this.forestBoughs.setColorAt(i, tint);
    }

    this.forestTrunks.instanceMatrix.needsUpdate = true;
    this.forestBoughs.instanceMatrix.needsUpdate = true;
    if (this.forestBoughs.instanceColor) this.forestBoughs.instanceColor.needsUpdate = true;
    this.scene.add(this.forestTrunks);
    this.scene.add(this.forestBoughs);
  }

  buildCourse(seed = 1337) {
    while (this.obstacleGroup.children.length > 0) {
      this.obstacleGroup.remove(this.obstacleGroup.children[0]);
    }
    this.obstacles.length = 0;

    // Reusable high-detail spruce bough geometry for close slalom trees
    if (!this._slalomBoughGeo) {
      this._slalomBoughGeo = createRealisticSpruceBoughGeometry();
    }

    const rand = seededRandom(seed);

    // Opening high-impact action sequence (-58m to -260m)
    this._spawnWoodFence(-58, getTrailCenterX(-58));
    this._spawnBarrel(-96, getTrailCenterX(-96) + 1.8);
    this._spawnIceGate(-134, getTrailCenterX(-134));
    this._spawnRamp(-178, getTrailCenterX(-178));
    this._spawnWoodCrateStack(-222, getTrailCenterX(-222) - 0.8);
    this._spawnSpikeGate(-260, getTrailCenterX(-260) + 1.5);

    let z = -295;
    let nextCheckpoint = -650;
    let nextRamp = -390;

    while (z > FINISH_Z + 80) {
      const trailX = getTrailCenterX(z);
      const zone = getZoneInfo(z).id;

      // Add orange alpine B-net safety fencing along dramatic outer turns!
      const curve = getTrailCenterX(z - 12) - 2 * trailX + getTrailCenterX(z + 12);
      if (Math.abs(curve) > 0.38 && rand() < 0.55) {
        const outerSide = curve > 0 ? -1 : 1;
        this._spawnSafetyNet(z, trailX + outerSide * 5.8, outerSide);
      }

      if (z <= nextCheckpoint) {
        this._spawnCheckpoint(z, trailX, false);
        nextCheckpoint -= 650;
        z -= 26;
        continue;
      }

      if (z <= nextRamp) {
        const rx = trailX + (rand() - 0.5) * 3.0;
        this._spawnRamp(z, rx);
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
      const offset = (rand() - 0.5) * 7.4;
      const ox = trailX + offset;

      if (roll < 0.21) {
        this._spawnWoodFence(z, trailX + (rand() - 0.5) * 4.4);
      } else if (roll < 0.35) {
        if (zone === 'glacier' || rand() < 0.3) {
          this._spawnIceGate(z, trailX + (rand() - 0.5) * 4.0);
        } else {
          this._spawnWoodCrateStack(z, ox);
        }
      } else if (roll < 0.49) {
        this._spawnBarrel(z, ox);
        if (rand() < 0.45) {
          this._spawnWoodCrateStack(z - 2.4, ox + (offset > 0 ? -2.2 : 2.2));
        }
      } else if (roll < 0.62) {
        this._spawnSpikeGate(z, trailX + (rand() - 0.5) * 5.4);
      } else if (roll < 0.82) {
        this._spawnBoulder(z, ox, 1.2 + rand() * 0.85);
      } else {
        this._spawnSlalomTree(z, trailX + (rand() < 0.5 ? -1 : 1) * (2.3 + rand() * 2.7));
      }

      z -= 21 + rand() * 15;
    }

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

  _spawnSafetyNet(z, x, side) {
    const group = new THREE.Group();
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.55, 6);
    for (let pz = -3.0; pz <= 3.0; pz += 2.0) {
      const pole = new THREE.Mesh(poleGeo, this.matDarkMetal);
      pole.position.set(0, 0.72, pz);
      group.add(pole);
    }
    const net = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.15, 6, 2), this.matSafetyNet);
    net.rotation.y = Math.PI * 0.5;
    net.position.set(0, 0.82, 0);
    group.add(net);

    const y = getTerrainHeight(x, z);
    group.position.set(x, y, z);
    const slopeX = getTrailSlopeX(z);
    group.rotation.y = Math.atan2(-slopeX, 1) + side * 0.05;
    this.obstacleGroup.add(group);
    this.obstacles.push({
      type: 'wood_fence',
      x,
      y,
      z,
      halfWidth: 0.7,
      halfDepth: 3.0,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnWoodFence(z, x) {
    const group = new THREE.Group();
    const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.72, 7);
    const braceGeo = new THREE.BoxGeometry(0.11, 1.35, 0.11);
    const plankGeo = new THREE.BoxGeometry(4.3, 0.28, 0.075);

    for (const px of [-1.85, 0, 1.85]) {
      const post = new THREE.Mesh(postGeo, this.matBark);
      post.position.set(px, 0.78, 0);
      post.castShadow = true;
      group.add(post);

      const brace = new THREE.Mesh(braceGeo, this.matWood);
      brace.position.set(px, 0.52, -0.36);
      brace.rotation.x = 0.58;
      group.add(brace);
    }
    for (let i = 0; i < 3; i++) {
      const py = 0.54 + i * 0.44;
      const plank = new THREE.Mesh(plankGeo, i === 1 ? this.matHazardWood : this.matWood);
      plank.position.set(0, py, 0.09);
      plank.rotation.z = (i - 1) * 0.014;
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
    // Weathered timber supply crates + stacked logs
    const crateGeo = new THREE.BoxGeometry(1.08, 1.02, 1.08);
    const frameBarGeo = new THREE.BoxGeometry(1.12, 0.1, 1.12);
    const layouts = [
      [-0.58, 0.48, 0, 0.08],
      [0.6, 0.48, 0.1, -0.14],
      [-0.04, 1.48, -0.04, 0.19],
    ];
    for (let i = 0; i < layouts.length; i++) {
      const [lx, ly, lz, rot] = layouts[i];
      const crate = new THREE.Group();
      const box = new THREE.Mesh(crateGeo, i === 2 ? this.matHazardWood : this.matWood);
      box.castShadow = true;
      crate.add(box);

      const trimTop = new THREE.Mesh(frameBarGeo, this.matWood);
      trimTop.position.y = 0.46;
      crate.add(trimTop);

      crate.position.set(lx, ly, lz);
      crate.rotation.y = rot;
      group.add(crate);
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
    // Fractured Glacier Serac / Jagged Ice Slab Wall (NO geometric cones!)
    const group = new THREE.Group();
    const slabConfigs = [
      { ox: -1.3, w: 0.95, h: 1.85, tiltZ: 0.22, tiltY: 0.18 },
      { ox: -0.52, w: 1.05, h: 2.55, tiltZ: -0.09, tiltY: -0.12 },
      { ox: 0.35, w: 1.1, h: 2.35, tiltZ: 0.12, tiltY: 0.15 },
      { ox: 1.22, w: 0.9, h: 1.7, tiltZ: -0.24, tiltY: -0.2 },
    ];

    for (const cfg of slabConfigs) {
      const shape = new THREE.Shape();
      shape.moveTo(-cfg.w * 0.5, 0);
      shape.lineTo(cfg.w * 0.5, 0);
      shape.lineTo(cfg.w * 0.36, cfg.h * 0.68);
      shape.lineTo(cfg.w * 0.06, cfg.h);
      shape.lineTo(-cfg.w * 0.28, cfg.h * 0.82);
      shape.lineTo(-cfg.w * 0.46, cfg.h * 0.44);
      shape.closePath();

      const slabGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.34,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 1,
      });
      slabGeo.translate(0, -0.15, -0.17);

      const slab = new THREE.Mesh(slabGeo, this.matIce);
      slab.position.set(cfg.ox, 0, (Math.random() - 0.5) * 0.24);
      slab.rotation.set(0.08, cfg.tiltY, cfg.tiltZ);
      group.add(slab);
    }

    // Snowdrift mound anchoring the glacier fracture
    const drift = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 7), this.matSnowCap);
    drift.scale.set(1.15, 0.26, 0.48);
    drift.position.y = 0.08;
    group.add(drift);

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
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.34, 16), this.matBarrel);
    body.position.y = 0.66;
    body.castShadow = true;
    group.add(body);

    const ringGeo = new THREE.TorusGeometry(0.49, 0.032, 6, 16);
    ringGeo.rotateX(Math.PI * 0.5);
    for (const ry of [0.34, 0.98]) {
      const ring = new THREE.Mesh(ringGeo, this.matDarkMetal);
      ring.position.y = ry;
      group.add(ring);
    }

    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.matFlareGlow);
    ember.position.set(0.12, 1.38, 0);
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
    const crossBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 3.2, 8), this.matBark);
    crossBeam.rotation.z = Math.PI * 0.5;
    crossBeam.position.y = 0.68;
    crossBeam.castShadow = true;
    group.add(crossBeam);

    const spikeBodyGeo = new THREE.CylinderGeometry(0.035, 0.12, 1.5, 7);
    const spikeTipGeo = new THREE.ConeGeometry(0.065, 0.42, 7);

    for (let sx = -1.25; sx <= 1.26; sx += 0.42) {
      const spikeHolder = new THREE.Group();
      spikeHolder.position.set(sx, 0.64, 0.15);
      spikeHolder.rotation.x = 0.62;

      const shaft = new THREE.Mesh(spikeBodyGeo, this.matWood);
      shaft.castShadow = true;
      spikeHolder.add(shaft);

      const tip = new THREE.Mesh(spikeTipGeo, this.matBloodTip);
      tip.position.y = 0.92;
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
    // Clustered realistic alpine granite crag + snow cushion at base
    const subRocks = [
      { ox: 0, oz: 0, s: 1.0 },
      { ox: radius * 0.55, oz: radius * 0.25, s: 0.58 },
      { ox: -radius * 0.48, oz: -radius * 0.2, s: 0.52 },
    ];

    for (let k = 0; k < subRocks.length; k++) {
      const sr = subRocks[k];
      const r = radius * sr.s;
      const rockGeo = new THREE.IcosahedronGeometry(r, 2);
      const pos = rockGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const ridge = ridgedFbm2D(vx * 0.9 + z * 0.1, vz * 0.9 + x * 0.1, 3);
        const scale = 0.72 + ridge * 0.48;
        // Flatten bottom slightly so rock sits embedded in mountain slope
        const yFlatten = vy < 0 ? 0.55 : 0.88;
        pos.setXYZ(i, vx * scale, vy * scale * yFlatten, vz * scale);
      }
      rockGeo.computeVertexNormals();

      const rock = new THREE.Mesh(rockGeo, this.matRock);
      rock.position.set(sr.ox, r * 0.36, sr.oz);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
    }

    const y = this._placeOnSlope(group, x, z, false);
    this.obstacles.push({
      type: 'rock',
      x,
      y,
      z,
      radius: radius * 0.9,
      active: true,
      nearMissed: false,
      mesh: group,
    });
  }

  _spawnSlalomTree(z, x) {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.28, 6.8, 7), this.matBark);
    trunk.position.y = 3.3;
    trunk.castShadow = true;
    group.add(trunk);

    const boughs = new THREE.Mesh(this._slalomBoughGeo, this.matPineBough);
    boughs.castShadow = true;
    boughs.receiveShadow = true;
    group.add(boughs);

    const s = 0.95 + (Math.abs(Math.sin(z)) * 0.35);
    group.scale.set(s, s, s);

    const y = this._placeOnSlope(group, x, z, false);
    this.obstacles.push({
      type: 'tree',
      x,
      y,
      z,
      radius: 0.68,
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

    // Timber plank deck + realistic structural A-frame support logs underneath
    const deckLen = Math.hypot(length, height);
    const pitchAngle = Math.atan2(height, length);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, deckLen), this.matWood);
    deck.position.set(0, height * 0.5 - 0.04, 0);
    deck.rotation.x = pitchAngle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // Timber support pillars & cross-beams under the launch lip
    const pillarGeo = new THREE.CylinderGeometry(0.13, 0.15, height + 0.3, 7);
    for (const px of [-width * 0.44, 0, width * 0.44]) {
      const pillar = new THREE.Mesh(pillarGeo, this.matBark);
      pillar.position.set(px, height * 0.46, -length * 0.44);
      pillar.castShadow = true;
      group.add(pillar);
    }

    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.3, 0.22, 0.22),
      this.matHazardWood
    );
    crossBeam.position.set(0, height * 0.85, -length * 0.45);
    group.add(crossBeam);

    for (const side of [-1, 1]) {
      const flareStick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.65, 6),
        this.matBarrel
      );
      flareStick.position.set(side * (width * 0.5 + 0.25), height + 0.12, -length * 0.48);
      group.add(flareStick);

      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.matFlareGlow);
      glow.position.set(side * (width * 0.5 + 0.25), height + 0.46, -length * 0.48);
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
    const poleGeo = new THREE.CylinderGeometry(0.18, 0.24, 7.6, 8);

    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, this.matBark);
      pole.position.set(side * span * 0.5, 3.6, 0);
      pole.castShadow = true;
      group.add(pole);

      const flare = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), this.matFlareGlow);
      flare.position.set(side * (span * 0.5 + 0.6), 0.45, 0.4);
      group.add(flare);
    }

    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(span, 1.5),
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
    const currentChunkIdx = Math.floor(-playerZ / CHUNK_LEN);
    const desiredStart = currentChunkIdx - 1;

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

    for (let i = 0; i < this.obstacles.length; i++) {
      const ob = this.obstacles[i];
      const dz = ob.z - playerZ;
      const inWindow = ob.active && dz < 75 && dz > -420;
      ob.mesh.visible = inWindow;
      if (!inWindow) continue;

      if (ob.type === 'barrel') {
        ob.smokeTimer -= dt;
        if (ob.smokeTimer <= 0) {
          ob.smokeTimer = 0.075 + Math.random() * 0.05;
          this.particles.emitSmoke(ob.x, ob.y + 1.44, ob.z, 'black', 0.7);
        }
      } else if (ob.type === 'ramp') {
        ob.smokeTimer -= dt;
        if (ob.smokeTimer <= 0) {
          ob.smokeTimer = 0.06;
          const lipZ = ob.z - ob.length * 0.48;
          const lipY = getTerrainHeight(ob.x, lipZ) + ob.height + 0.3;
          this.particles.emitSmoke(ob.x - ob.width * 0.52, lipY, lipZ, 'flare', 0.75);
          this.particles.emitSmoke(ob.x + ob.width * 0.52, lipY, lipZ, 'flare', 0.75);
        }
      } else if (ob.type === 'checkpoint' || ob.type === 'finish') {
        ob.smokeTimer -= dt;
        if (ob.smokeTimer <= 0) {
          ob.smokeTimer = 0.065;
          this.particles.emitSmoke(ob.x - 6.2, ob.y + 0.6, ob.z, 'flare', 0.9);
          this.particles.emitSmoke(ob.x + 6.2, ob.y + 0.6, ob.z, 'flare', 0.9);
        }
      }
    }
  }
}
