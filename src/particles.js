import * as THREE from 'three';

const BILLBOARD_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aPos;
  attribute vec3 aProps; // x = size (meters), y = rotation (rad), z = alpha
  attribute vec3 aColor;

  varying vec2 vUv;
  varying float vAlpha;
  varying float vRot;
  varying vec3 vColor;

  void main() {
    vUv = uv;
    vAlpha = aProps.z;
    vRot = aProps.y;
    vColor = aColor;

    if (vAlpha <= 0.002 || aProps.x <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float c = cos(vRot);
    float s = sin(vRot);
    vec2 quad = vec2(
      position.x * c - position.y * s,
      position.x * s + position.y * c
    ) * aProps.x;

    vec4 viewCenter = viewMatrix * vec4(aPos, 1.0);
    viewCenter.xy += quad;
    gl_Position = projectionMatrix * viewCenter;
  }
`;

const VOLUMETRIC_CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSunViewDir;

  varying vec2 vUv;
  varying float vAlpha;
  varying float vRot;
  varying vec3 vColor;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float alpha = tex.a * vAlpha;
    if (alpha <= 0.004) discard;

    vec3 n = tex.rgb * 2.0 - 1.0;
    float c = cos(vRot);
    float s = sin(vRot);
    vec2 rn = vec2(n.x * c - n.y * s, n.x * s + n.y * c);
    vec3 viewNormal = normalize(vec3(rn, n.z));

    float lightAmt = clamp(dot(viewNormal, uSunViewDir) * 0.55 + 0.5, 0.0, 1.0);
    vec3 shade = mix(vec3(0.54, 0.60, 0.70), vec3(1.22, 1.17, 1.10), lightAmt);
    gl_FragColor = vec4(vColor * shade, alpha);
  }
`;

const SPRAY_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;

  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float alpha = tex.a * vAlpha;
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(vColor * tex.rgb, alpha);
  }
