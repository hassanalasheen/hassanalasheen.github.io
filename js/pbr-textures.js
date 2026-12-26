// ============================================================================
// DESIGN VIEW — CORONA-GRADE PBR TEXTURE, NORMAL MAP & HDRI PMREM GENERATOR
// Loads 8K-style Corona Albedo Maps + Synthesizes Micro-Surface Normal/Roughness
// Maps, Skyscraper Curtain-Wall Atlases, & Equirectangular HDR Reflection EnvMaps
// ============================================================================

import * as THREE from 'three';

export function createCoronaHDRIEnvironment(renderer, timeNorm = 0.72) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');

  const sunsetW = THREE.MathUtils.smoothstep(timeNorm, 0.40, 0.72) * (1 - THREE.MathUtils.smoothstep(timeNorm, 0.76, 0.95));
  const nightW = THREE.MathUtils.smoothstep(timeNorm, 0.76, 0.96);

  // Upper sky to horizon to ground bounce gradient
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  if (nightW > 0.5) {
    g.addColorStop(0.0, '#050916');
    g.addColorStop(0.45, '#122244');
    g.addColorStop(0.50, '#29487A');
    g.addColorStop(0.55, '#091526');
    g.addColorStop(1.0, '#05070C');
  } else if (sunsetW > 0.35) {
    g.addColorStop(0.0, '#1C2951');
    g.addColorStop(0.32, '#7D4E5D');
    g.addColorStop(0.47, '#FF9A44');
    g.addColorStop(0.50, '#FFE4A0');
    g.addColorStop(0.53, '#176D7A');
    g.addColorStop(0.75, '#0B2F4A');
    g.addColorStop(1.0, '#1E1914');
  } else {
    g.addColorStop(0.0, '#1B66B8');
    g.addColorStop(0.46, '#9ED2F7');
    g.addColorStop(0.50, '#E8F6FF');
    g.addColorStop(0.54, '#188899');
    g.addColorStop(1.0, '#2A2520');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // High-energy solar specular hotspot for crisp Corona metal/glass reflections
  if (nightW < 0.8) {
    const sunX = 280 + timeNorm * 420;
    const sunY = 140 + sunsetW * 95;
    const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 170);
    sg.addColorStop(0.0, '#FFFFFF');
    sg.addColorStop(0.18, '#FFE3A8');
    sg.addColorStop(0.55, 'rgba(255, 160, 68, 0.35)');
    sg.addColorStop(1.0, 'rgba(255, 160, 68, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 1024, 512);
  }

  // City skyline warm horizon reflection band so glass reflects distant city lights
  for (let i = 0; i < 90; i++) {
    const bx = (i / 90) * 1024;
    const bh = 8 + ((i * 19) % 34);
    ctx.fillStyle = nightW > 0.3 ? 'rgba(255, 196, 108, 0.65)' : 'rgba(255, 224, 170, 0.28)';
    ctx.fillRect(bx, 256 - bh, 7, bh);
  }

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

export function createFlutedWoodNormalMap(flutes = 48) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const imgData = ctx.createImageData(512, 512);
  const d = imgData.data;

  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = (x / 512) * flutes * Math.PI * 2;
      // Cylindrical acoustic wood flute normal X-slope + fine vertical wood grain micro-normal
      const nx = Math.cos(u) * 0.68 + Math.sin(x * 1.9 + y * 0.15) * 0.05;
      const ny = Math.sin(y * 0.35 + x * 0.2) * 0.04;
      const nz = Math.sqrt(Math.max(0.05, 1.0 - nx * nx - ny * ny));
      const idx = (y * 512 + x) * 4;
      d[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createStoneMicroNormalMap() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const imgData = ctx.createImageData(256, 256);
  const d = imgData.data;

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const pore = Math.sin(x * 0.25 + Math.cos(y * 0.12) * 3.0) * Math.sin(y * 0.65);
      const nx = pore * 0.12;
      const ny = Math.cos(y * 0.45 + x * 0.08) * 0.14;
      const idx = (y * 256 + x) * 4;
      d[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = 248;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function createMetropolisFacadeTexture() {
  // High-detail illuminated glass skyscraper curtain-wall atlas for the 3D Miami City Skyline
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#121B2A';
  ctx.fillRect(0, 0, 512, 1024);

  const cols = 16;
  const rows = 48;
  const cw = 512 / cols;
  const rh = 1024 / rows;

  for (let r = 0; r < rows; r++) {
    // Concrete floor spandrel band
    ctx.fillStyle = '#0B1019';
    ctx.fillRect(0, r * rh, 512, 3);

    for (let col = 0; col < cols; col++) {
      const seed = Math.sin(r * 19.37 + col * 7.13) * 43758.5453;
      const rnd = seed - Math.floor(seed);

      if (rnd > 0.36) {
        // Lit luxury apartment / office window bay
        const warm = rnd > 0.58;
        const alpha = 0.45 + (rnd - 0.36) * 0.85;
        const g = ctx.createLinearGradient(0, r * rh + 3, 0, (r + 1) * rh - 1);
        if (warm) {
          g.addColorStop(0, `rgba(255, 224, 162, ${alpha})`);
          g.addColorStop(1, `rgba(214, 138, 56, ${alpha * 0.55})`);
        } else {
          g.addColorStop(0, `rgba(186, 230, 255, ${alpha * 0.82})`);
          g.addColorStop(1, `rgba(72, 148, 214, ${alpha * 0.45})`);
        }
        ctx.fillStyle = g;
        ctx.fillRect(col * cw + 2, r * rh + 3, cw - 4, rh - 4);
      } else {
        // Reflective dark Low-E glass pane
        ctx.fillStyle = '#18263A';
        ctx.fillRect(col * cw + 2, r * rh + 3, cw - 4, rh - 4);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftShadowDecalTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(8, 6, 4, 0.62)');
  g.addColorStop(0.55, 'rgba(8, 6, 4, 0.28)');
  g.addColorStop(1.0, 'rgba(8, 6, 4, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
