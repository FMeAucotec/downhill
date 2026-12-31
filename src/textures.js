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

function fbmTileable(u, v, basePeriod = 8, octaves = 4, seed = 42) {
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

export function createTextureSuite(renderer, skipPmrem = false) {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  // 1. Seamless Terrain Micro-Normal & Roughness Maps
  const size = 256;
  const heightField = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const coarse = fbmTileable(u, v, 8, 4, 101);
      const grit = tileableNoise(u, v, 64, 303) * 0.25;
      heightField[y * size + x] = coarse * 0.75 + grit;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 2.6;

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
      const sparkle = hash2D(x, y, 999) > 0.965 ? 70 : 0;
      const rVal = Math.max(55, Math.min(245, Math.round(145 + h * 85 - sparkle)));
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const terrainNormal = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  terrainNormal.wrapS = terrainNormal.wrapT = THREE.RepeatWrapping;
  terrainNormal.repeat.set(18, 16);
  terrainNormal.anisotropy = maxAniso;
  terrainNormal.needsUpdate = true;

  const terrainRoughness = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  terrainRoughness.wrapS = terrainRoughness.wrapT = THREE.RepeatWrapping;
  terrainRoughness.repeat.set(18, 16);
  terrainRoughness.anisotropy = maxAniso;
  terrainRoughness.needsUpdate = true;

  // 2. Realistic Timber / Wood Plank Texture (for barricades, ramps, crates & splinters)
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wctx = woodCanvas.getContext('2d');
  wctx.fillStyle = '#8b5a2b';
  wctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x += 2) {
      const grain = Math.sin(y * 0.24 + fbmTileable(x / 256, y / 256, 6, 3, 55) * 7.5);
      const plankGap = y % 64 < 3 ? -45 : 0;
      const shade = Math.round(grain * 24 + (hash2D(x, y, 77) - 0.5) * 14 + plankGap);
      const r = Math.max(35, Math.min(220, 146 + shade));
      const g = Math.max(22, Math.min(175, 96 + Math.round(shade * 0.72)));
      const b = Math.max(12, Math.min(120, 52 + Math.round(shade * 0.48)));
      wctx.fillStyle = `rgb(${r},${g},${b})`;
      wctx.fillRect(x, y, 2, 1);
    }
  }
  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.anisotropy = maxAniso;

  // 3. Warning Hazard Stripe Wood Texture (red/white alpine barricade)
  const hazardCanvas = document.createElement('canvas');
  hazardCanvas.width = 256;
  hazardCanvas.height = 128;
  const hctx = hazardCanvas.getContext('2d');
  hctx.drawImage(woodCanvas, 0, 0, 256, 128);
  hctx.save();
  hctx.globalAlpha = 0.82;
  for (let i = -128; i < 384; i += 44) {
    hctx.fillStyle = (Math.floor((i + 128) / 44) % 2 === 0) ? '#cc2218' : '#ece8df';
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i + 24, 0);
    hctx.lineTo(i - 16, 128);
    hctx.lineTo(i - 40, 128);
    hctx.closePath();
    hctx.fill();
  }
  hctx.restore();
  // Weathering dirt pass
  hctx.fillStyle = 'rgba(32, 22, 14, 0.18)';
  hctx.fillRect(0, 92, 256, 36);
  const hazardWoodMap = new THREE.CanvasTexture(hazardCanvas);
  hazardWoodMap.wrapS = hazardWoodMap.wrapT = THREE.RepeatWrapping;
  hazardWoodMap.colorSpace = THREE.SRGBColorSpace;
  hazardWoodMap.anisotropy = maxAniso;

  // 4. Soft Volumetric Cloud Sprite (for Smoke, Dust & Powder)
  const puffCanvas = document.createElement('canvas');
  puffCanvas.width = 128;
  puffCanvas.height = 128;
  const pctx = puffCanvas.getContext('2d');
  pctx.clearRect(0, 0, 128, 128);

  const lobes = [
    { x: 64, y: 64, r: 54, a: 0.55 },
    { x: 50, y: 56, r: 38, a: 0.36 },
    { x: 78, y: 60, r: 36, a: 0.34 },
    { x: 62, y: 76, r: 35, a: 0.32 },
    { x: 66, y: 48, r: 32, a: 0.3 },
  ];
  for (const lobe of lobes) {
    const grad = pctx.createRadialGradient(lobe.x, lobe.y, 2, lobe.x, lobe.y, lobe.r);
    grad.addColorStop(0, `rgba(255,255,255,${lobe.a})`);
    grad.addColorStop(0.55, `rgba(255,255,255,${lobe.a * 0.52})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = grad;
    pctx.beginPath();
    pctx.arc(lobe.x, lobe.y, lobe.r, 0, Math.PI * 2);
    pctx.fill();
  }
  const puffMap = new THREE.CanvasTexture(puffCanvas);

  // 5. Crisp Snow Spray / Flake Cluster Sprite
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 64;
  snowCanvas.height = 64;
  const sctx = snowCanvas.getContext('2d');
  const sgrad = sctx.createRadialGradient(32, 32, 2, 32, 32, 29);
  sgrad.addColorStop(0, 'rgba(255,255,255,1)');
  sgrad.addColorStop(0.45, 'rgba(242,248,255,0.85)');
  sgrad.addColorStop(1, 'rgba(230,242,255,0)');
  sctx.fillStyle = sgrad;
  sctx.beginPath();
  sctx.arc(32, 32, 29, 0, Math.PI * 2);
  sctx.fill();
  const snowSpriteMap = new THREE.CanvasTexture(snowCanvas);

  // 6. Organic Blood Splatter Texture (for 3D snow blood decals & spray bursts)
  const bloodCanvas = document.createElement('canvas');
  bloodCanvas.width = 128;
  bloodCanvas.height = 128;
  const bctx = bloodCanvas.getContext('2d');
  bctx.clearRect(0, 0, 128, 128);

  const bMain = bctx.createRadialGradient(64, 64, 6, 64, 64, 42);
  bMain.addColorStop(0, 'rgba(135, 6, 10, 0.96)');
  bMain.addColorStop(0.65, 'rgba(165, 10, 14, 0.85)');
  bMain.addColorStop(1, 'rgba(120, 4, 8, 0)');
  bctx.fillStyle = bMain;
  bctx.beginPath();
  bctx.arc(64, 64, 42, 0, Math.PI * 2);
  bctx.fill();

  // Satellite splatter droplets & streaks
  for (let i = 0; i < 26; i++) {
    const angle = hash2D(i, 1, 701) * Math.PI * 2;
    const dist = 16 + hash2D(i, 2, 701) * 40;
    const rx = 4 + hash2D(i, 3, 701) * 12;
    const ry = 3 + hash2D(i, 4, 701) * 7;
    const cx = 64 + Math.cos(angle) * dist;
    const cy = 64 + Math.sin(angle) * dist;
    bctx.save();
    bctx.translate(cx, cy);
    bctx.rotate(angle);
    bctx.fillStyle = `rgba(${120 + Math.round(hash2D(i, 5, 701) * 55)}, 6, 12, ${0.65 + hash2D(i, 6, 701) * 0.3})`;
    bctx.beginPath();
    bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }
  const bloodSplatMap = new THREE.CanvasTexture(bloodCanvas);
  bloodSplatMap.colorSpace = THREE.SRGBColorSpace;

  // 7. Procedural Alpine HDR-like Environment Map for Realistic PBR Reflections
  let envMap = null;
  if (renderer && !skipPmrem) {
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 512;
    envCanvas.height = 256;
    const ectx = envCanvas.getContext('2d');
    const skyGrad = ectx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0.0, '#274d7a');
    skyGrad.addColorStop(0.38, '#7eaad4');
    skyGrad.addColorStop(0.49, '#f2e8dc');
    skyGrad.addColorStop(0.53, '#cfdbe8');
    skyGrad.addColorStop(1.0, '#9fb2c7');
    ectx.fillStyle = skyGrad;
    ectx.fillRect(0, 0, 512, 256);

    // Bright alpine sun reflection hotspot
    const sunGrad = ectx.createRadialGradient(370, 82, 4, 370, 82, 62);
    sunGrad.addColorStop(0, 'rgba(255, 250, 235, 1)');
    sunGrad.addColorStop(0.3, 'rgba(255, 232, 195, 0.7)');
    sunGrad.addColorStop(1, 'rgba(255, 220, 175, 0)');
    ectx.fillStyle = sunGrad;
    ectx.beginPath();
    ectx.arc(370, 82, 62, 0, Math.PI * 2);
    ectx.fill();

    // Distant jagged horizon silhouette for crisp metallic visor/ice reflections
    ectx.fillStyle = '#d9e4f0';
    ectx.beginPath();
    ectx.moveTo(0, 136);
    for (let x = 0; x <= 512; x += 16) {
      const peak = 122 - Math.abs(Math.sin(x * 0.035)) * 22 - Math.cos(x * 0.09) * 7;
      ectx.lineTo(x, peak);
    }
    ectx.lineTo(512, 142);
    ectx.lineTo(0, 142);
    ectx.closePath();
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
    hazardWoodMap,
    puffMap,
    snowSpriteMap,
    bloodSplatMap,
    envMap,
  };
}