`;

function createBillboardPool(maxCount, texture, { volumetric = false, additive = false } = {}) {
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;
  geo.instanceCount = 0;

  const positions = new Float32Array(maxCount * 3);
  const props = new Float32Array(maxCount * 3); // size, rot, alpha
  const colors = new Float32Array(maxCount * 3);

  const posAttr = new THREE.InstancedBufferAttribute(positions, 3);
  const propsAttr = new THREE.InstancedBufferAttribute(props, 3);
  const colorAttr = new THREE.InstancedBufferAttribute(colors, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  propsAttr.setUsage(THREE.DynamicDrawUsage);
  colorAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('aPos', posAttr);
  geo.setAttribute('aProps', propsAttr);
  geo.setAttribute('aColor', colorAttr);

  const uniforms = {
    uMap: { value: texture },
  };
  if (volumetric) {
    uniforms.uSunViewDir = { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() };
  }

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: BILLBOARD_VERTEX_SHADER,
    fragmentShader: volumetric ? VOLUMETRIC_CLOUD_FRAGMENT : SPRAY_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = additive ? 15 : volumetric ? 12 : 13;

  return {
    maxCount,
    cursor: 0,
    highWater: 0,
    mesh,
    geo,
    mat,
    positions,
    props,
    colors,
    posAttr,
    propsAttr,
    colorAttr,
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

function createFracturedWoodGeometry() {
  // Jagged fractured timber shard with splintered sharp ends (not a blocky brick!)
  const shape = new THREE.Shape();
  shape.moveTo(-0.38, -0.028);
  shape.lineTo(0.18, -0.032);
  shape.lineTo(0.42, -0.008);
  shape.lineTo(0.29, 0.008);
  shape.lineTo(0.46, 0.026);
  shape.lineTo(-0.14, 0.032);
  shape.lineTo(-0.45, 0.014);
  shape.lineTo(-0.31, -0.004);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: false,
  });
  geo.center();
  geo.rotateY(Math.PI * 0.5);
  return geo;
}

function createSplinterPool(maxCount, geometry, material, castShadow = false) {
  const mesh = new THREE.InstancedMesh(geometry, material, maxCount);
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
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
    this.terrainQuery = terrainQuery;
    this.qualityMultiplier = 1.0;

    this._tmpObj = new THREE.Object3D();
    this._tmpColor = new THREE.Color();
    this._tmpNormal = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._worldSunDir = new THREE.Vector3(0.58, 0.36, -0.73).normalize();
    this._viewSunDir = new THREE.Vector3();

    // 1. 3D-Lit Volumetric Smoke, Dust, Powder & Blood Mist Billboards (works at ANY size on iPhone!)
    this.clouds = createBillboardPool(1800, textures.cloudNormalAlphaMap, { volumetric: true });
    scene.add(this.clouds.mesh);

    // 2. High-Velocity Fibrous Snow Spray & Arterial Blood Spray Streaks
    this.sprays = createBillboardPool(1500, textures.sprayMap, { volumetric: false });
    scene.add(this.sprays.mesh);

    // 3. Additive Glowing Sparks & Fire Embers
    this.sparks = createBillboardPool(650, textures.snowSpriteMap, { additive: true });
    scene.add(this.sparks.mesh);

    // 4. Real 3D Fractured Wood Splinters
    const woodGeo = createFracturedWoodGeometry();
    const woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      roughness: 0.84,
      metalness: 0.03,
    });
    this.woodSplinters = createSplinterPool(600, woodGeo, woodMat, true);
    scene.add(this.woodSplinters.mesh);

    // 5. Real 3D Faceted Glacier Ice Shards
    const iceGeo = new THREE.OctahedronGeometry(0.16, 0);
    iceGeo.scale(0.42, 0.32, 1.85);
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xdff6ff,
      roughness: 0.06,
      metalness: 0.14,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 2.0,
      flatShading: true,
    });
    this.iceSplinters = createSplinterPool(420, iceGeo, iceMat, false);
    scene.add(this.iceSplinters.mesh);

    // 6. Real 3D Craggy Rock / Shrapnel / Snow Clod Chunks
    const debrisGeo = new THREE.DodecahedronGeometry(0.095, 0);
    debrisGeo.scale(1.2, 0.75, 0.95);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.25,
      flatShading: true,
    });
    this.debrisSplinters = createSplinterPool(450, debrisGeo, debrisMat, false);
    scene.add(this.debrisSplinters.mesh);

    // 7. Persistent 3D Ground Blood Splatter Decals
    const decalGeo = new THREE.PlaneGeometry(1.45, 1.45);
    decalGeo.rotateX(-Math.PI * 0.5);
    const decalMat = new THREE.MeshStandardMaterial({
      map: textures.bloodSplatMap,
      transparent: true,
      depthWrite: false,
      roughness: 0.16,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.maxDecals = 380;
    this.decalCursor = 0;
    this.decalCount = 0;
    this.bloodDecals = new THREE.InstancedMesh(decalGeo, decalMat, this.maxDecals);
    this.bloodDecals.frustumCulled = false;
    this.bloodDecals.receiveShadow = true;
    this.bloodDecals.renderOrder = 6;
    this.bloodDecals.count = 0;
    scene.add(this.bloodDecals);

    // 8. 3D Blizzard Snowflakes (Instanced Billboards so they render crisp on iPhone Retina too!)
    this._initAmbientBlizzard(950);
  }

  _initAmbientBlizzard(count) {
    this.blizzardCount = count;
    this.blizzardPool = createBillboardPool(count, this.textures.snowSpriteMap, {
      volumetric: false,
    });
    this.blizzardPool.geo.instanceCount = count;
    this.blizzardPhase = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      this.blizzardPool.positions[i3] = (Math.random() - 0.5) * 80;
      this.blizzardPool.positions[i3 + 1] = Math.random() * 32 - 5;
      this.blizzardPool.positions[i3 + 2] = (Math.random() - 0.5) * 95;

      this.blizzardPool.props[i3] = 0.09 + Math.random() * 0.13; // flake size in meters
      this.blizzardPool.props[i3 + 1] = Math.random() * Math.PI * 2;
      this.blizzardPool.props[i3 + 2] = 0.55 + Math.random() * 0.35;

      this.blizzardPool.colors[i3] = 0.94;
      this.blizzardPool.colors[i3 + 1] = 0.97;
      this.blizzardPool.colors[i3 + 2] = 1.0;
      this.blizzardPhase[i] = Math.random() * Math.PI * 2;
    }
    this.blizzardPool.posAttr.needsUpdate = true;
    this.blizzardPool.propsAttr.needsUpdate = true;
    this.blizzardPool.colorAttr.needsUpdate = true;
    this.scene.add(this.blizzardPool.mesh);
  }

  setQuality(level) {
    this.qualityMultiplier = level === 'medium' ? 0.55 : level === 'high' ? 0.82 : 1.0;
    this.woodSplinters.mesh.castShadow = level === 'ultra';
  }

  resetDecals() {
    this.bloodDecals.count = 0;
    this.decalCursor = 0;
    this.decalCount = 0;
  }

  _spawnBillboard(pool, opts) {
    const i = pool.cursor;
    pool.cursor = (i + 1) % pool.maxCount;
    if (i + 1 > pool.highWater) {
      pool.highWater = i + 1;
      pool.geo.instanceCount = pool.highWater;
    }

    const i3 = i * 3;
    pool.positions[i3] = opts.x;
    pool.positions[i3 + 1] = opts.y;
    pool.positions[i3 + 2] = opts.z;

    pool.vx[i] = opts.vx || 0;
    pool.vy[i] = opts.vy || 0;
    pool.vz[i] = opts.vz || 0;

    pool.props[i3] = opts.size || 1.0;
    pool.props[i3 + 1] = opts.rotation ?? Math.random() * Math.PI * 2;
    pool.baseAlpha[i] = opts.alpha ?? 0.8;
    pool.props[i3 + 2] = pool.baseAlpha[i];

    pool.colors[i3] = opts.r;
    pool.colors[i3 + 1] = opts.g;
    pool.colors[i3 + 2] = opts.b;

    pool.gravity[i] = opts.gravity ?? 0;
    pool.drag[i] = opts.drag ?? 1.5;
    pool.grow[i] = opts.grow ?? 0;
    pool.spin[i] = opts.spin ?? (Math.random() - 0.5) * 2.0;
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
    pool.avx[i] = (Math.random() - 0.5) * 26;
    pool.avy[i] = (Math.random() - 0.5) * 26;
    pool.avz[i] = (Math.random() - 0.5) * 26;

    pool.sx[i] = opts.sx ?? 1;
    pool.sy[i] = opts.sy ?? 1;
    pool.sz[i] = opts.sz ?? 1;

    pool.age[i] = 0.0001;
    pool.life[i] = opts.life ?? 3.0;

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
    const spinQuat = new THREE.Quaternion().setFromAxisAngle(
      this._upVec,
      Math.random() * Math.PI * 2
    );
    this._tmpQuat.multiply(spinQuat);

    this._tmpObj.position.set(x, y + 0.032, z);
    this._tmpObj.quaternion.copy(this._tmpQuat);
    const s = scale * (0.55 + Math.random() * 0.9);
    this._tmpObj.scale.set(s, 1, s * (0.75 + Math.random() * 0.75));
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

  // --- SCHNEE (Fibrous Powder Rooster-Tail + Volumetric Snow Cloud + 3D Snow Clods) ---
  emitSnowSpray(x, y, z, vx, vz, intensity = 1) {
    const count = Math.max(1, Math.round(2.6 * intensity * this.qualityMultiplier));
    for (let i = 0; i < count; i++) {
      this._spawnBillboard(this.sprays, {
        x: x + (Math.random() - 0.5) * 0.32,
        y: y + 0.08 + Math.random() * 0.16,
        z: z + (Math.random() - 0.5) * 0.32,
        vx: vx * 0.24 + (Math.random() - 0.5) * 4.8,
        vy: 1.6 + Math.random() * 4.2 * intensity,
        vz: vz * 0.26 + 2.2 + Math.random() * 3.8,
        size: 0.42 + Math.random() * 0.52 * Math.min(1.5, intensity),
        alpha: 0.85,
        r: 0.93,
        g: 0.97,
        b: 1.0,
        gravity: 13.5,
        drag: 1.5,
        grow: 0.85,
        life: 0.48 + Math.random() * 0.35,
        kind: 2,
      });
    }

    if (Math.random() < 0.72 * intensity) {
      this._spawnBillboard(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.35,
        y: y + 0.25,
        z: z + 0.25,
        vx: vx * 0.18 + (Math.random() - 0.5) * 2.2,
        vy: 0.8 + Math.random() * 1.7,
        vz: vz * 0.2 + 1.4 + Math.random() * 2.0,
        size: 0.95 + Math.random() * 0.95 * Math.min(1.6, intensity),
        alpha: 0.42 * Math.min(1.2, intensity),
        r: 0.91,
        g: 0.95,
        b: 1.0,
        gravity: 0.9,
        drag: 2.2,
        grow: 2.3,
        life: 0.62 + Math.random() * 0.42,
      });
    }
  }

  // --- STAUB (3D-Lit Rolling Gravel & Earth Dust Plumes) ---
  emitDust(x, y, z, vx, vz, intensity = 1) {
    const count = Math.max(1, Math.round(2.2 * intensity * this.qualityMultiplier));
    for (let i = 0; i < count; i++) {
      const shade = 0.84 + Math.random() * 0.26;
      this._spawnBillboard(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.5,
        y: y + 0.18 + Math.random() * 0.2,
        z: z + (Math.random() - 0.5) * 0.5,
        vx: vx * 0.22 + (Math.random() - 0.5) * 3.2 * intensity,
        vy: 0.65 + Math.random() * 1.9 * intensity,
        vz: vz * 0.22 + 1.3 + Math.random() * 2.5,
        size: 1.05 + Math.random() * 1.1 * Math.min(1.6, intensity),
        alpha: 0.48 * Math.min(1.25, intensity),
        r: 0.58 * shade,
        g: 0.50 * shade,
        b: 0.41 * shade,
        gravity: -0.35,
        drag: 2.0,
        grow: 2.7,
        life: 0.85 + Math.random() * 0.65,
      });
    }
  }

  // --- RAUCH (3D-Lit Tire Smoke, Alpine Rescue Flares & Oily Barrel Fire Smoke) ---
  emitSmoke(x, y, z, style = 'tire', intensity = 1) {
    let r = 0.82;
    let g = 0.86;
    let b = 0.91;
    let vy = 1.5 + Math.random() * 1.6;
    let size = 0.85 + Math.random() * 0.85;
    let life = 0.9 + Math.random() * 0.7;
    let grow = 2.4;
    let alpha = 0.46 * Math.min(1.3, intensity);

    if (style === 'flare') {
      r = 0.96;
      g = 0.25 + Math.random() * 0.12;
      b = 0.11;
      vy = 3.0 + Math.random() * 2.2;
      size = 1.15 + Math.random() * 1.0;
      life = 1.45 + Math.random() * 0.85;
      grow = 2.1;
      alpha = 0.54;
    } else if (style === 'black') {
      const dark = 0.13 + Math.random() * 0.08;
      r = dark;
      g = dark * 0.96;
      b = dark * 0.94;
      vy = 3.4 + Math.random() * 3.0;
      size = 1.35 + Math.random() * 1.3 * Math.min(1.5, intensity);
      life = 1.6 + Math.random() * 1.1;
      grow = 2.9;
      alpha = 0.66;
    } else if (style === 'fire') {
      r = 1.0;
      g = 0.42 + Math.random() * 0.28;
      b = 0.08;
      vy = 4.0 + Math.random() * 3.2;
      size = 1.0 + Math.random() * 0.95;
      life = 0.45 + Math.random() * 0.32;
      grow = 2.0;
      alpha = 0.82;
    }

    const count = Math.max(1, Math.round(1.5 * intensity * this.qualityMultiplier));
    for (let i = 0; i < count; i++) {
      this._spawnBillboard(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + Math.random() * 0.24,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: (Math.random() - 0.5) * 2.0 + 0.7,
        vy,
        vz: (Math.random() - 0.5) * 2.0,
        size,
        alpha,
        r,
        g,
        b,
        gravity: -1.0,
        drag: 1.3,
        grow,
        life,
      });
    }
  }

  // --- BLUT (Arterial Spray Streaks, Volumetric Crimson Mist & Snow-Soaking Decals) ---
  emitBloodBurst(x, y, z, baseVx = 0, baseVz = 0, intensity = 1) {
    const mistCount = Math.max(3, Math.round(11 * intensity * this.qualityMultiplier));
    for (let i = 0; i < mistCount; i++) {
      const crimson = 0.38 + Math.random() * 0.32;
      this._spawnBillboard(this.clouds, {
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + (Math.random() - 0.5) * 0.4,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: baseVx * 0.34 + (Math.random() - 0.5) * 6.8 * intensity,
        vy: 1.0 + Math.random() * 4.6 * intensity,
        vz: baseVz * 0.34 + (Math.random() - 0.5) * 6.8 * intensity,
        size: 0.7 + Math.random() * 1.0 * Math.min(1.5, intensity),
        alpha: 0.68,
        r: crimson,
        g: 0.015,
        b: 0.025,
        gravity: 7.5,
        drag: 2.1,
        grow: 1.8,
        life: 0.5 + Math.random() * 0.4,
      });
    }

    const sprayCount = Math.max(7, Math.round(26 * intensity * this.qualityMultiplier));
    for (let i = 0; i < sprayCount; i++) {
      const red = 0.34 + Math.random() * 0.42;
      this._spawnBillboard(this.sprays, {
        x: x + (Math.random() - 0.5) * 0.3,
        y: y + Math.random() * 0.45,
        z: z + (Math.random() - 0.5) * 0.3,
        vx: baseVx * 0.45 + (Math.random() - 0.5) * 11.0 * intensity,
        vy: 2.0 + Math.random() * 7.8 * intensity,
        vz: baseVz * 0.45 + (Math.random() - 0.5) * 11.0 * intensity,
        size: 0.36 + Math.random() * 0.58,
        alpha: 0.94,
        r: red,
        g: 0.01,
        b: 0.02,
        gravity: 19.5,
        drag: 0.7,
        grow: 0.35,
        life: 1.2 + Math.random() * 0.5,
        kind: 1, // Spawns wet crimson snow splatter on terrain contact!
      });
    }

    const immediateDecals = Math.max(1, Math.round(3 * intensity));
    for (let d = 0; d < immediateDecals; d++) {
      this.addBloodDecal(
        x + (Math.random() - 0.5) * 1.5 * intensity,
        z + (Math.random() - 0.5) * 1.5 * intensity,
        0.75 + intensity * 0.55
      );
    }
  }

  // --- SPLITTER (Sharp Fractured 3D Wood Planks, Ice Shards & Rock/Metal Shrapnel) ---
  emitWoodSplinters(x, y, z, impactVx, impactVz, count = 46, painted = true) {
    const woodPalette = painted
      ? [0xd4a468, 0xb07c42, 0x6e431f, 0xb82218, 0xe4dfd3, 0x8d5b2c]
      : [0xd4a468, 0xb07c42, 0x7d4f25, 0x573416];
    const total = Math.max(12, Math.round(count * this.qualityMultiplier));

    for (let i = 0; i < total; i++) {
      const isFineChip = i % 3 === 0;
      this._spawnSplinter(this.woodSplinters, {
        x: x + (Math.random() - 0.5) * 2.1,
        y: y + 0.25 + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 0.75,
        vx: impactVx * (0.32 + Math.random() * 0.45) + (Math.random() - 0.5) * 13.5,
        vy: 3.0 + Math.random() * 9.5,
        vz: impactVz * (0.38 + Math.random() * 0.5) + (Math.random() - 0.5) * 11.5,
        sx: isFineChip ? 0.35 + Math.random() * 0.4 : 0.75 + Math.random() * 1.35,
        sy: isFineChip ? 0.4 + Math.random() * 0.5 : 0.65 + Math.random() * 1.4,
        sz: isFineChip ? 0.35 + Math.random() * 0.5 : 0.65 + Math.random() * 1.55,
        life: 2.5 + Math.random() * 1.5,
        colorHex: woodPalette[i % woodPalette.length],
      });
    }

    this.emitDust(x, y + 0.5, z, impactVx * 0.25, impactVz * 0.25, 2.8);
    this.emitSnowSpray(x, y + 0.2, z, impactVx * 0.2, impactVz * 0.2, 2.2);
  }

  emitIceSplinters(x, y, z, impactVx, impactVz, count = 44) {
    const icePalette = [0xe8fbff, 0xbbeeff, 0x8ad8ff, 0xffffff];
    const total = Math.max(12, Math.round(count * this.qualityMultiplier));

    for (let i = 0; i < total; i++) {
      this._spawnSplinter(this.iceSplinters, {
        x: x + (Math.random() - 0.5) * 2.2,
        y: y + 0.3 + Math.random() * 1.8,
        z: z + (Math.random() - 0.5) * 0.85,
        vx: impactVx * 0.38 + (Math.random() - 0.5) * 14.5,
        vy: 3.4 + Math.random() * 10.5,
        vz: impactVz * 0.46 + (Math.random() - 0.5) * 11.5,
        sx: 0.5 + Math.random() * 1.25,
        sy: 0.5 + Math.random() * 1.25,
        sz: 0.55 + Math.random() * 1.55,
        life: 2.4 + Math.random() * 1.4,
        colorHex: icePalette[i % icePalette.length],
      });
    }
    this.emitSnowSpray(x, y + 0.6, z, impactVx * 0.3, impactVz * 0.3, 3.6);
  }

  emitDebrisAndSparks(x, y, z, impactVx, impactVz, intensity = 1, bloody = false) {
    const debrisPalette = bloody
      ? [0x333840, 0x8a090e, 0xd8dce2, 0x5c0c10, 0x1f2328]
      : [0x4a4f55, 0x6c727a, 0x2b2e33, 0xa84b14];
    const debrisCount = Math.max(5, Math.round(18 * intensity * this.qualityMultiplier));

    for (let i = 0; i < debrisCount; i++) {
      this._spawnSplinter(this.debrisSplinters, {
        x: x + (Math.random() - 0.5) * 0.8,
        y: y + 0.2 + Math.random() * 0.8,
        z: z + (Math.random() - 0.5) * 0.8,
        vx: impactVx * 0.35 + (Math.random() - 0.5) * 13 * intensity,
        vy: 2.5 + Math.random() * 9.2 * intensity,
        vz: impactVz * 0.35 + (Math.random() - 0.5) * 13 * intensity,
        sx: 0.55 + Math.random() * 1.25,
        sy: 0.5 + Math.random() * 1.1,
        sz: 0.55 + Math.random() * 1.3,
        life: 2.2 + Math.random() * 1.2,
        colorHex: debrisPalette[i % debrisPalette.length],
      });
    }

    const sparkCount = Math.max(6, Math.round(24 * intensity * this.qualityMultiplier));
    for (let i = 0; i < sparkCount; i++) {
      this._spawnBillboard(this.sparks, {
        x: x + (Math.random() - 0.5) * 0.35,
        y: y + 0.2 + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 0.35,
        vx: impactVx * 0.3 + (Math.random() - 0.5) * 17 * intensity,
        vy: 2.0 + Math.random() * 10.5 * intensity,
        vz: impactVz * 0.3 + (Math.random() - 0.5) * 17 * intensity,
        size: 0.11 + Math.random() * 0.15,
        alpha: 1.0,
        r: 1.0,
        g: 0.58 + Math.random() * 0.38,
        b: 0.18 + Math.random() * 0.25,
        gravity: 16.0,
        drag: 0.8,
        grow: -0.08,
        life: 0.36 + Math.random() * 0.4,
      });
    }
  }

  emitBarrelExplosion(x, y, z, vx = 0, vz = 0) {
    for (let i = 0; i < 14; i++) {
      this.emitSmoke(
        x + (Math.random() - 0.5) * 1.4,
        y + Math.random() * 1.1,
        z + (Math.random() - 0.5) * 1.4,
        'fire',
        1.5
      );
    }
    for (let i = 0; i < 20; i++) {
      this.emitSmoke(
        x + (Math.random() - 0.5) * 1.8,
        y + 0.4 + Math.random() * 1.6,
        z + (Math.random() - 0.5) * 1.8,
        'black',
        1.55
      );
    }
    this.emitDebrisAndSparks(x, y + 0.6, z, vx, vz, 2.2, false);
    this.emitDust(x, y + 0.2, z, 0, 0, 3.4);
  }

  _updateBillboardPool(pool, dt) {
    let dirty = false;
    let highestActive = -1;

    for (let i = 0; i < pool.highWater; i++) {
      const age = pool.age[i];
      if (age <= 0) continue;

      const nextAge = age + dt;
      const life = pool.life[i];
      const i3 = i * 3;

      if (nextAge >= life) {
        pool.age[i] = 0;
        pool.props[i3 + 2] = 0;
        dirty = true;
        continue;
      }

      highestActive = i;
      pool.age[i] = nextAge;
      const progress = nextAge / life;
      const damp = Math.max(0, 1 - pool.drag[i] * dt);

      pool.vx[i] = pool.vx[i] * damp + 0.4 * dt;
      pool.vy[i] = pool.vy[i] * damp - pool.gravity[i] * dt;
      pool.vz[i] = pool.vz[i] * damp;

      const nx = pool.positions[i3] + pool.vx[i] * dt;
      let ny = pool.positions[i3 + 1] + pool.vy[i] * dt;
      const nz = pool.positions[i3 + 2] + pool.vz[i] * dt;

      if (pool.kind[i] !== 0) {
        const groundY = this.terrainQuery.getHeight(nx, nz);
        if (ny <= groundY + 0.06) {
          if (pool.kind[i] === 1) {
            if (Math.random() < 0.32) {
              this.addBloodDecal(nx, nz, 0.48 + Math.random() * 0.6);
            }
            pool.age[i] = 0;
            pool.props[i3 + 2] = 0;
            dirty = true;
            continue;
          } else {
            ny = groundY + 0.06;
            pool.vy[i] = Math.abs(pool.vy[i]) * 0.25;
            pool.vx[i] *= 0.62;
            pool.vz[i] *= 0.62;
          }
        }
      }

      pool.positions[i3] = nx;
      pool.positions[i3 + 1] = ny;
      pool.positions[i3 + 2] = nz;

      pool.props[i3] = Math.max(0.02, pool.props[i3] + pool.grow[i] * dt);
      pool.props[i3 + 1] += pool.spin[i] * dt;

      const fadeIn = Math.min(1, progress * 7.0);
      const fadeOut = 1 - progress * progress;
      pool.props[i3 + 2] = pool.baseAlpha[i] * fadeIn * fadeOut;
      dirty = true;
    }

    if (dirty) {
      pool.highWater = highestActive + 1;
      pool.geo.instanceCount = pool.highWater;
      pool.posAttr.needsUpdate = true;
      pool.propsAttr.needsUpdate = true;
      pool.colorAttr.needsUpdate = true;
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
      if (ny <= groundY + 0.06) {
        ny = groundY + 0.06;
        if (Math.abs(pool.vy[i]) > 1.5) {
          pool.vy[i] = Math.abs(pool.vy[i]) * 0.35;
          pool.vx[i] = pool.vx[i] * 0.72 + (Math.random() - 0.5) * 1.5;
          pool.vz[i] = pool.vz[i] * 0.72 - 0.9;
          pool.avx[i] *= 0.74;
          pool.avy[i] *= 0.74;
          pool.avz[i] *= 0.74;
        } else {
          pool.vy[i] = 0;
          pool.vx[i] *= 0.8;
          pool.vz[i] *= 0.8;
          pool.avx[i] *= 0.78;
          pool.avy[i] *= 0.78;
          pool.avz[i] *= 0.78;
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

  update(dt, focusPos, timeSec, camera) {
    if (camera) {
      this._viewSunDir.copy(this._worldSunDir).transformDirection(camera.matrixWorldInverse);
      this.clouds.mat.uniforms.uSunViewDir.value.copy(this._viewSunDir);
    }

    this._updateBillboardPool(this.clouds, dt);
    this._updateBillboardPool(this.sprays, dt);
    this._updateBillboardPool(this.sparks, dt);

    this._updateSplinterPool(this.woodSplinters, dt);
    this._updateSplinterPool(this.iceSplinters, dt);
    this._updateSplinterPool(this.debrisSplinters, dt);

    // Wrap 3D blizzard snowflakes smoothly around camera/player focus
    const cx = focusPos.x;
    const cy = focusPos.y + 7;
    const cz = focusPos.z - 20;
    const pos = this.blizzardPool.positions;

    for (let i = 0; i < this.blizzardCount; i++) {
      const i3 = i * 3;
      const ph = this.blizzardPhase[i];
      pos[i3] += (2.8 + Math.sin(timeSec * 1.4 + ph) * 1.5) * dt;
      pos[i3 + 1] -= (4.8 + Math.cos(ph) * 1.4) * dt;
      pos[i3 + 2] += (1.9 + Math.cos(timeSec * 1.1 + ph) * 1.2) * dt;

      if (pos[i3] - cx > 40) pos[i3] -= 80;
      else if (pos[i3] - cx < -40) pos[i3] += 80;

      if (pos[i3 + 1] - cy < -16) pos[i3 + 1] += 32;
      else if (pos[i3 + 1] - cy > 16) pos[i3 + 1] -= 32;

      if (pos[i3 + 2] - cz > 47.5) pos[i3 + 2] -= 95;
      else if (pos[i3 + 2] - cz < -47.5) pos[i3 + 2] += 95;
    }
    this.blizzardPool.posAttr.needsUpdate = true;
  }
}
