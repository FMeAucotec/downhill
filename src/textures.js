import * as THREE from 'three';

function hash2D(x, y, seed = 1337) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const n00 = hash2D(ix0, iy0, seed);
  const n10 = hash2D(ix1, iy0, seed);
  const n01 = hash2D(ix0, iy1, seed);
  const n11 = hash2D(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTileable(u, v, basePeriod = 6, octaves = 5, seed = 42) {
  let value = 0;
  let amp = 0.5;
  let period = basePeriod;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * tileableNoise(u, v, period, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return value / norm;
}

function createPineBranchTexture(maxAniso) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  let seed = 8191;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Draw branching spruce bough from top-center (256, 18) fanning downward to y=490
  function drawNeedleCluster(x1, y1, x2, y2, snowWeight) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const steps = Math.max(8, Math.floor(len / 3.2));

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bx = x1 + dx * t;
      const by = y1 + dy * t;
      const needleLen = (15 + rand() * 16) * (1 - t * 0.32);

      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const spread = side * (0.48 + rand() * 0.58) + (rand() - 0.5) * 0.16;
          const na = angle + spread;
          const nx = bx + Math.cos(na) * needleLen;
          const ny = by + Math.sin(na) * needleLen;

          const g = Math.round(42 + rand() * 38 + (1 - t) * 12);
          const r = Math.round(g * 0.44);
          const b = Math.round(g * 0.48);
          ctx.strokeStyle = `rgba(${r},${g},${b},0.96)`;
          ctx.lineWidth = 1.9 + rand() * 1.1;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
      }

      // Accumulate crusty alpine snow clumps along upper parts of the bough
      if (rand() < snowWeight * 0.42) {
        const sr = 4 + rand() * 9 * snowWeight;
        const grad = ctx.createRadialGradient(bx, by - 2, 1, bx, by - 2, sr);
        grad.addColorStop(0, 'rgba(244, 249, 255, 0.96)');
        grad.addColorStop(0.65, 'rgba(214, 228, 244, 0.85)');
        grad.addColorStop(1, 'rgba(200, 218, 238, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx + (rand() - 0.5) * 6, by - 2, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Woody twig spine
    ctx.strokeStyle = '#3c2818';
    ctx.lineWidth = Math.max(1.5, 4.2 * (1 - y1 / 512));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Main central bough spine + lateral sub-fronds
  drawNeedleCluster(256, 16, 256, 488, 0.75);
  for (let row = 0; row < 11; row++) {
    const t = 0.08 + (row / 11) * 0.78;
    const sy = 16 + t * 430;
    const span = 55 + Math.sin(t * Math.PI) * 165;
    const drop = 55 + t * 55;

    for (const side of [-1, 1]) {
      const ex = 256 + side * (span + (rand() - 0.5) * 22);
      const ey = Math.min(502, sy + drop + (rand() - 0.5) * 18);
      drawNeedleCluster(256, sy, ex, ey, 0.82 - t * 0.25);

      // Secondary fork off lateral twig
      const mx = 256 + side * span * 0.52;
      const my = sy + drop * 0.52;
      drawNeedleCluster(
        mx,
        my,
        mx + side * (32 + rand() * 34),
        Math.min(504, my + 44 + rand() * 24),
        0.55
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createVolumetricCloudNormalAlpha() {
  // RGB = 3D puff normal (for real directional sunlight & self-shadowing!), A = wispy FBM density
  const size = 256;
  const density = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const dx = (u - 0.5) * 2;
      const dy = (v - 0.5) * 2;
      const r = Math.hypot(dx, dy);

      const n1 = fbmTileable(u, v, 4, 5, 211);
      const n2 = fbmTileable(u + 0.37, v + 0.19, 8, 4, 509);
      const warpR = r + (n1 - 0.5) * 0.42 + (n2 - 0.5) * 0.18;

      const radial = Math.max(0, 1 - THREE.MathUtils.smoothstep(warpR, 0.12, 0.96));
      const d = Math.pow(radial, 1.25) * THREE.MathUtils.clamp(0.45 + n1 * 0.85, 0, 1);
      density[y * size + x] = d;
    }
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = Math.max(0, x - 2);
      const xp = Math.min(size - 1, x + 2);
      const ym = Math.max(0, y - 2);
      const yp = Math.min(size - 1, y + 2);

      const d = density[y * size + x];
      const gx = (density[y * size + xm] - density[y * size + xp]) * 2.4;
      const gy = (density[yp * size + x] - density[ym * size + x]) * 2.4;
      // Macro spherical dome normal blended with FBM billowing normal
      const sx = ((x / size) - 0.5) * 1.5;
      const sy = (0.5 - (y / size)) * 1.5;
      const nx = sx + gx;
      const ny = sy + gy;
      const nz = 0.85;
      const inv = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx * inv) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny * inv) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz * inv) * 0.5 + 0.5) * 255);
      data[idx + 3] = Math.round(THREE.MathUtils.clamp(d, 0, 1) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function createDirectionalSprayTexture() {
  // Fibrous high-velocity spray cluster (used for snow rooster-tails & arterial blood bursts!)
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Fine mist core
  const core = ctx.createRadialGradient(128, 128, 4, 128, 128, 108);
  core.addColorStop(0, 'rgba(255,255,255,0.62)');
  core.addColorStop(0.5, 'rgba(255,255,255,0.24)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.fill();

  // Sharp radial streaks & micro-droplets
  for (let i = 0; i < 95; i++) {
    const a = hash2D(i, 1, 881) * Math.PI * 2;
    const r0 = 6 + hash2D(i, 2, 881) * 34;
    const r1 = r0 + 18 + hash2D(i, 3, 881) * 76;
    const alpha = 0.35 + hash2D(i, 4, 881) * 0.62;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 1.2 + hash2D(i, 5, 881) * 3.2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    ctx.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
    ctx.stroke();

    // Terminal droplet grain
    const dr = 1.4 + hash2D(i, 6, 881) * 3.6;
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, alpha + 0.15)})`;
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * (r1 + 4), 128 + Math.sin(a) * (r1 + 4), dr, 0, Math.PI * 2);
    ctx.fill();
  }

  return new THREE.CanvasTexture(canvas);
}

export function createTextureSuite(renderer, skipPmrem = false) {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  // 1. High-Res Terrain Micro-Normal & Roughness Maps (512x512)
  const size = 256;
  const heightField = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const ridge = 1 - Math.abs(fbmTileable(u, v, 6, 4, 101) * 2 - 1);
      const sastrugi = tileableNoise(u * 0.5, v * 2.0, 16, 205) * 0.35;
      const grit = tileableNoise(u, v, 64, 303) * 0.22;
      heightField[y * size + x] = ridge * 0.55 + sastrugi + grit;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 3.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dx = (heightField[y * size + xp] - heightField[y * size + xm]) * strength;
      const dy = (heightField[yp * size + x] - heightField[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round(((1 * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      const h = heightField[y * size + x];
      const sparkle = hash2D(x, y, 999) > 0.96 ? 85 : 0;
      const rVal = Math.max(45, Math.min(248, Math.round(140 + h * 90 - sparkle)));
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const terrainNormal = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  terrainNormal.wrapS = terrainNormal.wrapT = THREE.RepeatWrapping;
  terrainNormal.anisotropy = maxAniso;
  terrainNormal.needsUpdate = true;

  const terrainRoughness = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  terrainRoughness.wrapS = terrainRoughness.wrapT = THREE.RepeatWrapping;
  terrainRoughness.anisotropy = maxAniso;
  terrainRoughness.needsUpdate = true;

  // 2. Weathered Alpine Timber & Bark Textures
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wctx = woodCanvas.getContext('2d');
  wctx.fillStyle = '#6d4726';
  wctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const grain = Math.sin(y * 0.34 + fbmTileable(x / 256, y / 256, 5, 4, 55) * 9.5);
      const fiber = (hash2D(x >> 2, y, 91) - 0.5) * 24;
      const plankSeam = y % 64 < 2 ? -55 : 0;
      const shade = Math.round(grain * 22 + fiber + plankSeam);
      const r = Math.max(28, Math.min(215, 132 + shade));
      const g = Math.max(18, Math.min(168, 88 + Math.round(shade * 0.72)));
      const b = Math.max(10, Math.min(118, 50 + Math.round(shade * 0.5)));
      wctx.fillStyle = `rgb(${r},${g},${b})`;
      wctx.fillRect(x, y, 1, 1);
    }
  }
  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.anisotropy = maxAniso;

  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 128;
  barkCanvas.height = 256;
  const bkCtx = barkCanvas.getContext('2d');
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x += 2) {
      const fissure = fbmTileable(x / 128, y / 256, 8, 4, 331);
      const v = Math.round(38 + fissure * 56 + (hash2D(x, y, 19) - 0.5) * 14);
      bkCtx.fillStyle = `rgb(${Math.round(v * 1.12)},${Math.round(v * 0.84)},${Math.round(v * 0.64)})`;
      bkCtx.fillRect(x, y, 2, 1);
    }
  }
  const barkMap = new THREE.CanvasTexture(barkCanvas);
  barkMap.wrapS = barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.colorSpace = THREE.SRGBColorSpace;

  // 3. Chipped Alpine Warning Barricade Wood Texture
  const hazardCanvas = document.createElement('canvas');
  hazardCanvas.width = 256;
  hazardCanvas.height = 128;
  const hctx = hazardCanvas.getContext('2d');
  hctx.drawImage(woodCanvas, 0, 0, 256, 128);
  hctx.save();
  hctx.globalAlpha = 0.76;
  for (let i = -128; i < 384; i += 44) {
    hctx.fillStyle = Math.floor((i + 128) / 44) % 2 === 0 ? '#b82118' : '#e6e1d6';
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i + 24, 0);
    hctx.lineTo(i - 16, 128);
    hctx.lineTo(i - 40, 128);
    hctx.closePath();
    hctx.fill();
  }
  hctx.restore();
  // Scratches & mud weathering so wood grain shows through chipped paint
  for (let s = 0; s < 140; s++) {
    const sx = hash2D(s, 1, 404) * 256;
    const sy = hash2D(s, 2, 404) * 128;
    hctx.fillStyle = 'rgba(72, 46, 24, 0.45)';
    hctx.fillRect(sx, sy, 4 + hash2D(s, 3, 404) * 16, 1 + hash2D(s, 4, 404) * 3);
  }
  const hazardWoodMap = new THREE.CanvasTexture(hazardCanvas);
  hazardWoodMap.wrapS = hazardWoodMap.wrapT = THREE.RepeatWrapping;
  hazardWoodMap.colorSpace = THREE.SRGBColorSpace;
  hazardWoodMap.anisotropy = maxAniso;

  // 4. Snow-Dusted Pine Needle Branch Alpha-Cutout Texture
  const pineBranchMap = createPineBranchTexture(maxAniso);

  // 5. 3D Normal-Lit Volumetric Cloud Texture & Directional Spray Texture
  const cloudNormalAlphaMap = createVolumetricCloudNormalAlpha();
  const sprayMap = createDirectionalSprayTexture();

  // 6. Crisp Snowflake / Droplet Sprite
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 64;
  snowCanvas.height = 64;
  const sctx = snowCanvas.getContext('2d');
  const sgrad = sctx.createRadialGradient(32, 32, 1, 32, 32, 28);
  sgrad.addColorStop(0, 'rgba(255,255,255,1)');
  sgrad.addColorStop(0.42, 'rgba(242,248,255,0.82)');
  sgrad.addColorStop(1, 'rgba(230,242,255,0)');
  sctx.fillStyle = sgrad;
  sctx.beginPath();
  sctx.arc(32, 32, 28, 0, Math.PI * 2);
  sctx.fill();
  const snowSpriteMap = new THREE.CanvasTexture(snowCanvas);

  // 7. Realistic Asymmetric Arterial Blood Splatter Decal Texture
  const bloodCanvas = document.createElement('canvas');
  bloodCanvas.width = 256;
  bloodCanvas.height = 256;
  const bctx = bloodCanvas.getContext('2d');
  bctx.clearRect(0, 0, 256, 256);

  // Irregular soaked crimson snow core
  for (let lobe = 0; lobe < 9; lobe++) {
    const a = lobe * 0.72;
    const ox = 128 + Math.cos(a) * (hash2D(lobe, 1, 613) * 26);
    const oy = 128 + Math.sin(a) * (hash2D(lobe, 2, 613) * 26);
    const rad = 28 + hash2D(lobe, 3, 613) * 44;
    const g = bctx.createRadialGradient(ox, oy, 3, ox, oy, rad);
    g.addColorStop(0, 'rgba(88, 3, 6, 0.96)');
    g.addColorStop(0.6, 'rgba(138, 7, 12, 0.84)');
    g.addColorStop(0.88, 'rgba(162, 14, 18, 0.42)');
    g.addColorStop(1, 'rgba(140, 8, 12, 0)');
    bctx.fillStyle = g;
    bctx.beginPath();
    bctx.arc(ox, oy, rad, 0, Math.PI * 2);
    bctx.fill();
  }

  // High-velocity radial streaks & satellite drops in snow
  for (let i = 0; i < 54; i++) {
    const angle = hash2D(i, 1, 701) * Math.PI * 2;
    const dist = 28 + hash2D(i, 2, 701) * 88;
    const len = 8 + hash2D(i, 3, 701) * 26;
    const w = 2 + hash2D(i, 4, 701) * 6;
    const cx = 128 + Math.cos(angle) * dist;
    const cy = 128 + Math.sin(angle) * dist;
    bctx.save();
    bctx.translate(cx, cy);
    bctx.rotate(angle);
    bctx.fillStyle = `rgba(${92 + Math.round(hash2D(i, 5, 701) * 62)}, 5, 10, ${0.6 + hash2D(i, 6, 701) * 0.35})`;
    bctx.beginPath();
    bctx.ellipse(0, 0, len, w, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }
  const bloodSplatMap = new THREE.CanvasTexture(bloodCanvas);
  bloodSplatMap.colorSpace = THREE.SRGBColorSpace;

  // 8. Golden-Hour Alpine HDR-like Environment Map
  let envMap = null;
  if (renderer && !skipPmrem) {
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 512;
    envCanvas.height = 256;
    const ectx = envCanvas.getContext('2d');
    const skyGrad = ectx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0.0, '#18355c');
    skyGrad.addColorStop(0.34, '#5e8db8');
    skyGrad.addColorStop(0.47, '#f7dcc2');
    skyGrad.addColorStop(0.52, '#c8d8ea');
    skyGrad.addColorStop(1.0, '#7c94b0');
    ectx.fillStyle = skyGrad;
    ectx.fillRect(0, 0, 512, 256);

    const sunGrad = ectx.createRadialGradient(380, 96, 3, 380, 96, 68);
    sunGrad.addColorStop(0, 'rgba(255, 248, 228, 1)');
    sunGrad.addColorStop(0.28, 'rgba(255, 214, 165, 0.78)');
    sunGrad.addColorStop(1, 'rgba(255, 195, 145, 0)');
    ectx.fillStyle = sunGrad;
    ectx.beginPath();
    ectx.arc(380, 96, 68, 0, Math.PI * 2);
    ectx.fill();

    const equirect = new THREE.CanvasTexture(envCanvas);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    equirect.colorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    envMap = pmrem.fromEquirectangular(equirect).texture;
    equirect.dispose();
    pmrem.dispose();
  }

  return {
    terrainNormal,
    terrainRoughness,
    woodMap,
    barkMap,
    hazardWoodMap,
    pineBranchMap,
    cloudNormalAlphaMap,
    sprayMap,
    snowSpriteMap,
    bloodSplatMap,
    envMap,
  };
}
