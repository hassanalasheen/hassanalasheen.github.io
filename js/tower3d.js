import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
// ============================================================================
// DESIGN VIEW — ULTRA-PBR 360° THREE.JS TOWER & FULL MIAMI METROPOLIS ENGINE
// Corona-Baked Stone PBR + PMREM HDRI Reflections + UnrealBloom Cinema Pipeline
// + Full 3D Miami Beach Urban Grid, Biscayne Bay Marina, Causeway Bridges,
//   Bay Islands, & 75-Tower Illuminated Downtown Miami / Brickell Skyline
// ============================================================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  SKY_VERTEX_SHADER,
  SKY_FRAGMENT_SHADER,
  OCEAN_VERTEX_SHADER,
  OCEAN_FRAGMENT_SHADER,
  POOL_CAUSTICS_FRAGMENT_SHADER
} from './shaders.js';

import {
  createCoronaHDRIEnvironment,
  createStoneMicroNormalMap,
  createMetropolisFacadeTexture
} from './pbr-textures.js';

function createInteriorWindowTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0.0, '#FFF1CA');
  bg.addColorStop(0.14, '#E0AC69');
  bg.addColorStop(0.52, '#6A4F35');
  bg.addColorStop(1.0, '#231A13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 256);

  for (let i = 0; i < 12; i++) {
    const bx = i * (1024 / 12);
    const bw = 1024 / 12;
    const g = ctx.createRadialGradient(bx + bw * 0.5, 28, 3, bx + bw * 0.5, 58, bw * 0.65);
    g.addColorStop(0, 'rgba(255, 242, 198, 0.96)');
    g.addColorStop(1, 'rgba(245, 168, 64, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(bx + 4, 4, bw - 8, 150);

    // Interior sofa / island / artwork silhouettes for genuine Corona interior depth
    ctx.fillStyle = 'rgba(42, 31, 22, 0.65)';
    ctx.fillRect(bx + bw * 0.22, 178, bw * 0.56, 55);

    // Sheer linen drapery
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(246, 238, 224, 0.34)';
      ctx.fillRect(bx + 7, 14, 18, 232);
    }
    // Bronze vertical mullion
    ctx.fillStyle = '#1B1510';
    ctx.fillRect(bx, 0, 5, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRoundedWaveShape(rx, rz, waveAmp, phase, lobes = 3, segments = 92) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const rSuper = Math.pow(Math.pow(Math.abs(cosT), 2.5) + Math.pow(Math.abs(sinT), 2.5), -1 / 2.5);
    const wave = Math.sin(theta * lobes + phase) * waveAmp + Math.cos(theta * 2 - phase * 0.7) * (waveAmp * 0.45);
    const x = cosT * (rx * rSuper + wave);
    const y = sinT * (rz * rSuper + wave * 0.85);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export class ParametricTowerEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.totalFloors = 40;
    this.floorH = 0.86;
    this.podiumH = 2.6;

    this.archMode = 'redesigned';
    this.unitFilter = 'ALL';
    this.hoveredFloor = null;
    this.selectedFloor = 40;
    this.elevatorFloor = 40;
    this.timeNorm = 0.72;
    this.weather = 'clear';
    this.autoOrbit = true;
    this.active = true;

    // Hero architectural drone angle: horizontal horizon framing tower rising into golden sunset sky + full city skyline!
    this.azimuth = 0.44;
    this.targetAzimuth = 0.44;
    this.polar = 1.37;
    this.targetPolar = 1.37;
    this.radius = 52;
    this.targetRadius = 52;
    this.lookY = 17.5;
    this.targetLookY = 17.5;
    this.lookOffset = new THREE.Vector3(0, 0, 0);
    this.targetLookOffset = new THREE.Vector3(0, 0, 0);

    this.floorRecords = [];
    this.yachts = [];
    this.cars = [];
    this.beacons = [];

    this._initThree();
    this._buildSkyAndOcean();
    this._buildFullMetropolis();
    this._buildTowerMassing();
    this._bindEvents();
  }

  _initThree() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xD99B66, 0.0014);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 1100);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Corona-grade Post-Processing Pipeline (UnrealBloom + ACES Output)
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.32, // subtle Corona VFB photographic bloom strength
      0.62, // radius
      0.82  // high luminance threshold so only sun, LEDs, & skyline lights bloom
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.edgePass = new ShaderPass(FXAAShader);
    this.edgePass.uniforms.resolution.value.set(1/(w*dpr),1/(h*dpr));
    this.composer.addPass(this.edgePass);

    // PMREM HDRI Environment Map for realistic glass/metal/water reflections
    this.envTexture = createCoronaHDRIEnvironment(this.renderer, this.timeNorm);
    this.scene.environment = this.envTexture;

    // Physical Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0xFFEBD2, 0x1E2E42, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xFFB969, 2.8);
    this.sunLight.position.set(60, 34, 48);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d + 14;
    this.sunLight.shadow.camera.bottom = -d + 8;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0x63B3ED, 0.48);
    this.fillLight.position.set(-55, 24, -40);
    this.scene.add(this.fillLight);

    this.podiumGlow = new THREE.PointLight(0xFFAA44, 2.8, 28);
    this.podiumGlow.position.set(2, 2.4, 0);
    this.scene.add(this.podiumGlow);

    this.crownGlow = new THREE.PointLight(0xFFB44C, 3.2, 26);
    this.crownGlow.position.set(0, this.podiumH + this.totalFloors * this.floorH + 1.5, 0);
    this.scene.add(this.crownGlow);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(-99, -99);

    // Load Real Corona-Generated Seamless Travertine Stone Albedo + Micro-Normal Map
    const loader = new THREE.TextureLoader();
    this.travertineTex = loader.load('assets/corona-travertine.jpg');
    this.travertineTex.wrapS = THREE.MirroredRepeatWrapping;
    this.travertineTex.wrapT = THREE.MirroredRepeatWrapping;
    this.travertineTex.repeat.set(3, 1);
    this.travertineTex.colorSpace = THREE.SRGBColorSpace;

    this.stoneNormalTex = createStoneMicroNormalMap();
    this.interiorWinTex = createInteriorWindowTexture();
    this.cityFacadeTex = createMetropolisFacadeTexture();
  }

  _buildSkyAndOcean() {
    this.sunDir = new THREE.Vector3(0.55, 0.22, 0.65).normalize();

    const skyGeo = new THREE.SphereGeometry(620, 44, 30);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTimeNorm: { value: this.timeNorm },
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uWeather: { value: 0 }
      }
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Corona-Rendered Photorealistic 360° Full City & Coastline Horizon Cyclorama Ring
    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = 256;
    alphaCanvas.height = 256;
    const aCtx = alphaCanvas.getContext('2d');
    const aGrad = aCtx.createLinearGradient(0, 0, 0, 256);
    aGrad.addColorStop(0.0, '#000000');
    aGrad.addColorStop(0.24, '#CCCCCC');
    aGrad.addColorStop(0.68, '#FFFFFF');
    aGrad.addColorStop(0.95, '#222222');
    aGrad.addColorStop(1.0, '#000000');
    aCtx.fillStyle = aGrad;
    aCtx.fillRect(0, 0, 256, 256);
    aCtx.globalCompositeOperation = "destination-in";
    const edge = aCtx.createLinearGradient(0,0,256,0);
    edge.addColorStop(0,"transparent"); edge.addColorStop(.09,"white");
    edge.addColorStop(.91,"white"); edge.addColorStop(1,"transparent");
    aCtx.fillStyle = edge;
    aCtx.fillRect(0,0,256,256);
    aCtx.globalCompositeOperation = "destination-over";
    aCtx.fillStyle = "black"; aCtx.fillRect(0,0,256,256);
    const featherAlpha = new THREE.CanvasTexture(alphaCanvas);

    const loader = new THREE.TextureLoader();
    const cityPanoTex = loader.load('assets/corona-city-skyline.jpg');
    cityPanoTex.colorSpace = THREE.SRGBColorSpace;
    const oceanPanoTex = loader.load('assets/corona-horizon-pano.jpg');
    oceanPanoTex.colorSpace = THREE.SRGBColorSpace;

    this.horizonRingMat = new THREE.MeshBasicMaterial({
      map: cityPanoTex,
      alphaMap: featherAlpha,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: false
    });
    // West/North Biscayne Bay & Full Downtown Miami City Panorama Arc (Positioned right on the horizon!)
    const cityHorizonArc = new THREE.Mesh(
      new THREE.CylinderGeometry(480, 480, 195, 64, 1, true, Math.PI * 0.15, Math.PI * 1.15),
      this.horizonRingMat
    );
    cityHorizonArc.position.y = 72;
    this.scene.add(cityHorizonArc);

    // East/South Miami Beach Coastline & Atlantic Horizon Panorama Arc
    this.oceanRingMat = new THREE.MeshBasicMaterial({
      map: oceanPanoTex,
      alphaMap: featherAlpha,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false
    });
    const oceanHorizonArc = new THREE.Mesh(
      new THREE.CylinderGeometry(484, 484, 195, 64, 1, true, -Math.PI * 0.82, Math.PI * 1.02),
      this.oceanRingMat
    );
    oceanHorizonArc.position.y = 72;
    this.scene.add(oceanHorizonArc);

    // GLSL Atlantic Ocean (+X East) & Biscayne Bay (-X West)
    const oceanGeo = new THREE.PlaneGeometry(920, 920, 136, 136);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uTimeNorm: { value: this.timeNorm },
        uSunDir: { value: this.sunDir.clone() },
        uCameraPos: { value: new THREE.Vector3() },
        uWeather: { value: 0 }
      }
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.position.set(260, -0.35, 0);
    this.scene.add(this.oceanMesh);

    this.bayMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(620, 920, 48, 48).rotateX(-Math.PI / 2),
      this.oceanMat
    );
    this.bayMesh.position.set(-280, -0.38, 0);
    this.scene.add(this.bayMesh);
  }

  _buildFullMetropolis() {
    this.siteGroup = new THREE.Group();
    this.scene.add(this.siteGroup);

    // =========================================================================
    // DISTRICT 1: MIAMI BEACH BARRIER ISLAND PENINSULA & URBAN AVENUE GRID
    // =========================================================================
    const islandMat = new THREE.MeshStandardMaterial({ color: 0x1E261F, roughness: 0.90 });
    const island = new THREE.Mesh(new THREE.BoxGeometry(72, 1.4, 820), islandMat);
    island.position.set(-22, -0.7, 0);
    island.receiveShadow = true;
    this.siteGroup.add(island);

    // Pristine White-Sand Miami Beach Shoreline
    const sandGeo = new THREE.PlaneGeometry(18, 820);
    sandGeo.rotateX(-Math.PI / 2);
    sandGeo.rotateZ(-0.035);
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xDFCBB0, roughness: 0.86 });
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.position.set(18.5, -0.16, 0);
    sand.receiveShadow = true;
    this.siteGroup.add(sand);

    // Beachfront Promenade & Seawall
    const walkMat = new THREE.MeshStandardMaterial({ map: this.travertineTex, color: 0xD2C4B0, roughness: 0.68 });
    const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.52, 460), walkMat);
    boardwalk.position.set(11.8, 0.16, 0);
    boardwalk.receiveShadow = true;
    this.siteGroup.add(boardwalk);

    // Urban Avenues (Collins Ave & Alton Rd) + Cross Streets
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.80 });
    const collinsAve = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.09, 580), roadMat);
    collinsAve.position.set(-16.5, 0.05, 0);
    collinsAve.receiveShadow = true;
    this.siteGroup.add(collinsAve);

    const bayDrive = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.09, 580), roadMat);
    bayDrive.position.set(-49.0, 0.05, 0);
    bayDrive.receiveShadow = true;
    this.siteGroup.add(bayDrive);

    for (let cz = -240; cz <= 240; cz += 44) {
      if (Math.abs(cz) < 22) continue;
      const crossSt = new THREE.Mesh(new THREE.BoxGeometry(62, 0.09, 4.6), roadMat);
      crossSt.position.set(-22, 0.055, cz);
      this.siteGroup.add(crossSt);
    }

    // Glowing Streetlamps along Collins Ave & Boardwalk (Instanced for 60 FPS!)
    const lampOrbGeo = new THREE.SphereGeometry(0.22, 8, 8);
    const lampOrbMat = new THREE.MeshBasicMaterial({ color: 0xFFD28A });
    const lampPositions = [];
    for (let lz = -220; lz <= 220; lz += 16) {
      lampPositions.push([-12.5, 2.2, lz], [-20.5, 2.2, lz], [10.4, 2.0, lz]);
    }
    const lampInst = new THREE.InstancedMesh(lampOrbGeo, lampOrbMat, lampPositions.length);
    const dummy = new THREE.Object3D();
    lampPositions.forEach(([lx, ly, lz], i) => {
      dummy.position.set(lx, ly, lz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampInst.setMatrixAt(i, dummy.matrix);
    });
    this.siteGroup.add(lampInst);

    // Circular Porte-Cochere Arrival Court & Pool Caustics Shader
    const court = new THREE.Mesh(
      new THREE.CylinderGeometry(8.6, 8.9, 0.14, 44),
      new THREE.MeshStandardMaterial({ map: this.travertineTex, color: 0xD8CBB8, roughness: 0.62 })
    );
    court.position.set(-7.8, 0.07, 0);
    court.receiveShadow = true;
    this.siteGroup.add(court);

    this.poolCausticsMat = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: POOL_CAUSTICS_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uTimeNorm: { value: this.timeNorm }
      }
    });
    const arrivalBasin = new THREE.Mesh(new THREE.CircleGeometry(3.1, 32).rotateX(-Math.PI / 2), this.poolCausticsMat);
    arrivalBasin.position.set(-10.2, 0.16, 0);
    this.siteGroup.add(arrivalBasin);

    // Lush Tropical Palms & Urban Park Canopy Trees (130+ Trees!)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7A6D5D, roughness: 0.85 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x2F5B34, roughness: 0.65, side: THREE.DoubleSide });
    const palmCoords = [
      [10.2, 14], [10.4, 9], [10.2, -9], [10.4, -14], [10.0, 21], [10.0, -21],
      [-12.2, 9.5], [-12.2, -9.5], [-11.5, 16], [-11.5, -16],
      [4.5, 13.5], [4.5, -13.5], [-4.5, 14], [-4.5, -14],
      [8.5, 28], [8.5, -28], [-19.5, 22], [-19.5, -22], [-19.5, 6], [-19.5, -6]
    ];
    for (let z = -190; z <= 190; z += 18) {
      if (Math.abs(z) > 30) {
        palmCoords.push([9.6, z], [-13.2, z + 5], [-52.5, z]);
      }
    }
    palmCoords.forEach(([px, pz], idx) => {
      const palm = this._createPalmTree(trunkMat, frondMat, 3.6 + (idx % 4) * 0.65);
      palm.position.set(px, 0, pz);
      palm.rotation.y = idx * 1.3;
      this.siteGroup.add(palm);
    });

    // 48 Detailed Miami Beach Art-Deco & Contemporary Coastal Mid-Rise Towers
    this.coastalMidRiseMat = new THREE.MeshPhysicalMaterial({
      map: this.cityFacadeTex,
      color: 0xC8D6E5,
      roughness: 0.22,
      metalness: 0.62,
      clearcoat: 0.8,
      emissive: new THREE.Color(0xFFB35C),
      emissiveMap: this.cityFacadeTex,
      emissiveIntensity: 0.22
    });
    const limestoneShellMat = new THREE.MeshStandardMaterial({
      map: this.travertineTex,
      color: 0xE2DAD0,
      roughness: 0.62,
      metalness: 0.08
    });

    for (let bz = -230; bz <= 230; bz += 26) {
      if (Math.abs(bz) < 28) continue; // Keep prime site plot clear for our flagship tower!

      // Oceanfront neighboring luxury resorts/condos (North & South along beach)
      if (Math.abs(bz) > 36) {
        const h1 = 6.5 + ((Math.abs(bz) * 7) % 15);
        const w1 = 10 + (Math.abs(bz) % 5);
        const d1 = 14 + (Math.abs(bz) % 4);
        this._addDetailedCityBuilding(0.5, bz, w1, h1, d1, limestoneShellMat, this.coastalMidRiseMat, true);
      }

      // West-of-Collins Urban Mid-Rise District (-33m X)
      const h2 = 5.5 + ((Math.abs(bz + 13) * 11) % 18);
      this._addDetailedCityBuilding(-32.5, bz, 13, h2, 16, limestoneShellMat, this.coastalMidRiseMat, Math.abs(bz) % 52 === 0);
    }

    // =========================================================================
    // DISTRICT 2: BISCAYNE BAY SUPERYACHT MARINA, ISLANDS & CAUSEWAY BRIDGES
    // =========================================================================
    const pierMat = new THREE.MeshStandardMaterial({ color: 0xAE9F8C, roughness: 0.75 });
    const mainPier = new THREE.Mesh(new THREE.BoxGeometry(28, 0.45, 3.2), pierMat);
    mainPier.position.set(-70, 0.12, -32);
    this.siteGroup.add(mainPier);

    for (let slip = 0; slip < 4; slip++) {
      const finger = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 14), pierMat);
      finger.position.set(-62 - slip * 6, 0.1, -24);
      this.siteGroup.add(finger);
    }

    // Two Illuminated Causeway Bridges Crossing Biscayne Bay to Downtown Miami!
    [-95, 105].forEach((bridgeZ) => {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(175, 0.55, 5.4), roadMat);
      deck.position.set(-142, 2.2, bridgeZ);
      this.siteGroup.add(deck);

      // Bridge concrete piers & glowing necklace lights
      for (let bx = -62; bx >= -222; bx -= 16) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 3.2, 8), limestoneShellMat);
        pillar.position.set(bx, 0.6, bridgeZ);
        this.siteGroup.add(pillar);

        const bLight = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), lampOrbMat);
        bLight.position.set(bx, 3.2, bridgeZ + 2.5);
        this.siteGroup.add(bLight);
      }
    });

    // Lush Green Barrier Key with Palm Canopy in Biscayne Bay
    [[-126, 28, 16, 26]].forEach(([ix, iz, rx, rz]) => {
      const bayIsle = new THREE.Mesh(
        new THREE.CylinderGeometry(rx, rx + 2.2, 0.55, 32),
        new THREE.MeshStandardMaterial({ color: 0x1F3B24, roughness: 0.88 })
      );
      bayIsle.scale.set(1, 1, rz / rx);
      bayIsle.position.set(ix, -0.22, iz);
      this.siteGroup.add(bayIsle);

      for (let v = 0; v < 9; v++) {
        const va = (v / 9) * Math.PI * 2;
        const p = this._createPalmTree(trunkMat, frondMat, 4.2 + (v % 3));
        p.position.set(ix + Math.cos(va) * (rx * 0.6), 0, iz + Math.sin(va) * (rz * 0.6));
        this.siteGroup.add(p);
      }
    });

    // =========================================================================
    // DISTRICT 3: FULL DOWNTOWN MIAMI & BRICKELL HIGH-RISE FINANCIAL SKYLINE
    // =========================================================================
    const mainland = new THREE.Mesh(new THREE.BoxGeometry(110, 1.4, 900), islandMat);
    mainland.position.set(-265, -0.6, 0);
    this.siteGroup.add(mainland);

    this.downtownGlassMat = new THREE.MeshPhysicalMaterial({
      map: this.cityFacadeTex,
      color: 0x355375,
      roughness: 0.12,
      metalness: 0.86,
      clearcoat: 1.0,
      envMapIntensity: 1.9,
      emissive: new THREE.Color(0xFFB35C),
      emissiveMap: this.cityFacadeTex,
      emissiveIntensity: 0.28
    });

    const crownLedMat = new THREE.MeshBasicMaterial({ color: 0x00E5FF });
    const warmCrownMat = new THREE.MeshBasicMaterial({ color: 0xFFBE55 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xFF3B30 });

    for (let i = 0; i < 76; i++) {
      const tz = -330 + i * 8.8 + Math.sin(i * 3.1) * 4;
      const row = i % 3;
      const tx = -216 - row * 22 - (i % 5) * 4.5;
      // Dramatic skyline cluster peaking around Downtown (-40..+80) & Brickell (-180..-80)
      const clusterEnv = Math.exp(-Math.pow((tz - 15) / 140, 2)) + 0.85 * Math.exp(-Math.pow((tz + 135) / 110, 2)) + 0.35;
      const th = (16 + ((i * 23) % 44)) * Math.min(1.35, clusterEnv);
      const tw = 6.5 + (i % 4) * 2.4;
      const td = 6.5 + ((i + 2) % 4) * 2.4;

      const tGroup = new THREE.Group();
      tGroup.position.set(tx, 0, tz);

      if (i % 5 === 0) {
        // Sculpted Cylindrical / Elliptical Supertall Glass Spire
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(tw * 0.52, tw * 0.62, th, 24), this.downtownGlassMat);
        cyl.position.y = th * 0.5;
        tGroup.add(cyl);

        const ring = new THREE.Mesh(new THREE.TorusGeometry(tw * 0.53, 0.18, 8, 24).rotateX(Math.PI / 2), crownLedMat);
        ring.position.y = th - 0.3;
        tGroup.add(ring);
      } else if (i % 3 === 0) {
        // Stepped Setback Financial Tower with Illuminated Crown Fin
        const baseH = th * 0.68;
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(tw, baseH, td), this.downtownGlassMat);
        b1.position.y = baseH * 0.5;
        tGroup.add(b1);

        const topH = th * 0.34;
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.74, topH, td * 0.74), this.downtownGlassMat);
        b2.position.y = baseH + topH * 0.48;
        tGroup.add(b2);

        const crownStrip = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.76, 0.35, td * 0.76), warmCrownMat);
        crownStrip.position.y = baseH + topH * 0.96;
        tGroup.add(crownStrip);
      } else {
        // Contemporary Glass & Limestone Curtain-Wall High-Rise
        const towerBox = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), this.downtownGlassMat);
        towerBox.position.y = th * 0.5;
        tGroup.add(towerBox);
      }

      // Red aviation warning beacon on tallest supertalls
      if (th > 46) {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 4.5, 6), limestoneShellMat);
        spire.position.y = th + 2.2;
        tGroup.add(spire);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), beaconMat.clone());
        beacon.position.y = th + 4.5;
        tGroup.add(beacon);
        this.beacons.push(beacon);
      }

      this.siteGroup.add(tGroup);
    }

    // =========================================================================
    // LIVING SUPERYACHTS (ATLANTIC + BISCAYNE BAY) & BOULEVARD/BRIDGE TRAFFIC
    // =========================================================================
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xFAF8F5, roughness: 0.22, metalness: 0.15 });
    const deckGlass = new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.12, metalness: 0.85, emissive: 0xFFB347, emissiveIntensity: 0.45 });
    const wakeMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.30 });
    const yachtSpecs = [
      { x: 48, z: -45, dir: 1, speed: 2.1, scale: 1.05 },
      { x: 82, z: 38, dir: -1, speed: 1.6, scale: 1.32 },
      { x: 120, z: -18, dir: 1, speed: 1.35, scale: 0.95 },
      { x: -88, z: 55, dir: -1, speed: 1.8, scale: 1.1 }, // Biscayne Bay yacht!
      { x: -156, z: -25, dir: 1, speed: 1.5, scale: 1.2 } // Biscayne Bay cruiser!
    ];
    yachtSpecs.forEach((ys) => {
      const yg = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.ConeGeometry(0.95 * ys.scale, 5.6 * ys.scale, 5), hullMat);
      hull.rotation.x = (Math.PI / 2) * ys.dir;
      hull.rotation.y = Math.PI / 4;
      hull.scale.set(0.76, 1, 0.32);
      yg.add(hull);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.88 * ys.scale, 0.68 * ys.scale, 2.5 * ys.scale), deckGlass);
      cabin.position.y = 0.44 * ys.scale;
      yg.add(cabin);

      const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(0.65 * ys.scale, 0.42 * ys.scale, 1.4 * ys.scale), hullMat);
      upperDeck.position.y = 0.92 * ys.scale;
      yg.add(upperDeck);

      const wake = new THREE.Mesh(new THREE.PlaneGeometry(1.2 * ys.scale, 9.2 * ys.scale).rotateX(-Math.PI / 2), wakeMat);
      wake.position.set(0, -0.1, -ys.dir * 4.5 * ys.scale);
      yg.add(wake);

      yg.position.set(ys.x, -0.15, ys.z);
      this.siteGroup.add(yg);
      this.yachts.push({ mesh: yg, ...ys });
    });

    // Moving Traffic on Collins Ave + Causeway Bridges
    const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xCBD5E1, metalness: 0.7, roughness: 0.22 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xFFF3C4 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xFF3B30 });
    for (let i = 0; i < 10; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const cg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 1.85), carBodyMat);
      body.position.y = 0.26;
      cg.add(body);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.1), headMat);
      hl.position.set(0, 0.24, dir * 0.95);
      cg.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.1), tailMat);
      tl.position.set(0, 0.26, -dir * 0.95);
      cg.add(tl);
      const laneX = dir === 1 ? -15.2 : -17.8;
      const z0 = -160 + i * 34;
      cg.position.set(laneX, 0.08, z0);
      this.siteGroup.add(cg);
      this.cars.push({ mesh: cg, dir, speed: 8.2 + (i % 3) * 2.0 });
    }
  }

  _addDetailedCityBuilding(x, z, w, h, d, frameMat, glassMat, hasPool) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h, d * 0.96), glassMat);
    core.position.y = h * 0.5;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    // Architectural horizontal balcony slab bands every ~1.8 units
    const slabs = Math.max(2, Math.floor(h / 1.8));
    for (let s = 1; s <= slabs; s++) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.16, d + 0.35), frameMat);
      slab.position.y = (s / slabs) * h;
      g.add(slab);
    }

    if (hasPool) {
      const rPool = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.55, d * 0.55).rotateX(-Math.PI / 2), this.poolCausticsMat);
      rPool.position.y = h + 0.12;
      g.add(rPool);
    }
    this.siteGroup.add(g);
  }

  _createPalmTree(trunkMat, frondMat, height) {
    const g = new THREE.Group();
    const curvePts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.22, height * 0.45, 0.1),
      new THREE.Vector3(0.08, height, 0)
    ];
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.085, 7, false), trunkMat);
    trunk.castShadow = true;
    g.add(trunk);

    // Share a curved canopy across all the palms instead of drawing flat paddles.
    if(!this.palmCanopy){
      const vertices=[];
      for(let i=0;i<17;i++){
        const angle=i*2.39996,dx=Math.cos(angle),dz=Math.sin(angle);
        const len=1.45+.6*Math.sin(i*1.28),lift=.54+.43*Math.cos(i*2.7);
        function leaf(t,w){
          const r=len*t;
          return [dx*r-dz*w, lift*Math.sin(t*2.5)-.82*t*t-Math.abs(w)*.64,dz*r+dx*w];
        }
        for(let j=0;j<18;j++){
          const t=j/18,u=(j+1)/18,w=.31*Math.sin(Math.PI*u)**.6;
          for(const side of [-1,1]){
            vertices.push(...leaf(t,0),...leaf(u,0),...leaf(u+.08,side*w),
                          ...leaf(t,0),...leaf(u+.08,side*w),...leaf(t+.095,side*w*.93));
          }
        }
      }
      this.palmCanopy=new THREE.BufferGeometry();
      this.palmCanopy.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
      this.palmCanopy.computeVertexNormals();
    }
    const crown=new THREE.Mesh(this.palmCanopy,frondMat);
    crown.position.copy(curvePts[2]);
    crown.castShadow=true;
    g.add(crown);
    return g;
  }

  _buildTowerMassing() {
    if (this.towerRoot) this.scene.remove(this.towerRoot);
    this.towerRoot = new THREE.Group();
    this.scene.add(this.towerRoot);
    this.floorRecords = [];
    this.interactiveMeshes = [];

    const isOriginal = this.archMode === 'original';
    const isXray = this.archMode === 'xray';

    // Corona-Grade Honed Roman Travertine PBR Material
    this.slabMatBase = isXray
      ? new THREE.MeshPhysicalMaterial({
          color: 0x00C8FF,
          transparent: true,
          opacity: 0.18,
          roughness: 0.2,
          metalness: 0.1
        })
      : new THREE.MeshPhysicalMaterial({
          map: this.travertineTex,
          normalMap: this.stoneNormalTex,
          normalScale: new THREE.Vector2(0.35, 0.35),
          color: 0xF3ECE1,
          roughness: 0.42,
          metalness: 0.04,
          clearcoat: 0.14,
          clearcoatRoughness: 0.38,
          envMapIntensity: 1.15
        });

    this.bronzeMat = new THREE.MeshPhysicalMaterial({
      color: isXray ? 0x00C8FF : 0x9C7548,
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.6,
      envMapIntensity: 1.6,
      transparent: isXray,
      opacity: isXray ? 0.38 : 1.0
    });

    this.glassRailMat = new THREE.MeshPhysicalMaterial({
      color: isXray ? 0x38BDF8 : 0xE2F4FF,
      transparent: true,
      opacity: isXray ? 0.14 : 0.38,
      roughness: 0.04,
      metalness: 0.12,
      clearcoat: 1.0,
      envMapIntensity: 2.2
    });

    // 1. BASE PODIUM: V-COLUMN PILOTIS + PORTE-COCHERE + CANTILEVERED INFINITY POOL
    this.podiumGroup = new THREE.Group();
    this.towerRoot.add(this.podiumGroup);

    if (isOriginal) {
      const heavyBox = new THREE.Mesh(new THREE.BoxGeometry(14.5, this.podiumH, 19.5), this.slabMatBase);
      heavyBox.position.set(1.0, this.podiumH * 0.5, 0);
      heavyBox.castShadow = true;
      heavyBox.receiveShadow = true;
      this.podiumGroup.add(heavyBox);
    } else {
      const lobbyGlassMat = new THREE.MeshPhysicalMaterial({
        map: isXray ? null : this.interiorWinTex,
        color: isXray ? 0x00C8FF : 0xFFF4E0,
        emissive: new THREE.Color(isXray ? 0x005577 : 0xFFB04A),
        emissiveIntensity: isXray ? 0.35 : 0.65,
        roughness: 0.08,
        metalness: 0.28,
        clearcoat: 1.0,
        envMapIntensity: 1.8,
        transparent: true,
        opacity: isXray ? 0.22 : 0.94
      });
      const lobbyCore = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 5.8, this.podiumH - 0.3, 40), lobbyGlassMat);
      lobbyCore.scale.set(0.86, 1, 1.24);
      lobbyCore.position.set(0, (this.podiumH - 0.3) * 0.5, 0);
      this.podiumGroup.add(lobbyCore);

      const colGeo = new THREE.CylinderGeometry(0.19, 0.27, this.podiumH * 0.98, 12);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const cx = Math.cos(ang) * 5.9;
        const cz = Math.sin(ang) * 7.8;
        const vLeft = new THREE.Mesh(colGeo, this.slabMatBase);
        vLeft.position.set(cx, this.podiumH * 0.46, cz - 0.38);
        vLeft.rotation.x = 0.22;
        vLeft.castShadow = true;
        const vRight = new THREE.Mesh(colGeo, this.slabMatBase);
        vRight.position.set(cx, this.podiumH * 0.46, cz + 0.38);
        vRight.rotation.x = -0.22;
        vRight.castShadow = true;
        this.podiumGroup.add(vLeft, vRight);
      }

      const podShape = buildRoundedWaveShape(7.6, 9.8, 0.55, 0.4, 2, 76);
      const podDeckGeo = new THREE.ExtrudeGeometry(podShape, { depth: 0.44, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 });
      podDeckGeo.rotateX(Math.PI / 2);
      const podDeck = new THREE.Mesh(podDeckGeo, this.slabMatBase);
      podDeck.position.set(1.6, this.podiumH, 0);
      podDeck.castShadow = true;
      podDeck.receiveShadow = true;
      this.podiumGroup.add(podDeck);

      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.0, 0.22, 32), this.slabMatBase);
      canopy.scale.set(0.85, 1, 1.35);
      canopy.position.set(-6.4, this.podiumH * 0.76, 0);
      canopy.castShadow = true;
      this.podiumGroup.add(canopy);

      const poolRim = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.42, 13.4), this.slabMatBase);
      poolRim.position.set(7.1, this.podiumH + 0.06, 0);
      poolRim.castShadow = true;
      this.podiumGroup.add(poolRim);

      const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 12.6).rotateX(-Math.PI / 2), this.poolCausticsMat);
      poolWater.position.set(7.15, this.podiumH + 0.29, 0);
      this.podiumGroup.add(poolWater);

      const glassPoolEdge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 12.6), this.glassRailMat);
      glassPoolEdge.position.set(9.12, this.podiumH + 0.18, 0);
      this.podiumGroup.add(glassPoolEdge);
    }

    // 2. LANDWARD SHEAR CORE & SCENIC PANORAMIC GLASS ELEVATOR
    const totalTowerH = this.podiumH + this.totalFloors * this.floorH;
    const coreMat = new THREE.MeshStandardMaterial({
      color: isXray ? 0x00E5FF : 0xD2C6B4,
      roughness: 0.58,
      transparent: isXray,
      opacity: isXray ? 0.48 : 1.0
    });
    const shearCore = new THREE.Mesh(new THREE.BoxGeometry(2.8, totalTowerH, 4.4), coreMat);
    shearCore.position.set(-1.35, totalTowerH * 0.5, 0);
    this.core = shearCore; this.towerRoot.add(shearCore);

    if (isXray) {
      const colStructMat = new THREE.MeshBasicMaterial({ color: 0x38BDF8, transparent: true, opacity: 0.55 });
      for (let c = 0; c < 12; c++) {
        const a = (c / 12) * Math.PI * 2;
        const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, totalTowerH, 8), colStructMat);
        sc.position.set(Math.cos(a) * 4.2, totalTowerH * 0.5, Math.sin(a) * 5.8);
        this.towerRoot.add(sc);
      }
    }

    const shaftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.55, totalTowerH - 1, 1.5), this.glassRailMat);
    shaftGlass.position.set(-5.35, totalTowerH * 0.5 + 0.5, 0);
    this.shaft = shaftGlass; this.towerRoot.add(shaftGlass);

    this.elevatorCab = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, this.floorH * 0.85, 1.25),
      new THREE.MeshBasicMaterial({ color: 0x00E5FF })
    );
    this.elevatorCab.position.set(-5.42, this.podiumH + 39 * this.floorH, 0);
    this.towerRoot.add(this.elevatorCab);

    // 3. 40 PARAMETRIC FLOORS WITH HIGH-REFLECTIVITY CURVED LOW-E GLASS & BRONZE SOFFITS
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x316239, roughness: 0.72 });

    const bronzeTrim = new THREE.MeshStandardMaterial({color:0x987858,metalness:.79,roughness:.28});
    const unitTrim = new THREE.BoxGeometry(1,1,1);
    for (let fl = 1; fl <= this.totalFloors; fl++) {
      const yBase = this.podiumH + (fl - 1) * this.floorH;
      const isSkyLoggia = !isOriginal && (fl === 18 || fl === 19);
      let setback = 1.0;
      if (!isOriginal && fl >= 37) setback = 1.0 - (fl - 36) * 0.085;

      const rx = 5.45 * setback;
      const rz = 7.55 * setback;
      const waveAmp = isOriginal ? 0.34 : (isSkyLoggia ? 0.18 : 0.46 * setback);
      const phase = isOriginal ? 0.0 : fl * 0.34;

      const floorGroup = new THREE.Group();
      floorGroup.position.set(0, yBase, 0);
      this.towerRoot.add(floorGroup);

      const slabShape = buildRoundedWaveShape(rx, rz, waveAmp, phase, 3, 80);
      const slabGeo = new THREE.ExtrudeGeometry(slabShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2
      });
      slabGeo.rotateX(Math.PI / 2);

      const slabMat = this.slabMatBase.clone();
      const slabMesh = new THREE.Mesh(slabGeo, slabMat);
      slabMesh.position.y = 0.16;
      slabMesh.castShadow = !isXray;
      slabMesh.receiveShadow = !isXray;
      slabMesh.userData.floorNum = fl;
      floorGroup.add(slabMesh);

      if (!isOriginal) {
        const soffitRing = new THREE.Mesh(
          new THREE.CylinderGeometry(rx * 0.96, rx * 0.96, 0.045, 44, 1, true),
          this.bronzeMat
        );
        soffitRing.scale.set(1, 1, rz / rx);
        soffitRing.position.y = 0.02;
        floorGroup.add(soffitRing);
      }

      const glassShrink = isSkyLoggia ? 0.70 : 0.84;
      const glassH = this.floorH - 0.16;
      const winMat = new THREE.MeshPhysicalMaterial({
        map: isXray ? null : this.interiorWinTex,
        color: isXray ? 0x00C8FF : 0x9AAEBE,
        emissive: new THREE.Color(isXray ? 0x0077AA : 0xFFAE42),
        emissiveMap: isXray ? null : this.interiorWinTex,
        emissiveIntensity: isXray ? 0.22 : 0.42,
        roughness: 0.06,
        metalness: 0.36,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 2.0,
        transparent: isXray,
        opacity: isXray ? 0.16 : 1.0
      });

      const glassGeo = new THREE.CylinderGeometry(rx * glassShrink, rx * glassShrink, glassH, 48);
      glassGeo.scale(1, 1, rz / rx);
      const glassMesh = new THREE.Mesh(glassGeo, winMat);
      glassMesh.position.y = 0.16 + glassH * 0.5;
      glassMesh.userData.floorNum = fl;
      floorGroup.add(glassMesh);

      const railGeo = new THREE.CylinderGeometry(rx * 0.985, rx * 0.985, 0.24, 52, 1, true);
      railGeo.scale(1, 1, rz / rx);
      const railMesh = new THREE.Mesh(railGeo, this.glassRailMat);
      railMesh.position.y = 0.28;
      railMesh.userData.floorNum = fl;
      floorGroup.add(railMesh);
      if (!isXray && !isOriginal) {
        // Three rows of bronze profiles follow the glazing and terrace ellipses.
        const parts = new THREE.InstancedMesh(unitTrim, bronzeTrim, 48 * 3);
        const piece = new THREE.Object3D();
        for (let k=0;k<48;k++) {
          const a=k*Math.PI/24,b=(k+1)*Math.PI/24;
          const x=rx*Math.cos(a),z=rz*Math.sin(a);
          const dx=rx*Math.cos(b)-x,dz=rz*Math.sin(b)-z;
          piece.rotation.y=-Math.atan2(dz,dx);
          piece.position.set(x*glassShrink,.16+glassH/2,z*glassShrink);
          piece.scale.set(.027,glassH,.037);
          piece.updateMatrix();
          parts.setMatrixAt(k,piece.matrix);
          piece.position.set(x*.985,.28,z*.985);
          piece.scale.set(.012,.24,.016);
          piece.updateMatrix();
          parts.setMatrixAt(48+k,piece.matrix);
          piece.position.set((x+dx/2)*.985,.403,(z+dz/2)*.985);
          piece.scale.set(Math.hypot(dx,dz)*.985+.004,.014,.022);
          piece.updateMatrix();
          parts.setMatrixAt(96+k,piece.matrix);
        }
        parts.receiveShadow=true;
        floorGroup.add(parts);
      }

      if (isSkyLoggia && !isXray) {
        for (let p = 0; p < 12; p++) {
          const a = (p / 12) * Math.PI * 2;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, this.floorH, 8), this.slabMatBase);
          col.position.set(Math.cos(a) * (rx * 0.87), this.floorH * 0.5, Math.sin(a) * (rz * 0.87));
          floorGroup.add(col);
          if (fl === 18 && p % 2 === 0) {
            const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), foliageMat);
            bush.scale.set(1.25, 0.9, 1.25);
            bush.position.set(Math.cos(a + 0.24) * (rx * 0.84), 0.38, Math.sin(a + 0.24) * (rz * 0.84));
            floorGroup.add(bush);
          }
        }
      }

      if (!isOriginal && !isXray && (fl === 37 || fl === 39 || fl === 40)) {
        const skyPool = new THREE.Mesh(
          new THREE.PlaneGeometry(0.9, 3.0).rotateX(-Math.PI / 2),
          this.poolCausticsMat
        );
        skyPool.position.set(rx * 0.90, 0.18, 0);
        floorGroup.add(skyPool);
      }

      this.interactiveMeshes.push(slabMesh, glassMesh, railMesh);
      this.floorRecords.push({
        fl,
        yCenter: yBase + this.floorH * 0.5,
        rx,
        rz,
        group: floorGroup,
        slabMat,
        winMat,
        isSkyLoggia,
        pullOffset: 0
      });
    }

    // 4. AERODYNAMIC OCULUS CROWN
    const topY = this.podiumH + this.totalFloors * this.floorH;
    this.crownY = topY + 1.1;
    if (isOriginal) {
      const flatRoof = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 0.25, 32), this.slabMatBase);
      flatRoof.scale.set(1, 1, 1.35);
      flatRoof.position.set(0, topY + 0.2, 0);
      this.towerRoot.add(flatRoof);
    } else {
      const crownGroup = new THREE.Group();
      crownGroup.position.set(0, topY, 0);
      this.crown = crownGroup; this.towerRoot.add(crownGroup);

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.45), this.slabMatBase);
        fin.position.set(Math.cos(a) * 3.5, 0.68, Math.sin(a) * 4.8);
        fin.rotation.y = -a;
        crownGroup.add(fin);
      }

      const outerCrown = buildRoundedWaveShape(4.45, 6.1, 0.32, 1.1, 2, 76);
      const oculusHole = new THREE.Path();
      for (let i = 0; i <= 48; i++) {
        const t = (i / 48) * Math.PI * 2;
        const hx = Math.cos(t) * 1.85;
        const hy = Math.sin(t) * 2.75;
        if (i === 0) oculusHole.moveTo(hx, hy);
        else oculusHole.lineTo(hx, hy);
      }
      outerCrown.holes.push(oculusHole);

      const crownGeo = new THREE.ExtrudeGeometry(outerCrown, {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.08,
        bevelSegments: 2
      });
      crownGeo.rotateX(Math.PI / 2);
      const crownCanopy = new THREE.Mesh(crownGeo, this.slabMatBase);
      crownCanopy.position.y = 1.42;
      crownCanopy.castShadow = true;
      crownGroup.add(crownCanopy);

      const oculusGlowRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.25, 0.08, 12, 48).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xFFD06B })
      );
      oculusGlowRing.scale.set(0.84, 1.22, 1);
      oculusGlowRing.position.y = 1.26;
      crownGroup.add(oculusGlowRing);
    }

    this.setTimeOfDay(this.timeNorm);
  }

  setArchMode(mode) {
    if (this.archMode === mode) return;
    this.archMode = mode;
    this._buildTowerMassing();
  }

  setUnitFilter(filter) {
    this.unitFilter = filter;
  }

  setWeather(weather) {
    this.weather = weather;
    const val = weather === 'rain' ? 2.0 : (weather === 'clouds' ? 1.0 : 0.0);
    this.skyMat.uniforms.uWeather.value = val;
    this.oceanMat.uniforms.uWeather.value = val;
  }

  setTimeOfDay(norm) {
    this.timeNorm = Math.max(0, Math.min(1, norm));
    this.skyMat.uniforms.uTimeNorm.value = this.timeNorm;
    this.oceanMat.uniforms.uTimeNorm.value = this.timeNorm;
    this.poolCausticsMat.uniforms.uTimeNorm.value = this.timeNorm;

    const sunAz = (0.15 - this.timeNorm * 1.15) * Math.PI;
    const sunEl = Math.sin((1.0 - Math.min(0.95, this.timeNorm)) * Math.PI * 0.88) * 0.82 - (this.timeNorm > 0.82 ? 0.18 : 0.0);
    this.sunDir.set(
      Math.cos(sunAz) * Math.cos(Math.max(0.04, sunEl)),
      Math.max(-0.12, sunEl),
      Math.sin(sunAz) * Math.cos(Math.max(0.04, sunEl))
    ).normalize();

    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.oceanMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(110);

    const sunsetW = THREE.MathUtils.smoothstep(this.timeNorm, 0.42, 0.72) * (1 - THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.94));
    const nightW = THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.96);

    const dayCol = new THREE.Color(0xFFF6EA);
    const sunsetCol = new THREE.Color(0xFF9E44);
    const nightCol = new THREE.Color(0x3B5998);
    this.sunLight.color.copy(dayCol).lerp(sunsetCol, sunsetW).lerp(nightCol, nightW);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.85, 0.24, nightW) * (this.weather === 'rain' ? 0.45 : 1.0);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.88, 0.26, nightW);

    // Atmospheric distance fog color matching time of day
    const fogDay = new THREE.Color(0xAED4F0);
    const fogSunset = new THREE.Color(0xD98B55);
    const fogNight = new THREE.Color(0x091224);
    this.scene.fog.color.copy(fogDay).lerp(fogSunset, sunsetW).lerp(fogNight, nightW);

    // City skyscrapers & mid-rises blaze with warm light at sunset & night!
    if (this.downtownGlassMat) {
      this.downtownGlassMat.emissiveIntensity = THREE.MathUtils.lerp(0.18, 1.45, Math.max(sunsetW * 0.65, nightW));
    }
    if (this.coastalMidRiseMat) {
      this.coastalMidRiseMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 1.15, Math.max(sunsetW * 0.6, nightW));
    }
    const cycloTint = new THREE.Color(0xFFFFFF)
      .lerp(new THREE.Color(0xFFC994), sunsetW * 0.25)
      .lerp(new THREE.Color(0x5272A8), nightW * 0.65);
    if (this.horizonRingMat) {
      this.horizonRingMat.opacity = THREE.MathUtils.lerp(0.76, 0.92, Math.max(sunsetW, nightW));
      this.horizonRingMat.color.copy(cycloTint);
    }
    if (this.oceanRingMat) {
      this.oceanRingMat.opacity = THREE.MathUtils.lerp(0.68, 0.84, Math.max(sunsetW, 1 - nightW));
      this.oceanRingMat.color.copy(cycloTint);
    }
    this.bloomPass.strength = THREE.MathUtils.lerp(0.24, 0.48, Math.max(sunsetW * 0.7, nightW));

    this.podiumGlow.intensity = THREE.MathUtils.lerp(1.6, 4.4, nightW);
    this.crownGlow.intensity = THREE.MathUtils.lerp(1.8, 4.8, nightW);
  }

  setOrbitDegrees(deg) {
    this.autoOrbit = false;
    this.targetAzimuth = THREE.MathUtils.degToRad(deg);
  }

  getOrbitDegrees() {
    const d = THREE.MathUtils.radToDeg(this.azimuth) % 360;
    return (d + 360) % 360;
  }

  focusWaypoint(preset) {
    this.autoOrbit = false;
    if (preset === 'cityview') {
      // Majestic Horizontal Horizon Aerial Panorama framing Tower + Golden Sky + Marina + Bridges + Downtown Skyline!
      this.targetAzimuth = 0.24;
      this.targetPolar = 1.38;
      this.targetRadius = 64;
      this.targetLookY = 18.0;
    } else if (preset === 'oceanfront') {
      this.targetAzimuth = 0.44;
      this.targetPolar = 1.37;
      this.targetRadius = 52;
      this.targetLookY = 17.5;
    } else if (preset === 'podium') {
      this.targetAzimuth = 0.78;
      this.targetPolar = 1.32;
      this.targetRadius = 26;
      this.targetLookY = 3.2;
    } else if (preset === 'loggia') {
      this.targetAzimuth = -0.55;
      this.targetPolar = 1.20;
      this.targetRadius = 27;
      this.targetLookY = this.podiumH + 18 * this.floorH;
    } else if (preset === 'crown') {
      this.targetAzimuth = 0.65;
      this.targetPolar = 1.12;
      this.targetRadius = 24;
      this.targetLookY = this.podiumH + 37 * this.floorH;
    } else if (preset === 'portecochere') {
      this.targetAzimuth = Math.PI - 0.35;
      this.targetPolar = 1.34;
      this.targetRadius = 27;
      this.targetLookY = 3.6;
    }
  }

  flyToFloor(floorNum, onArrive) {
    this.autoOrbit = false;
    const fl = Math.max(1, Math.min(this.totalFloors, Math.round(floorNum)));
    this.selectedFloor = fl;
    const y = this.podiumH + (fl - 0.5) * this.floorH;
    this.targetLookY = y;
    this.targetRadius = 15.0;
    this.targetPolar = 1.28;
    setTimeout(() => {
      if (onArrive) onArrive();
      setTimeout(() => {
        this.targetRadius = 56;
        this.targetLookY = 18.5;
      }, 450);
    }, 520);
  }

  getProjectedCallouts() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pts = [
      { id: 'crown', label: 'OCULUS CROWN & SKY POOLS • +173M', pos: new THREE.Vector3(4.2, this.crownY, 0), preset: 'crown' },
      { id: 'loggia', label: 'FL 18–19 BIOPHILIC SKY LOGGIA', pos: new THREE.Vector3(-4.8, this.podiumH + 18 * this.floorH, 3.5), preset: 'loggia' },
      { id: 'pool', label: 'CANTILEVERED INFINITY PODIUM', pos: new THREE.Vector3(8.8, this.podiumH + 0.5, 2.0), preset: 'podium' },
      { id: 'city', label: 'DOWNTOWN MIAMI & BAY MARINA', pos: new THREE.Vector3(-115, 26, -32), preset: 'cityview' }
    ];
    return pts.map((p) => {
      const proj = p.pos.clone().project(this.camera);
      const visible = proj.z < 1 && proj.x > -0.88 && proj.x < 0.88 && proj.y > -0.85 && proj.y < 0.85;
      return {
        ...p,
        x: (proj.x * 0.5 + 0.5) * w,
        y: (-proj.y * 0.5 + 0.5) * h,
        visible
      };
    });
  }

  _bindEvents() {
    let dragging = false;
    let didDrag = false;
    let sx = 0, sy = 0, startX = 0, startY = 0;
    let pinchDist = 0;
    const el = this.renderer.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (!e.isPrimary) { dragging = false; return; }
      dragging = true;
      didDrag = false;
      startX = e.clientX;
      startY = e.clientY;
      sx = e.clientX;
      sy = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const rect = el.getBoundingClientRect();
      if (dragging) {
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (Math.hypot(e.clientX-startX,e.clientY-startY)>4) didDrag = true;
        sx = e.clientX;
        sy = e.clientY;
        this.autoOrbit = false;
        this.targetAzimuth -= dx * 0.0068;
        this.targetPolar = THREE.MathUtils.clamp(this.targetPolar - dy * 0.0045, 0.52, 1.59);
        if (this.callbacks.onManualOrbit) this.callbacks.onManualOrbit();
        if (this.callbacks.onFloorHover) this.callbacks.onFloorHover(null);
      } else if (
        e.clientX >= rect.left && e.clientX <= rect.right &&
        e.clientY >= rect.top && e.clientY <= rect.bottom &&
        e.target === el
      ) {
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this._raycastFloor(e.clientX - rect.left, e.clientY - rect.top);
      } else if (this.hoveredFloor !== null) {
        this.hoveredFloor = null;
        this.container.classList.remove('floor-hover');
        if (this.callbacks.onFloorHover) this.callbacks.onFloorHover(null);
      }
    });

    window.addEventListener('pointercancel', () => { dragging = false; });
    window.addEventListener('pointerup', (e) => {
      if (this.active && dragging && !didDrag && e.target === el) {
        const r = el.getBoundingClientRect();
        const x = e.clientX-r.left, y = e.clientY-r.top;
        this.pointerNDC.set(x/r.width*2-1,1-y/r.height*2);
        this._raycastFloor(x,y);
      }
      if (!this.active) { dragging = false; return; }
      if (dragging && !didDrag && e.target === el && this.hoveredFloor) {
        if (this.callbacks.onFloorClick) this.callbacks.onFloorClick(this.hoveredFloor);
      }
      dragging = false;
    });

    el.addEventListener('wheel', (e) => {
      if (!this.active) return;
      if (e.ctrlKey) {
        e.preventDefault();
        this.targetRadius = THREE.MathUtils.clamp(this.targetRadius + e.deltaY * 0.04, 18, 105);
      }
    }, { passive: false });

    el.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinchDist > 0) {
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        this.targetRadius = THREE.MathUtils.clamp(this.targetRadius - (d - pinchDist) * 0.12, 18, 105);
        pinchDist = d;
      }
    }, { passive: true });

    window.addEventListener('resize', () => this.resize());
  }

  _raycastFloor(px, py) {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false).filter(hit => hit.object.parent.visible);
    if (hits.length > 0 && hits[0].object.userData.floorNum) {
      const fl = hits[0].object.userData.floorNum;
      this.hoveredFloor = fl;
      this.container.classList.add('floor-hover');

      const rec = this.floorRecords[fl - 1];
      const worldEdge = new THREE.Vector3(0, rec.yCenter, rec.rz + 1.2).project(this.camera);
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const screenX = (worldEdge.x * 0.5 + 0.5) * w;
      const screenY = (-worldEdge.y * 0.5 + 0.5) * h;

      if (this.callbacks.onFloorHover) {
        this.callbacks.onFloorHover(fl, px, py, screenX, screenY);
      }
    } else if (this.hoveredFloor !== null) {
      this.hoveredFloor = null;
      this.container.classList.remove('floor-hover');
      if (this.callbacks.onFloorHover) this.callbacks.onFloorHover(null);
    }
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    const pixelRatio=this.renderer.getPixelRatio();
    this.edgePass.uniforms.resolution.value.set(1/(w*pixelRatio),1/(h*pixelRatio));
  }

  update(dt, elapsed, floorStatusFn) {
    if (!this.active) return;

    if (this.autoOrbit && this.hoveredFloor === null) {
      this.targetAzimuth += dt * (this.orbitSpeed ?? 0.15);
    }

    const damp = 1 - Math.exp(-dt * 5.8);
    this.azimuth += (this.targetAzimuth - this.azimuth) * damp;
    this.polar += (this.targetPolar - this.polar) * damp;
    this.radius += (this.targetRadius - this.radius) * damp;
    this.lookY += (this.targetLookY - this.lookY) * damp;
    this.lookOffset.lerp(this.targetLookOffset, damp);

    const sinP = Math.sin(this.polar);
    this.camera.position.set(
      Math.cos(this.azimuth) * sinP * this.radius + this.lookOffset.x,
      this.lookY + Math.cos(this.polar) * this.radius * 0.65,
      Math.sin(this.azimuth) * sinP * this.radius + this.lookOffset.z
    );
    this.camera.lookAt(this.lookOffset.x, this.lookY, this.lookOffset.z);

    this.skyMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uCameraPos.value.copy(this.camera.position);
    this.poolCausticsMat.uniforms.uTime.value = elapsed;

    const targetFl = this.hoveredFloor || this.selectedFloor;
    this.elevatorFloor += (targetFl - this.elevatorFloor) * (1 - Math.exp(-dt * 6.5));
    if (this.elevatorCab) {
      this.elevatorCab.position.y = this.podiumH + (this.elevatorFloor - 0.5) * this.floorH;
    }

    const nightW = THREE.MathUtils.smoothstep(this.timeNorm, 0.72, 0.95);
    const camDirX = Math.cos(this.azimuth);
    const camDirZ = Math.sin(this.azimuth);

    for (let i = 0; i < this.floorRecords.length; i++) {
      const rec = this.floorRecords[i];
      const isHov = this.hoveredFloor === rec.fl;
      const isSel = !this.hoveredFloor && this.selectedFloor === rec.fl;

      const targetPull = isHov ? 0.52 : (isSel ? 0.16 : 0);
      rec.pullOffset += (targetPull - rec.pullOffset) * (1 - Math.exp(-dt * 11));
      rec.group.position.x = camDirX * rec.pullOffset;
      rec.group.position.z = camDirZ * rec.pullOffset;

      if (this.archMode !== 'xray') {
        const baseGlow = 0.14 + nightW * 0.95 + Math.sin(rec.fl * 3.7) * 0.08;
        let filterBoost = 0;
        let filterColor = null;

        if (this.unitFilter !== 'ALL' && floorStatusFn) {
          const st = floorStatusFn(rec.fl);
          if (st === this.unitFilter) {
            filterBoost = 0.85;
            filterColor = st === 'AVAILABLE' ? 0x34D399 : 0xF59E0B;
          } else {
            rec.winMat.emissiveIntensity = baseGlow * 0.25;
          }
        }

        if (isHov) {
          rec.slabMat.emissive = new THREE.Color(0xF59E0B);
          rec.slabMat.emissiveIntensity = 0.58;
          rec.winMat.emissive = new THREE.Color(0xFFE082);
          rec.winMat.emissiveIntensity = 1.75;
        } else if (filterColor) {
          rec.slabMat.emissive = new THREE.Color(filterColor);
          rec.slabMat.emissiveIntensity = 0.35;
          rec.winMat.emissive = new THREE.Color(filterColor);
          rec.winMat.emissiveIntensity = baseGlow + filterBoost;
        } else {
          rec.slabMat.emissive = new THREE.Color(isSel ? 0xF59E0B : 0x000000);
          rec.slabMat.emissiveIntensity = isSel ? 0.18 : 0.0;
          rec.winMat.emissive = new THREE.Color(0xFFA73B);
          rec.winMat.emissiveIntensity = isSel ? baseGlow + 0.45 : baseGlow;
        }
      }
    }

    // Pulsing Downtown skyscraper aviation beacons
    const pulse = 0.4 + 0.6 * Math.max(0, Math.sin(elapsed * 3.2));
    this.beacons.forEach((b, idx) => {
      b.visible = Math.sin(elapsed * 3.2 + idx) > -0.2;
      b.scale.setScalar(0.85 + pulse * 0.35);
    });

    this.yachts.forEach((y) => {
      y.mesh.position.z += y.dir * y.speed * dt;
      if (y.mesh.position.z > 170) y.mesh.position.z = -170;
      if (y.mesh.position.z < -170) y.mesh.position.z = 170;
      y.mesh.position.y = -0.15 + Math.sin(elapsed * 1.5 + y.x) * 0.06;
      y.mesh.rotation.z = Math.sin(elapsed * 1.2 + y.x) * 0.025;
    });

    this.cars.forEach((c) => {
      c.mesh.position.z += c.dir * c.speed * dt;
      if (c.mesh.position.z > 175) c.mesh.position.z = -175;
      if (c.mesh.position.z < -175) c.mesh.position.z = 175;
    });

    this.composer.render();
  }
}







