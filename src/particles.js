import * as THREE from 'three';

const CLOUD_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRotation;
  attribute vec3 aColor;

  varying float vAlpha;
  varying float vRotation;
  varying vec3 vColor;

  void main() {
    vAlpha = aAlpha;
    vRotation = aRotation;
    vColor = aColor;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.5, -mvPosition.z);
    gl_PointSize = clamp(aSize * (540.0 / dist), 1.0, 240.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;

  varying float vAlpha;
  varying float vRotation;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.002) discard;
    vec2 centered = gl_PointCoord - vec2(0.5);
    float c = cos(vRotation);
    float s = sin(vRotation);
    vec2 rotated = vec2(
      centered.x * c - centered.y * s,
      centered.x * s + centered.y * c
    ) + vec2(0.5);

    vec4 tex = texture2D(uMap, rotated);
    float alpha = tex.a * vAlpha;
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(vColor * tex.rgb, alpha);
  }
`;

function createPointPool(maxCount, texture, additive = false) {
  const positions = new Float32Array(maxCount * 3);
  const sizes = new Float32Array(maxCount);
  const alphas = new Float32Array(maxCount);
  const rotations = new Float32Array(maxCount);
  const colors = new Float32Array(maxCount * 3);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geometry.setAttribute('aRotation', new THREE.BufferAttribute(rotations, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
    },
    vertexShader: CLOUD_VERTEX_SHADER,
    fragmentShader: CLOUD_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = additive ? 14 : 12;
  geometry.setDrawRange(0, 0);

  return {
    maxCount,
    cursor: 0,
    highWater: 0,
    points,
    geometry,
    positions,
    sizes,
    alphas,
    rotations,
    colors,
    vx: new Float32Array(maxCount),
    vy: new Float32Array(maxCount),
    vz: new Float32Array(maxCount),
    gravity: new Float32Array(maxCount),
    drag: new Float32Array(maxCount),
    grow: new Float32Array(maxCount),
    spin: new Float32Array(maxCount),
    age: new Float32Array(maxCount),
    life: new Float32Array(maxCount),
    baseAlpha: new Float32Array(maxCount),
    kind: new Uint8Array(maxCount), // 0=generic, 1=bloodDrop, 2=snowChunk
  };
}

function createSplinterPool(maxCount, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, maxCount);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.count = 0;

  const dummyZero = new THREE.Matrix4().makeScale(0, 0, 0);
  const defaultColor = new THREE.Color(0xffffff);
  for (let i = 0; i < maxCount; i++) {
    mesh.setMatrixAt(i, dummyZero);
    mesh.setColorAt(i, defaultColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    maxCount,
    cursor: 0,
    highWater: 0,
    mesh,
    activeCount: 0,
    px: new Float32Array(maxCount),
    py: new Float32Array(maxCount),
    pz: new Float32Array(maxCount),
    vx: new Float32Array(maxCount),
    vy: new Float32Array(maxCount),
    vz: new Float32Array(maxCount),
    rx: new Float32Array(maxCount),
    ry: new Float32Array(maxCount),
    rz: new Float32Array(maxCount),
    avx: new Float32Array(maxCount),
    avy: new Float32Array(maxCount),
    avz: new Float32Array(maxCount),
    sx: new Float32Array(maxCount),
    sy: new Float32Array(maxCount),
    sz: new Float32Array(maxCount),
    age: new Float32Array(maxCount),
    life: new Float32Array(maxCount),
  };
}

export class ParticleDirector {
  constructor(scene, textures, terrainQuery) {
    this.scene = scene;
    this.textures = textures;
    this.terrainQuery = terrainQuery; // { getHeight(x,z), getNormal(x,z,out) }
    this.qualityMultiplier = 1.0;

    this._tmpObj = new THREE.Object3D();
    this._tmpColor = new THREE.Color();
    this._tmpNormal = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._upVec = new THREE.Vector3(0, 1, 0);

    // 1. Volumetric Smoke / Dust / Powder / Blood-Mist Pool
    this.clouds = createPointPool(2200, textures.puffMap, false);
    scene.add(this.clouds.points);

    // 2. Crisp Snow Chunks / Heavy Blood Droplets Pool
    this.droplets = createPointPool(1800, textures.snowSpriteMap, false);
    scene.add(this.droplets.points);

    // 3. Additive Glowing Sparks & Fire Embers Pool
    this.sparks = createPointPool(700, textures.snowSpriteMap, true);
    scene.add(this.sparks.points);

    // 4. Real 3D Physical Wood Splinters (jagged tapered timber geometry)
    const woodGeo = new THREE.BoxGeometry(0.09, 0.055, 0.72);
    const posAttr = woodGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const z = posAttr.getZ(i);
      if (z > 0.2) {
        posAttr.setX(i, posAttr.getX(i) * 0.25 + 0.015);
        posAttr.setY(i, posAttr.getY(i) * 0.3);
      } else if (z < -0.2) {
        posAttr.setX(i, posAttr.getX(i) * 0.45 - 0.01);
      }
    }
    woodGeo.computeVertexNormals();
    const woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      roughness: 0.8,
      metalness: 0.04,
    });
    this.woodSplinters = createSplinterPool(650, woodGeo, woodMat);
    scene.add(this.woodSplinters.mesh);

    // 5. Real 3D Glossy Ice Crystal Splinters
    const iceGeo = new THREE.ConeGeometry(0.11, 0.65, 5);
    iceGeo.rotateX(Math.PI * 0.5);
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xd8f4ff,
      roughness: 0.08,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.8,
    });
    this.iceSplinters = createSplinterPool(420, iceGeo, iceMat);
    scene.add(this.iceSplinters.mesh);

    // 6. Real 3D Rock / Metal / Gore-Stained Shrapnel Splinters
    const debrisGeo = new THREE.DodecahedronGeometry(0.12, 0);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.35,
    });
    this.debrisSplinters = createSplinterPool(450, debrisGeo, debrisMat);
    scene.add(this.debrisSplinters.mesh);

    // 7. Persistent 3D Ground Blood Splatter Decals
    const decalGeo = new THREE.PlaneGeometry(1.35, 1.35);
    decalGeo.rotateX(-Math.PI * 0.5);
    const decalMat = new THREE.MeshStandardMaterial({
      map: textures.bloodSplatMap,
      transparent: true,
      depthWrite: false,
      roughness: 0.2,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.maxDecals = 420;
    this.decalCursor = 0;
    this.decalCount = 0;
    this.bloodDecals = new THREE.InstancedMesh(decalGeo, decalMat, this.maxDecals);
    this.bloodDecals.frustumCulled = false;
    this.bloodDecals.receiveShadow = true;
    this.bloodDecals.renderOrder = 6;
    this.bloodDecals.count = 0;
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxDecals; i++) {
      this.bloodDecals.setMatrixAt(i, zeroMat);
    }
    this.bloodDecals.instanceMatrix.needsUpdate = true;
    scene.add(this.bloodDecals);

    // 8. Ambient 3D Alpine Blizzard Snowfall Volume around Camera
    this._initAmbientBlizzard(1400);
  }

  _initAmbientBlizzard(count) {
    this.blizzardCount = count;
    this.blizzardPos = new Float32Array(count * 3);
    this.blizzardPhase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.blizzardPos[i * 3] = (Math.random() - 0.5) * 90;
      this.blizzardPos[i * 3 + 1] = Math.random() * 38 - 6;
      this.blizzardPos[i * 3 + 2] = (Math.random() - 0.5) * 110;
      this.blizzardPhase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.blizzardPos, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.snowSpriteMap,
      color: 0xf4f9ff,
      size: 0.34,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.blizzardPoints = new THREE.Points(geo, mat);
    this.blizzardPoints.frustumCulled = false;
    this.scene.add(this.blizzardPoints);
  }

  setQuality(level) {
    this.qualityMultiplier = level === 'medium' ? 0.55 : level === 'high' ? 0.85 : 1.0;
  }

  resetDecals() {
    this.bloodDecals.count = 0;
    this.decalCursor = 0;
    this.decalCount = 0;
  }

  _spawnPoint(pool, opts) {
    const i = pool.cursor;
    pool.cursor = (i + 1) % pool.maxCount;
    if (i + 1 > pool.highWater) {
      pool.highWater = i + 1;
      pool.geometry.setDrawRange(0, pool.highWater);
    }

    const i3 = i * 3;
    pool.positions[i3] = opts.x;
    pool.positions[i3 + 1] = opts.y;
    pool.positions[i3 + 2] = opts.z;

    pool.vx[i] = opts.vx || 0;
    pool.vy[i] = opts.vy || 0;
    pool.vz[i] = opts.vz || 0;

    pool.sizes[i] = opts.size || 1.0;
    pool.baseAlpha[i] = opts.alpha ?? 0.8;
    pool.alphas[i] = pool.baseAlpha[i];
    pool.rotations[i] = opts.rotation ?? Math.random() * Math.PI * 2;

    pool.colors[i3] = opts.r;
    pool.colors[i3 + 1] = opts.g;
    pool.colors[i3 + 2] = opts.b;

    pool.gravity[i] = opts.gravity ?? 0;
    pool.drag[i] = opts.drag ?? 1.5;
    pool.grow[i] = opts.grow ?? 0;
    pool.spin[i] = opts.spin ?? (Math.random() - 0.5) * 2.2;
    pool.age[i] = 0.0001;
    pool.life[i] = opts.life || 1.0;
    pool.kind[i] = opts.kind || 0;
  }

  _spawnSplinter(pool, opts) {
    const i = pool.cursor;
    pool.cursor = (i + 1) % pool.maxCount;
    if (i + 1 > pool.highWater) {
      pool.highWater = i + 1;
      pool.mesh.count = pool.highWater;
    }

    pool.px[i] = opts.x;
    pool.py[i] = opts.y;
    pool.pz[i] = opts.z;
    pool.vx[i] = opts.vx;
    pool.vy[i] = opts.vy;
    pool.vz[i] = opts.vz;

    pool.rx[i] = Math.random() * Math.PI * 2;
    pool.ry[i] = Math.random() * Math.PI * 2;
    pool.rz[i] = Math.random() * Math.PI * 2;
    pool.avx[i] = (Math.random() - 0.5) * 24;
    pool.avy[i] = (Math.random() - 0.5) * 24;
    pool.avz[i] = (Math.random() - 0.5) * 24;

    pool.sx[i] = opts.sx ?? 1;
    pool.sy[i] = opts.sy ?? 1;
    pool.sz[i] = opts.sz ?? 1;

    pool.age[i] = 0.0001;
    pool.life[i] = opts.life ?? 3.2;

    if (opts.colorHex !== undefined) {
      this._tmpColor.setHex(opts.colorHex);
      pool.mesh.setColorAt(i, this._tmpColor);
      if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  addBloodDecal(x, z, scale = 1.0) {
    const y = this.terrainQuery.getHeight(x, z);
    this.terrainQuery.getNormal(x, z, this._tmpNormal);

    this._tmpQuat.setFromUnitVectors(this._upVec, this._tmpNormal);
    const spinQuat = new THREE.Quaternion().setFromAxisAngle(this._upVec, Math.random() * Math.PI * 2);
    this._tmpQuat.multiply(spinQuat);

    this._tmpObj.position.set(x, y + 0.035, z);
    this._tmpObj.quaternion.copy(this._tmpQuat);
    const s = scale * (0.65 + Math.random() * 0.85);
    this._tmpObj.scale.set(s, 1, s * (0.8 + Math.random() * 0.65));
    this._tmpObj.updateMatrix();

    const idx = this.decalCursor;
    this.decalCursor = (idx + 1) % this.maxDecals;
    if (this.decalCount < this.maxDecals) {
      this.decalCount++;
      this.bloodDecals.count = this.decalCount;
    }
    this.bloodDecals.setMatrixAt(idx, this._tmpObj.matrix);
    this.bloodDecals.instanceMatrix.needsUpdate = true;
  }

  // --- SCHNEE (Snow Rooster-Tail & Powder Spray) ---
  emitSnowSpray(x, y, z, vx, vz, intensity = 1) {
    const count = Math.max(1, Math.round(3 * intensity * this.qualityMultiplier));
    for (let i = 0; i < count; i++) {
      this._spawnPoint(this.droplets, {
        x: x + (Math.random() - 0.5) * 0.35,
        y: y + 0.06 + Math.random() * 0.18,
        z: z + (Math.random() - 0.5) * 0.35,
        vx: vx * 0.25 + (Math.random() - 0.5) * 4.5,
        vy: 1.8 + Math.random() * 4.2 * intensity,
        vz: vz * 0.28 + 2.2 + Math.random() * 3.8,
        size: 0.22 + Math.random() * 0.26,
        alpha: 0.92,
        r: 0.95,
        g: 0.98,
        b: 1.0,
        gravity: 13.5,
        drag: 1.4,
        grow: 0.18,
        life: 0.55 + Math.random() * 0.4,
        kind: 2,
      });
    }

    if (Math.random() < 0.75 * intensity) {
      this._spawnPoint(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + 0.22,
        z: z + 0.25,
        vx: vx * 0.18 + (Math.random() - 0.5) * 2.4,
        vy: 0.9 + Math.random() * 1.8,
        vz: vz * 0.2 + 1.5 + Math.random() * 2.0,
        size: 1.05 + Math.random() * 0.9 * intensity,
        alpha: 0.42 * Math.min(1.2, intensity),
        r: 0.93,
        g: 0.96,
        b: 1.0,
        gravity: 1.2,
        drag: 2.2,
        grow: 2.4,
        life: 0.65 + Math.random() * 0.45,
      });
    }
  }

  // --- STAUB (Earthy Trail Dust & Landing Plumes) ---
  emitDust(x, y, z, vx, vz, intensity = 1) {
    const count = Math.max(1, Math.round(2.4 * intensity * this.qualityMultiplier));
    for (let i = 0; i < count; i++) {
      const shade = 0.85 + Math.random() * 0.28;
      this._spawnPoint(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.55,
        y: y + 0.16 + Math.random() * 0.2,
        z: z + (Math.random() - 0.5) * 0.55,
        vx: vx * 0.22 + (Math.random() - 0.5) * 3.4 * intensity,
        vy: 0.7 + Math.random() * 2.1 * intensity,
        vz: vz * 0.22 + 1.4 + Math.random() * 2.8,
        size: 1.1 + Math.random() * 1.15 * intensity,
        alpha: 0.46 * Math.min(1.25, intensity),
        r: 0.63 * shade,
        g: 0.54 * shade,
        b: 0.43 * shade,
        gravity: -0.35,
        drag: 2.1,
        grow: 2.9,
        life: 0.85 + Math.random() * 0.65,
      });
    }
  }

  // --- RAUCH (Tire Friction Smoke, Signal Flares & Black Fire Smoke) ---
  emitSmoke(x, y, z, style = 'tire', intensity = 1) {
    let r = 0.84;
    let g = 0.87;
    let b = 0.92;
    let vy = 1.6 + Math.random() * 1.8;
    let size = 0.95 + Math.random() * 0.85;
    let life = 0.95 + Math.random() * 0.75;
    let grow = 2.6;
    let alpha = 0.44 * Math.min(1.3, intensity);

    if (style === 'flare') {
      r = 0.98;
      g = 0.26 + Math.random() * 0.12;
      b = 0.12;
      vy = 3.2 + Math.random() * 2.4;
      size = 1.25 + Math.random() * 1.1;
      life = 1.5 + Math.random() * 0.9;
      grow = 2.3;
      alpha = 0.52;
    } else if (style === 'black') {
      const dark = 0.11 + Math.random() * 0.08;
      r = dark;
      g = dark * 0.96;
      b = dark * 0.94;
      vy = 3.5 + Math.random() * 3.2;
      size = 1.5 + Math.random() * 1.4 * intensity;
      life = 1.7 + Math.random() * 1.2;
      grow = 3.2;
      alpha = 0.62;
    } else if (style === 'fire') {
      r = 1.0;
      g = 0.42 + Math.random() * 0.28;
      b = 0.08;
      vy = 4.2 + Math.random() * 3.5;
      size = 1.1 + Math.random() * 1.0;
      life = 0.48 + Math.random() * 0.35;
      grow = 2.2;
      alpha = 0.78;
    }

    const count = Math.max(1, Math.round(1.6 * intensity * this.qualityMultiplier));
    for (let i = 0; i < count; i++) {
      this._spawnPoint(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.45,
        y: y + Math.random() * 0.25,
        z: z + (Math.random() - 0.5) * 0.45,
        vx: (Math.random() - 0.5) * 2.2 + 0.65,
        vy,
        vz: (Math.random() - 0.5) * 2.2,
        size,
        alpha,
        r,
        g,
        b,
        gravity: -1.1,
        drag: 1.35,
        grow,
        life,
      });
    }
  }

  // --- BLUT (Visceral 3D Arterial Mist, Gravity Droplets & Snow Decals) ---
  emitBloodBurst(x, y, z, baseVx = 0, baseVz = 0, intensity = 1) {
    const mistCount = Math.max(3, Math.round(14 * intensity * this.qualityMultiplier));
    for (let i = 0; i < mistCount; i++) {
      const bright = 0.55 + Math.random() * 0.38;
      this._spawnPoint(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.45,
        y: y + (Math.random() - 0.5) * 0.45,
        z: z + (Math.random() - 0.5) * 0.45,
        vx: baseVx * 0.35 + (Math.random() - 0.5) * 7.5 * intensity,
        vy: 1.2 + Math.random() * 5.2 * intensity,
        vz: baseVz * 0.35 + (Math.random() - 0.5) * 7.5 * intensity,
        size: 0.75 + Math.random() * 1.15 * intensity,
        alpha: 0.68,
        r: bright,
        g: 0.02,
        b: 0.03,
        gravity: 7.5,
        drag: 2.2,
        grow: 1.9,
        life: 0.52 + Math.random() * 0.45,
      });
    }

    const dropCount = Math.max(8, Math.round(34 * intensity * this.qualityMultiplier));
    for (let i = 0; i < dropCount; i++) {
      const red = 0.45 + Math.random() * 0.45;
      this._spawnPoint(this.droplets, {
        x: x + (Math.random() - 0.5) * 0.35,
        y: y + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 0.35,
        vx: baseVx * 0.45 + (Math.random() - 0.5) * 11.5 * intensity,
        vy: 2.2 + Math.random() * 8.5 * intensity,
        vz: baseVz * 0.45 + (Math.random() - 0.5) * 11.5 * intensity,
        size: 0.16 + Math.random() * 0.28,
        alpha: 0.96,
        r: red,
        g: 0.015,
        b: 0.025,
        gravity: 19.5,
        drag: 0.65,
        grow: 0.05,
        life: 1.35 + Math.random() * 0.6,
        kind: 1, // Spawns snow blood decal upon terrain impact!
      });
    }

    // Immediate primary snow splatter right below the impact
    const immediateDecals = Math.max(1, Math.round(3 * intensity));
    for (let d = 0; d < immediateDecals; d++) {
      this.addBloodDecal(
        x + (Math.random() - 0.5) * 1.6 * intensity,
        z + (Math.random() - 0.5) * 1.6 * intensity,
        0.8 + intensity * 0.55
      );
    }
  }

  // --- SPLITTER (Real 3D Tumbling Wood, Ice, Rock/Metal Shards & Sparks) ---
  emitWoodSplinters(x, y, z, impactVx, impactVz, count = 42, painted = true) {
    const woodPalette = painted
      ? [0xd8a86c, 0xb88346, 0x7c4e24, 0xc4281c, 0xe8e2d5]
      : [0xd8a86c, 0xb88346, 0x8b5a2b, 0x643d1a];
    const total = Math.max(10, Math.round(count * this.qualityMultiplier));

    for (let i = 0; i < total; i++) {
      const colorHex = woodPalette[i % woodPalette.length];
      this._spawnSplinter(this.woodSplinters, {
        x: x + (Math.random() - 0.5) * 2.1,
        y: y + 0.25 + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 0.8,
        vx: impactVx * (0.35 + Math.random() * 0.45) + (Math.random() - 0.5) * 13,
        vy: 3.2 + Math.random() * 9.5,
        vz: impactVz * (0.4 + Math.random() * 0.5) + (Math.random() - 0.5) * 11,
        sx: 0.7 + Math.random() * 1.35,
        sy: 0.6 + Math.random() * 1.25,
        sz: 0.55 + Math.random() * 1.75,
        life: 2.6 + Math.random() * 1.6,
        colorHex,
      });
    }

    // Add accompanying timber dust & snow burst
    this.emitDust(x, y + 0.5, z, impactVx * 0.25, impactVz * 0.25, 3.2);
    this.emitSnowSpray(x, y + 0.2, z, impactVx * 0.2, impactVz * 0.2, 2.4);
  }

  emitIceSplinters(x, y, z, impactVx, impactVz, count = 40) {
    const icePalette = [0xe8fbff, 0xb7ebff, 0x86d7ff, 0xffffff];
    const total = Math.max(10, Math.round(count * this.qualityMultiplier));

    for (let i = 0; i < total; i++) {
      this._spawnSplinter(this.iceSplinters, {
        x: x + (Math.random() - 0.5) * 2.2,
        y: y + 0.3 + Math.random() * 1.8,
        z: z + (Math.random() - 0.5) * 0.9,
        vx: impactVx * 0.4 + (Math.random() - 0.5) * 14,
        vy: 3.5 + Math.random() * 10.5,
        vz: impactVz * 0.48 + (Math.random() - 0.5) * 11,
        sx: 0.65 + Math.random() * 1.4,
        sy: 0.65 + Math.random() * 1.4,
        sz: 0.7 + Math.random() * 1.7,
        life: 2.5 + Math.random() * 1.4,
        colorHex: icePalette[i % icePalette.length],
      });
    }
    this.emitSnowSpray(x, y + 0.6, z, impactVx * 0.3, impactVz * 0.3, 4.0);
  }

  emitDebrisAndSparks(x, y, z, impactVx, impactVz, intensity = 1, bloody = false) {
    const debrisPalette = bloody
      ? [0x333840, 0x9c0e14, 0xd8dce2, 0x6e1014, 0x1f2328]
      : [0x4a4f55, 0x737982, 0x2b2e33, 0xb55318];
    const debrisCount = Math.max(5, Math.round(18 * intensity * this.qualityMultiplier));

    for (let i = 0; i < debrisCount; i++) {
      this._spawnSplinter(this.debrisSplinters, {
        x: x + (Math.random() - 0.5) * 0.8,
        y: y + 0.2 + Math.random() * 0.8,
        z: z + (Math.random() - 0.5) * 0.8,
        vx: impactVx * 0.35 + (Math.random() - 0.5) * 13 * intensity,
        vy: 2.5 + Math.random() * 9.5 * intensity,
        vz: impactVz * 0.35 + (Math.random() - 0.5) * 13 * intensity,
        sx: 0.6 + Math.random() * 1.3,
        sy: 0.5 + Math.random() * 1.1,
        sz: 0.6 + Math.random() * 1.4,
        life: 2.2 + Math.random() * 1.2,
        colorHex: debrisPalette[i % debrisPalette.length],
      });
    }

    const sparkCount = Math.max(6, Math.round(26 * intensity * this.qualityMultiplier));
    for (let i = 0; i < sparkCount; i++) {
      this._spawnPoint(this.sparks, {
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + 0.2 + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: impactVx * 0.3 + (Math.random() - 0.5) * 17 * intensity,
        vy: 2.0 + Math.random() * 11 * intensity,
        vz: impactVz * 0.3 + (Math.random() - 0.5) * 17 * intensity,
        size: 0.14 + Math.random() * 0.18,
        alpha: 1.0,
        r: 1.0,
        g: 0.58 + Math.random() * 0.38,
        b: 0.18 + Math.random() * 0.25,
        gravity: 16.0,
        drag: 0.8,
        grow: -0.08,
        life: 0.38 + Math.random() * 0.42,
      });
    }
  }

  emitBarrelExplosion(x, y, z, vx = 0, vz = 0) {
    for (let i = 0; i < 16; i++) {
      this.emitSmoke(
        x + (Math.random() - 0.5) * 1.4,
        y + Math.random() * 1.1,
        z + (Math.random() - 0.5) * 1.4,
        'fire',
        1.5
      );
    }
    for (let i = 0; i < 22; i++) {
      this.emitSmoke(
        x + (Math.random() - 0.5) * 1.8,
        y + 0.4 + Math.random() * 1.6,
        z + (Math.random() - 0.5) * 1.8,
        'black',
        1.6
      );
    }
    this.emitDebrisAndSparks(x, y + 0.6, z, vx, vz, 2.2, false);
    this.emitDust(x, y + 0.2, z, 0, 0, 3.8);
  }

  _updatePointPool(pool, dt) {
    let dirty = false;
    let highestActive = -1;
    for (let i = 0; i < pool.highWater; i++) {
      const age = pool.age[i];
      if (age <= 0) continue;

      const nextAge = age + dt;
      const life = pool.life[i];
      if (nextAge >= life) {
        pool.age[i] = 0;
        pool.alphas[i] = 0;
        dirty = true;
        continue;
      }
      highestActive = i;

      pool.age[i] = nextAge;
      const progress = nextAge / life;
      const damp = Math.max(0, 1 - pool.drag[i] * dt);

      pool.vx[i] = pool.vx[i] * damp + 0.35 * dt; // Subtle alpine crosswind
      pool.vy[i] = pool.vy[i] * damp - pool.gravity[i] * dt;
      pool.vz[i] = pool.vz[i] * damp;

      const i3 = i * 3;
      const nx = pool.positions[i3] + pool.vx[i] * dt;
      let ny = pool.positions[i3 + 1] + pool.vy[i] * dt;
      const nz = pool.positions[i3 + 2] + pool.vz[i] * dt;

      // Ground interaction for heavy droplets (blood stains snow, snow chunks bounce!)
      if (pool.kind[i] !== 0) {
        const groundY = this.terrainQuery.getHeight(nx, nz);
        if (ny <= groundY + 0.05) {
          if (pool.kind[i] === 1) {
            if (Math.random() < 0.28) {
              this.addBloodDecal(nx, nz, 0.45 + Math.random() * 0.55);
            }
            pool.age[i] = 0;
            pool.alphas[i] = 0;
            dirty = true;
            continue;
          } else {
            ny = groundY + 0.05;
            pool.vy[i] = Math.abs(pool.vy[i]) * 0.28;
            pool.vx[i] *= 0.65;
            pool.vz[i] *= 0.65;
          }
        }
      }

      pool.positions[i3] = nx;
      pool.positions[i3 + 1] = ny;
      pool.positions[i3 + 2] = nz;

      pool.sizes[i] = Math.max(0.03, pool.sizes[i] + pool.grow[i] * dt);
      pool.rotations[i] += pool.spin[i] * dt;

      const fadeIn = Math.min(1, progress * 7.0);
      const fadeOut = 1 - progress * progress;
      pool.alphas[i] = pool.baseAlpha[i] * fadeIn * fadeOut;
      dirty = true;
    }

    if (dirty) {
      pool.highWater = highestActive + 1;
      pool.geometry.setDrawRange(0, pool.highWater);
      pool.geometry.attributes.position.needsUpdate = true;
      pool.geometry.attributes.aSize.needsUpdate = true;
      pool.geometry.attributes.aAlpha.needsUpdate = true;
      pool.geometry.attributes.aRotation.needsUpdate = true;
      pool.geometry.attributes.aColor.needsUpdate = true;
    }
  }

  _updateSplinterPool(pool, dt) {
    let dirty = false;
    let highestActive = -1;
    const obj = this._tmpObj;

    for (let i = 0; i < pool.highWater; i++) {
      const age = pool.age[i];
      if (age <= 0) continue;

      const nextAge = age + dt;
      const life = pool.life[i];
      if (nextAge >= life) {
        pool.age[i] = 0;
        obj.scale.set(0, 0, 0);
        obj.updateMatrix();
        pool.mesh.setMatrixAt(i, obj.matrix);
        dirty = true;
        continue;
      }
      highestActive = i;

      pool.age[i] = nextAge;
      pool.vy[i] -= 21.0 * dt;
      pool.vx[i] *= 1 - 0.35 * dt;
      pool.vz[i] *= 1 - 0.35 * dt;

      let nx = pool.px[i] + pool.vx[i] * dt;
      let ny = pool.py[i] + pool.vy[i] * dt;
      let nz = pool.pz[i] + pool.vz[i] * dt;

      const groundY = this.terrainQuery.getHeight(nx, nz);
      if (ny <= groundY + 0.08) {
        ny = groundY + 0.08;
        if (Math.abs(pool.vy[i]) > 1.6) {
          pool.vy[i] = Math.abs(pool.vy[i]) * 0.36;
          pool.vx[i] = pool.vx[i] * 0.72 + (Math.random() - 0.5) * 1.6;
          pool.vz[i] = pool.vz[i] * 0.72 - 0.9; // Slide slightly downhill
          pool.avx[i] *= 0.75;
          pool.avy[i] *= 0.75;
          pool.avz[i] *= 0.75;
        } else {
          pool.vy[i] = 0;
          pool.vx[i] *= 0.82;
          pool.vz[i] *= 0.82;
          pool.avx[i] *= 0.8;
          pool.avy[i] *= 0.8;
          pool.avz[i] *= 0.8;
        }
      }

      pool.px[i] = nx;
      pool.py[i] = ny;
      pool.pz[i] = nz;

      pool.rx[i] += pool.avx[i] * dt;
      pool.ry[i] += pool.avy[i] * dt;
      pool.rz[i] += pool.avz[i] * dt;

      const shrink = nextAge > life - 0.45 ? Math.max(0, (life - nextAge) / 0.45) : 1;
      obj.position.set(nx, ny, nz);
      obj.rotation.set(pool.rx[i], pool.ry[i], pool.rz[i]);
      obj.scale.set(pool.sx[i] * shrink, pool.sy[i] * shrink, pool.sz[i] * shrink);
      obj.updateMatrix();
      pool.mesh.setMatrixAt(i, obj.matrix);
      dirty = true;
    }

    if (dirty) {
      pool.highWater = highestActive + 1;
      pool.mesh.count = pool.highWater;
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt, focusPos, timeSec) {
    this._updatePointPool(this.clouds, dt);
    this._updatePointPool(this.droplets, dt);
    this._updatePointPool(this.sparks, dt);

    this._updateSplinterPool(this.woodSplinters, dt);
    this._updateSplinterPool(this.iceSplinters, dt);
    this._updateSplinterPool(this.debrisSplinters, dt);

    // Wrap 3D blizzard snowfall around camera/player focus position
    const cx = focusPos.x;
    const cy = focusPos.y + 8;
    const cz = focusPos.z - 22;
    const pos = this.blizzardPos;

    for (let i = 0; i < this.blizzardCount; i++) {
      const i3 = i * 3;
      const ph = this.blizzardPhase[i];
      pos[i3] += (2.8 + Math.sin(timeSec * 1.4 + ph) * 1.6) * dt;
      pos[i3 + 1] -= (4.6 + Math.cos(ph) * 1.4) * dt;
      pos[i3 + 2] += (1.8 + Math.cos(timeSec * 1.1 + ph) * 1.2) * dt;

      if (pos[i3] - cx > 45) pos[i3] -= 90;
      else if (pos[i3] - cx < -45) pos[i3] += 90;

      if (pos[i3 + 1] - cy < -20) pos[i3 + 1] += 40;
      else if (pos[i3 + 1] - cy > 20) pos[i3 + 1] -= 40;

      if (pos[i3 + 2] - cz > 55) pos[i3 + 2] -= 110;
      else if (pos[i3 + 2] - cz < -55) pos[i3 + 2] += 110;
    }
    this.blizzardPoints.geometry.attributes.position.needsUpdate = true;
  }
}
