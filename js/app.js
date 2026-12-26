// ============================================================================
// DESIGN VIEW — TRI-ENGINE APPLICATION CONTROLLER
// 1) 360° Three.js Parametric Tower + Full 3D Miami Metropolis + UnrealBloom
// 2) Full First-Person 3D Walkable Corona-PBR Penthouse (Walk-By Faucets,
//    French-Door Fridge, Double Ovens, Cooktop, 8 Cabinets/Drawers, Lights)
// 3) Still Master Render & GPU Sobel CAD Blueprint Split Overlay
// ============================================================================

import * as THREE from 'three';
import { ParametricTowerEngine } from './tower3d.js';
import { WalkablePenthouseEngine } from './interior3d.js';
import {
  INTERIOR_QUAD_VERTEX_SHADER,
  INTERIOR_QUAD_FRAGMENT_SHADER
} from './shaders.js';

(function bootDesignView() {
  'use strict';

  // Fix Lucide icon case if needed before creating icons
  document.querySelectorAll('[data-lucide="CookingPot"]').forEach((el) => el.setAttribute('data-lucide', 'flame-kindling'));
  if (window.lucide) window.lucide.createIcons();

  let CLIENT_CONFIG = {
    brandName: 'Design View',
    location: 'MIAMI METROPOLIS',
    totalFloors: 40,
    currency: '$',
    baseSqmPrice: 13200,
    annualYieldPct: 8.6
  };

  function getFloorSpec(floorNum) {
    const maxFl = CLIENT_CONFIG.totalFloors || 40;
    const fl = Math.max(1, Math.min(maxFl, Math.round(floorNum)));
    const elev = Math.round(11 + fl * 4.05);
    let title, sqm, beds, feature, status, target, autoWater, zone;

    if (fl >= 37) {
      title = fl === 40 ? 'Oculus Crown Walkable Penthouse' : 'Stepped Sky-Pool Penthouse';
      sqm = 360 + (fl - 37) * 28;
      beds = 4;
      feature = 'Full 5-Room Walkable 3D Tour + Interactive Appliances';
      status = 'SIGNATURE';
      target = 'reception';
      autoWater = false;
      zone = 'CROWN PENTHOUSES';
    } else if (fl >= 31 && fl <= 36) {
      title = 'Twilight Cinema & City Suite';
      sqm = 256 + (fl % 3) * 10;
      beds = 3;
      feature = '4K Theater Wall & Full Downtown Miami Skyline';
      status = fl === 35 ? 'SIGNATURE' : 'AVAILABLE';
      target = 'cinema';
      autoWater = false;
      zone = 'UPPER SIGNATURE';
    } else if (fl >= 20 && fl <= 30) {
      title = 'Interactive Chef Travertine Residence';
      sqm = 212 + (fl % 4) * 8;
      beds = 3;
      feature = 'Walk-By Fridge, Double Ovens, Cabinets & Brass Faucet';
      status = fl % 4 === 0 ? 'RESERVED' : 'AVAILABLE';
      target = 'kitchen';
      autoWater = false;
      zone = 'UPPER COLLECTION';
    } else if (fl === 18 || fl === 19) {
      title = 'Biophilic Sky Loggia & Terrace';
      sqm = 420;
      beds = 3;
      feature = 'Walkable Ocean & Full City Skyline Deck';
      status = 'SIGNATURE';
      target = 'terrace';
      autoWater = false;
      zone = 'SKY LOGGIA REFUGE';
    } else if (fl % 2 === 0) {
      title = 'Monolithic Travertine Spa Residence';
      sqm = 186 + (fl % 3) * 7;
      beds = 2;
      feature = 'Dual Walk-By Brass Faucets, Linen Drawer & Rain Shower';
      status = 'AVAILABLE';
      target = 'spa';
      autoWater = false;
      zone = 'COASTAL RESIDENCES';
    } else {
      title = 'Helical Brise-Soleil Sky Residence';
      sqm = 178 + (fl % 4) * 6;
      beds = 2;
      feature = 'Walkable Cantilevered Deck & Travertine Fire-Bowl';
      status = 'AVAILABLE';
      target = 'terrace';
      autoWater = false;
      zone = 'COASTAL RESIDENCES';
    }

    const price = Math.round((sqm * CLIENT_CONFIG.baseSqmPrice * (1 + fl * 0.0095)) / 10000) * 10000;
    const meta = `${sqm} SQM • ${beds} BED • +${elev}M ELEV`;
    return { fl, elev, title, sqm, beds, price, meta, feature, status, target, autoWater, zone };
  }

  const SCENES = {
    exterior:  { title: '3D CITY & TOWER ORBIT', location: '40 FLOORS' },
    reception: { title: 'WALKABLE 3D RECEPTION', location: 'OCEAN & CITY LIVING', src: 'assets/reception.jpg' },
    kitchen:   { title: 'INTERACTIVE 3D KITCHEN', location: 'FRIDGE • OVENS • FAUCET • CABINETS', src: 'assets/corona-kitchen-open.jpg' },
    terrace:   { title: 'WALKABLE SKY TERRACE', location: 'CANTILEVERED OCEAN DECK', src: 'assets/terrace.jpg' },
    spa:       { title: 'MONOLITHIC 3D SPA', location: 'DUAL FAUCETS & RAIN SHOWER', src: 'assets/spa.jpg' },
    cinema:    { title: 'WALKABLE 4K CINEMA', location: 'FULL CITY SKYLINE VIEW', src: 'assets/cinema.jpg' }
  };

  const MATERIAL_NAMES = ['Travertine', 'Smoked Walnut', 'Calacatta'];

  const state = {
    mode: 'exterior',     // 'exterior' | 'interior'
    room: 'reception',    // current room inside interior
    corona8kOverlay: false, // when true inside interior, shows Reference Still / GPU Sobel CAD shader!
    shellOn: false,
    shellPct: 50,
    measureOn: false,
    measurePts: [],
    panX: 0, panY: 0, targetPanX: 0, targetPanY: 0,
    zoom: 1.05, targetZoom: 1.05,
    timeNorm: 0.72,
    weather: 'clear',
    unitFilter: 'ALL',
    materialIdx: 0,
    audioOn: false,
    waterSoundActive: false,
    activeFloor: 40,
    diving: false,
    autoTourOn: false
  };

  // --- Toast & Clipboard ---
  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById('toast');
    const txt = document.getElementById('toast-text');
    if (!t || !txt) return;
    txt.textContent = msg;
    t.style.opacity = '1';
    t.style.transform = 'translateY(0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translateY(8px)';
    }, 2800);
  }

  function copyText(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(msg)).catch(() => fallbackCopy(text, msg));
    } else {
      fallbackCopy(text, msg);
    }
  }
  function fallbackCopy(text, msg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(msg); } catch (_) {}
    document.body.removeChild(ta);
  }

  // =========================================================================
  // 1. SPATIAL 3D STEREO WEB AUDIO ENGINE
  // =========================================================================
  let audioCtx = null, waterGain = null, waterPanner = null, ambientGain = null, rainGain = null;
  function initAudio() {
    if (audioCtx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    const bufferSize = audioCtx.sampleRate * 2;
    const noiseBuf = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const waterSrc = audioCtx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilter = audioCtx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1520;
    waterFilter.Q.value = 0.85;
    waterGain = audioCtx.createGain();
    waterGain.gain.value = 0;
    if (audioCtx.createStereoPanner) {
      waterPanner = audioCtx.createStereoPanner();
      waterSrc.connect(waterFilter).connect(waterPanner).connect(waterGain).connect(audioCtx.destination);
    } else {
      waterSrc.connect(waterFilter).connect(waterGain).connect(audioCtx.destination);
    }
    waterSrc.start();

    const ambSrc = audioCtx.createBufferSource();
    ambSrc.buffer = noiseBuf;
    ambSrc.loop = true;
    const ambFilter = audioCtx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 340;
    ambientGain = audioCtx.createGain();
    ambientGain.gain.value = 0;
    ambSrc.connect(ambFilter).connect(ambientGain).connect(audioCtx.destination);
    ambSrc.start();

    const rainSrc = audioCtx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = audioCtx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1850;
    rainGain = audioCtx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(rainGain).connect(audioCtx.destination);
    rainSrc.start();
  }

  function syncAudio() {
    if (!audioCtx || !waterGain || !ambientGain || !rainGain) return;
    const now = audioCtx.currentTime;
    const waterPlay = state.audioOn && state.waterSoundActive && state.mode === 'interior';
    const ambVol = state.audioOn ? (interior3D.balconyDoorsOpen || state.room === 'terrace' ? 0.11 : 0.03) : 0;
    const rainVol = state.audioOn && state.weather === 'rain' ? 0.08 : 0;
    waterGain.gain.setTargetAtTime(waterPlay ? 0.16 : 0, now, 0.18);
    ambientGain.gain.setTargetAtTime(ambVol, now, 0.25);
    rainGain.gain.setTargetAtTime(rainVol, now, 0.25);
  }

  // =========================================================================
  // 2. INITIALIZE ENGINE 1 (3D CITY & TOWER) & ENGINE 2 (WALKABLE 3D PENTHOUSE)
  // =========================================================================
  const shell = document.getElementById('viewport-shell');
  const towerContainer = document.getElementById('webgl-tower-container');
  const interior3DContainer = document.getElementById('interior-3d-container');
  const hoverCard = document.getElementById('floor-hover-card');
  const calloutsLayer = document.getElementById('tower-callouts-layer');
  const walkPromptEl = document.getElementById('walk-prompt');
  const walkReticleEl = document.getElementById('walk-reticle');

  const tower3D = new ParametricTowerEngine(towerContainer, {
    onManualOrbit: () => {
      document.getElementById('orbit-auto')?.classList.remove('active');
    },
    onFloorHover: (fl, px, py, anchorX, anchorY) => {
      if (!fl || state.mode !== 'exterior' || state.diving) {
        hoverCard.classList.remove('visible');
        return;
      }
      const spec = getFloorSpec(fl);
      document.getElementById('fhc-num').textContent = `FLOOR ${String(spec.fl).padStart(2, '0')} / ${CLIENT_CONFIG.totalFloors}`;
      document.getElementById('fhc-status').textContent = spec.status;
      document.getElementById('fhc-title').textContent = spec.title;
      document.getElementById('fhc-meta').textContent = spec.meta;
      document.getElementById('fhc-price').textContent = `EST. ${CLIENT_CONFIG.currency}${spec.price.toLocaleString()} • ${CLIENT_CONFIG.annualYieldPct}% YIELD`;
      document.getElementById('fhc-feature').textContent = spec.feature;
      updateFloorRailUI(fl);

      const cw = shell.clientWidth || window.innerWidth;
      const ch = shell.clientHeight || window.innerHeight;
      let cx = (anchorX || px) + 26;
      if (cx + 285 > cw - 250) cx = Math.max(20, px - 294);
      const cy = Math.max(135, Math.min(ch - 140, anchorY || py));
      hoverCard.style.left = `${cx}px`;
      hoverCard.style.top = `${cy}px`;
      hoverCard.classList.add('visible');
    },
    onFloorClick: (fl) => {
      diveIntoFloor(fl);
    }
  });

  const calloutEls = {};
  ['crown', 'loggia', 'pool', 'city'].forEach((id) => {
    const el = document.createElement('div');
    el.className = 'tower-callout';
    el.innerHTML = `<span class="tower-callout-dot"></span><span class="tower-callout-tag"></span>`;
    calloutsLayer.appendChild(el);
    calloutEls[id] = el;
  });

  // Engine 2: Full First-Person 3D Walkable Multi-Room Penthouse!
  const interior3D = new WalkablePenthouseEngine(interior3DContainer, {
    onStateChange: (type, isActive, toastMsg) => {
      if (type === 'water' && isActive && !state.audioOn) {
        initAudio();
        state.audioOn = true;
      }
      if (type === 'water') state.waterSoundActive = isActive;
      if (type === 'balcony' && isActive && !state.audioOn) {
        initAudio();
        state.audioOn = true;
      }
      syncControlsUI();
      syncAudio();
      if (toastMsg) showToast(toastMsg);
    },
    onPromptUpdate: (promptObj, currentRoom, radarCoords) => {
      // Sync Proximity Walk-By Prompt Pill
      if (promptObj && !state.corona8kOverlay) {
        document.getElementById('wp-title').textContent = promptObj.title;
        document.getElementById('wp-action').textContent = promptObj.action;
        walkPromptEl.classList.add('visible');
        walkReticleEl.classList.add('active');
      } else {
        walkPromptEl.classList.remove('visible');
        walkReticleEl.classList.remove('active');
      }

      // Sync Active Room Tab & Live Radar Position as User Walks!
      if (currentRoom && currentRoom !== state.room && !state.corona8kOverlay) {
        state.room = currentRoom;
        document.querySelectorAll('.room-tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === currentRoom));
        document.querySelectorAll('.radar-room').forEach((r) => r.classList.toggle('active', r.dataset.rscene === currentRoom));
        const spec = getFloorSpec(state.activeFloor);
        const flStr = String(spec.fl).padStart(2, '0');
        document.getElementById('telemetry-room').textContent = `FL ${flStr} • ${SCENES[currentRoom].title}`;
        document.getElementById('ctrl-fire-label').textContent = currentRoom === 'cinema' ? 'Cinema 4K' : 'Fireplace';
      }

      const radCam = document.getElementById('radar-cam');
      if (radCam && radarCoords) {
        radCam.setAttribute('transform', `translate(${radarCoords.rx.toFixed(1)}, ${radarCoords.ry.toFixed(1)}) rotate(${radarCoords.rotDeg.toFixed(1)})`);
      }
    }
  });

  // Clicking the floating Walk Prompt Pill directly triggers the nearby/hovered appliance (great for mobile!)
  walkPromptEl.addEventListener('click', () => {
    const target = interior3D.hoveredInteractable || interior3D.nearbyInteractable;
    if (target) target.onInteract();
  });

  // =========================================================================
  // 3. ENGINE 3: CORONA 8K REFERENCE STILL & GPU SOBEL CAD OVERLAY
  // =========================================================================
  const interiorWrap = document.getElementById('interior-canvas-wrap');
  const intGlCanvas = document.getElementById('interior-webgl-canvas');
  const intVfxCanvas = document.getElementById('interior-vfx-canvas');
  const vfxCtx = intVfxCanvas.getContext('2d');

  const intRenderer = new THREE.WebGLRenderer({ canvas: intGlCanvas, antialias: false, powerPreference: 'high-performance' });
  intRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const intScene = new THREE.Scene();
  const intCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const texLoader = new THREE.TextureLoader();
  const roomTextures = {};
  const roomImages = {};
  let loadedCount = 0;
  const preloadAssets = [
    'assets/corona-travertine.jpg',
    'assets/corona-oak-plank.jpg',
    'assets/corona-city-skyline.jpg',
    'assets/corona-horizon-pano.jpg',
    'assets/corona-kitchen-open.jpg',
    'assets/reception.jpg'
  ];

  function updatePreloader(prog) {
    const fill = document.getElementById('preloader-fill');
    const elev = document.getElementById('preloader-elev');
    if (fill) fill.style.transform = `scaleX(${prog.toFixed(3)})`;
    if (elev) elev.textContent = `+${Math.round(prog * 173)}M / +173M`;
    if (prog >= 1) {
      setTimeout(() => {
        document.getElementById('preloader')?.classList.add('done');
      }, 300);
    }
  }

  preloadAssets.forEach((src) => {
    const img = new Image();
    img.onload = () => { loadedCount++; updatePreloader(Math.min(1, loadedCount / preloadAssets.length)); };
    img.onerror = () => { loadedCount++; updatePreloader(Math.min(1, loadedCount / preloadAssets.length)); };
    img.src = src;
  });
  setTimeout(() => updatePreloader(1), 2200);

  Object.keys(SCENES).forEach((key) => {
    if (!SCENES[key].src) return;
    const im = new Image();
    im.src = SCENES[key].src;
    roomImages[key] = im;
    const tex = texLoader.load(SCENES[key].src);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    roomTextures[key] = tex;
  });

  const intUniforms = {
    uTexCurr: { value: roomTextures.kitchen },
    uTexPrev: { value: roomTextures.kitchen },
    uTransition: { value: 1.0 },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uTexSize: { value: new THREE.Vector2(1344, 756) },
    uPan: { value: new THREE.Vector2(0, 0) },
    uZoom: { value: 1.05 },
    uTime: { value: 0 },
    uTimeNorm: { value: 0.72 },
    uLights: { value: 1.0 },
    uLed: { value: 1.0 },
    uMaterialIdx: { value: 0.0 },
    uShellOn: { value: 0.0 },
    uShellPct: { value: 0.5 },
    uCinemaDim: { value: 0.0 }
  };

  intScene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: INTERIOR_QUAD_VERTEX_SHADER,
      fragmentShader: INTERIOR_QUAD_FRAGMENT_SHADER,
      uniforms: intUniforms,
      depthTest: false,
      depthWrite: false
    })
  ));

  // =========================================================================
  // 4. NAVIGATION: 3D CITY/TOWER EXTERIOR <-> FULL 3D WALKABLE INTERIOR
  // =========================================================================
  function updateFloorRailUI(fl) {
    const spec = getFloorSpec(fl);
    const readout = document.getElementById('rail-floor-readout');
    const slider = document.getElementById('rail-floor-slider');
    const fType = document.getElementById('rail-floor-type');
    if (readout) readout.textContent = `FL ${String(spec.fl).padStart(2, '0')} / ${CLIENT_CONFIG.totalFloors}`;
    if (slider && parseInt(slider.value, 10) !== spec.fl) slider.value = spec.fl;
    if (fType) fType.textContent = spec.title;
  }

  function enterExterior() {
    state.mode = 'exterior';
    state.diving = false;
    state.corona8kOverlay = false;
    state.shellOn = false;
    state.measureOn = false;
    tower3D.active = true;
    interior3D.active = false;
    interior3DContainer.classList.remove('active');
    interiorWrap.classList.remove('active');

    calloutsLayer.style.display = 'block';
    const extEd = document.getElementById('exterior-editorial');
    const intHud = document.getElementById('interior-hud');
    const flRail = document.getElementById('floor-rail');
    const orbDock = document.getElementById('orbit-dock');
    const archBar = document.getElementById('arch-mode-bar');
    const shellBar = document.getElementById('room-shell-bar');

    extEd.style.opacity = '1'; extEd.style.pointerEvents = 'auto';
    if (flRail) { flRail.style.opacity = '1'; flRail.style.pointerEvents = 'auto'; }
    if (orbDock) { orbDock.style.opacity = '1'; orbDock.style.pointerEvents = 'auto'; }
    if (archBar) { archBar.style.opacity = '1'; archBar.style.pointerEvents = 'auto'; }
    if (shellBar) shellBar.style.display = 'none';
    intHud.style.opacity = '0';
    setTimeout(() => { if (state.mode === 'exterior') intHud.style.display = 'none'; }, 420);

    const deg = Math.round(tower3D.getOrbitDegrees());
    document.getElementById('telemetry-room').textContent = `3D CITY & TOWER ORBIT • ${String(deg).padStart(3, '0')}°`;
    document.getElementById('telemetry-location').textContent = `${CLIENT_CONFIG.location} • ${CLIENT_CONFIG.totalFloors} FLOORS`;
    syncAudio();
  }

  function enterWalkableInterior(roomKey = 'reception', floorNum = 40) {
    state.mode = 'interior';
    state.room = roomKey;
    state.diving = false;
    state.corona8kOverlay = false;
    state.shellOn = false;
    state.measureOn = false;
    state.measurePts = [];
    document.getElementById('room-shell-bar').style.display = 'none';
    intVfxCanvas.classList.remove('measure-mode');

    if (typeof floorNum === 'number') {
      state.activeFloor = Math.max(1, Math.min(CLIENT_CONFIG.totalFloors, Math.round(floorNum)));
      tower3D.selectedFloor = state.activeFloor;
    }

    tower3D.active = false;
    interior3D.active = true;
    interior3D.resize();
    interior3D.setViewFloor(state.activeFloor);
    interior3D.teleportToRoom(roomKey);
    interior3DContainer.classList.add('active');
    interiorWrap.classList.remove('active');

    hoverCard.classList.remove('visible');
    calloutsLayer.style.display = 'none';

    const extEd = document.getElementById('exterior-editorial');
    const intHud = document.getElementById('interior-hud');
    const flRail = document.getElementById('floor-rail');
    const orbDock = document.getElementById('orbit-dock');
    const archBar = document.getElementById('arch-mode-bar');

    extEd.style.opacity = '0'; extEd.style.pointerEvents = 'none';
    if (flRail) { flRail.style.opacity = '0'; flRail.style.pointerEvents = 'none'; }
    if (orbDock) { orbDock.style.opacity = '0'; orbDock.style.pointerEvents = 'none'; }
    if (archBar) { archBar.style.opacity = '0'; archBar.style.pointerEvents = 'none'; }

    intHud.style.display = 'block';
    requestAnimationFrame(() => { intHud.style.opacity = '1'; });

    const spec = getFloorSpec(state.activeFloor);
    const flStr = String(spec.fl).padStart(2, '0');
    document.getElementById('interior-floor-badge').textContent = `FL ${flStr} • +${spec.elev}M`;
    document.getElementById('radar-fl-lbl').textContent = `FL ${flStr}`;
    document.getElementById('telemetry-room').textContent = `FL ${flStr} • ${SCENES[roomKey].title}`;
    document.getElementById('telemetry-location').textContent = `ELEV +${spec.elev}M • ${SCENES[roomKey].location}`;
    document.getElementById('ctrl-fire-label').textContent = roomKey === 'cinema' ? 'Cinema 4K' : 'Fireplace';

    document.querySelectorAll('.room-tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === roomKey));
    document.querySelectorAll('.radar-room').forEach((r) => r.classList.toggle('active', r.dataset.rscene === roomKey));

    if (roomTextures[roomKey]) {
      intUniforms.uTexCurr.value = roomTextures[roomKey];
      intUniforms.uTexPrev.value = roomTextures[roomKey];
    }

    syncControlsUI();
    syncAudio();
  }

  function diveIntoFloor(floorNum, explicitTarget) {
    if (state.diving) return;
    const spec = getFloorSpec(floorNum);
    const targetRoom = explicitTarget || spec.target;
    state.diving = true;
    state.activeFloor = spec.fl;
    document.getElementById('orbit-auto')?.classList.remove('active');
    hoverCard.classList.remove('visible');

    showToast(`Flying Into Floor ${String(spec.fl).padStart(2, '0')} — Full 3D Walkable Tour`);
    tower3D.flyToFloor(spec.fl, () => {
      enterWalkableInterior(targetRoom, spec.fl);
    });
  }

  function syncControlsUI() {
    document.getElementById('ctrl-lights').classList.toggle('active', interior3D.mainLightsOn);
    document.getElementById('ctrl-led').classList.toggle('active', interior3D.coveLedsOn);
    const anyWater = Object.values(interior3D.faucets).some(Boolean);
    document.getElementById('ctrl-water').classList.toggle('water-active', anyWater);
    document.getElementById('ctrl-fridge').classList.toggle('cyan-active', interior3D.fridgeOpen);
    document.getElementById('ctrl-oven').classList.toggle('active', interior3D.ovenOn || interior3D.cooktopOn);
    const anyCab = Object.values(interior3D.cabinets).some(Boolean);
    document.getElementById('ctrl-cabinets').classList.toggle('active', anyCab);
    document.getElementById('ctrl-curtains').classList.toggle('active', interior3D.curtainsClosed);
    document.getElementById('ctrl-balcony').classList.toggle('cyan-active', interior3D.balconyDoorsOpen);
    const fireActive = state.room === 'cinema' ? interior3D.cinemaPlaying : (state.room === 'terrace' ? interior3D.terraceFireOn : interior3D.fireplaceOn);
    document.getElementById('ctrl-fire').classList.toggle('active', fireActive);

    document.getElementById('ctrl-corona8k').classList.toggle('active', state.corona8kOverlay && !state.shellOn);
    document.getElementById('ctrl-shell').classList.toggle('cyan-active', state.shellOn);
    document.getElementById('ctrl-measure').classList.toggle('cyan-active', state.measureOn);
    document.getElementById('ctrl-audio').classList.toggle('active', state.audioOn);
  }

  // =========================================================================
  // 5. MASTER 60-120 FPS ANIMATION LOOP
  // =========================================================================
  let lastTime = performance.now();
  let fpsFrames = 0, fpsAccum = 0;
  let draggingOrbitSlider = false;
  let lastRect = { dx: 0, dy: 0, dw: 1280, dh: 720, iw: 1344, ih: 756 };

  function getCompassDir(deg) {
    const dirs = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
    return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  }

  function getDrawRect(img, cw, ch) {
    const iw = (img && img.naturalWidth) || 1344;
    const ih = (img && img.naturalHeight) || 756;
    const scale = Math.max(cw / iw, ch / ih) * state.zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const maxOffX = Math.max(0, (dw - cw) * 0.5);
    const maxOffY = Math.max(0, (dh - ch) * 0.5);
    const dx = (cw - dw) * 0.5 - state.panX * maxOffX;
    const dy = (ch - dh) * 0.5 - state.panY * maxOffY;
    return { dx, dy, dw, dh, iw, ih };
  }

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const t = now * 0.001;

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.5) {
      const el = document.getElementById('telemetry-fps');
      if (el) el.textContent = `${Math.min(120, Math.max(30, Math.round(fpsFrames / fpsAccum)))} FPS`;
      fpsFrames = 0;
      fpsAccum = 0;
    }

    if (state.mode === 'exterior') {
      tower3D.update(dt, t, (fl) => getFloorSpec(fl).status);

      const deg = Math.round(tower3D.getOrbitDegrees()) % 360;
      const degRead = document.getElementById('orbit-deg-readout');
      const orbSlider = document.getElementById('orbit-slider');
      const telRoom = document.getElementById('telemetry-room');
      if (degRead) degRead.textContent = `${String(deg).padStart(3, '0')}° ${getCompassDir(deg)}`;
      if (orbSlider && !draggingOrbitSlider) orbSlider.value = deg.toFixed(1);
      if (telRoom) telRoom.textContent = `3D CITY & TOWER ORBIT • ${String(deg).padStart(3, '0')}°`;

      const callouts = tower3D.getProjectedCallouts();
      callouts.forEach((c) => {
        const el = calloutEls[c.id];
        if (!el) return;
        if (c.visible && !state.diving) {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.left = `${c.x.toFixed(1)}px`;
          el.style.top = `${c.y.toFixed(1)}px`;
          el.querySelector('.tower-callout-tag').textContent = c.label;
          el.onclick = (ev) => {
            ev.stopPropagation();
            tower3D.focusWaypoint(c.preset);
            document.getElementById('orbit-auto')?.classList.remove('active');
            showToast(`Camera Focused: ${c.label}`);
          };
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      });
      return;
    }

    // --- INTERIOR MODE ---
    if (!state.corona8kOverlay) {
      // Live First-Person 3D Walkable Corona-PBR Penthouse!
      interior3D.update(dt, t);
      if (waterPanner && audioCtx) {
        waterPanner.pan.setTargetAtTime(Math.sin(interior3D.yaw) * 0.7, audioCtx.currentTime, 0.08);
      }
      return;
    }

    // --- OPTIONAL CORONA 8K REFERENCE STILL / GPU SOBEL CAD OVERLAY ---
    const cw = shell.clientWidth || window.innerWidth;
    const ch = shell.clientHeight || window.innerHeight;
    state.panX += (state.targetPanX - state.panX) * 0.09;
    state.panY += (state.targetPanY - state.panY) * 0.09;
    state.zoom += (state.targetZoom - state.zoom) * 0.09;

    const img = roomImages[state.room];
    const rect = getDrawRect(img, cw, ch);
    lastRect = rect;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (intRenderer.domElement.width !== Math.round(cw * dpr) || intRenderer.domElement.height !== Math.round(ch * dpr)) {
      intRenderer.setSize(cw, ch, false);
    }

    intUniforms.uTexCurr.value = roomTextures[state.room] || roomTextures.kitchen;
    intUniforms.uTexPrev.value = intUniforms.uTexCurr.value;
    intUniforms.uResolution.value.set(cw, ch);
    intUniforms.uTexSize.value.set(rect.iw, rect.ih);
    intUniforms.uPan.value.set(state.panX, state.panY);
    intUniforms.uZoom.value = state.zoom;
    intUniforms.uTime.value = t;
    intUniforms.uTimeNorm.value = state.timeNorm;
    intUniforms.uLights.value = interior3D.mainLightsOn ? 1.0 : 0.0;
    intUniforms.uLed.value = interior3D.coveLedsOn ? 1.0 : 0.0;
    intUniforms.uMaterialIdx.value = state.materialIdx;
    intUniforms.uShellOn.value = state.shellOn ? 1.0 : 0.0;
    intUniforms.uShellPct.value = state.shellPct / 100;
    intRenderer.render(intScene, intCam);

    if (intVfxCanvas.width !== Math.round(cw * dpr) || intVfxCanvas.height !== Math.round(ch * dpr)) {
      intVfxCanvas.width = Math.round(cw * dpr);
      intVfxCanvas.height = Math.round(ch * dpr);
    }
    vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    vfxCtx.clearRect(0, 0, cw, ch);

    if (state.shellOn) {
      const splitX = (state.shellPct / 100) * cw;
      vfxCtx.save();
      vfxCtx.strokeStyle = '#00C8FF';
      vfxCtx.lineWidth = 2;
      vfxCtx.shadowColor = '#00C8FF';
      vfxCtx.shadowBlur = 14;
      vfxCtx.beginPath();
      vfxCtx.moveTo(splitX, 0);
      vfxCtx.lineTo(splitX, ch);
      vfxCtx.stroke();
      vfxCtx.restore();
    }

    if (state.measurePts.length > 0) {
      vfxCtx.save();
      const pts = state.measurePts.map((p) => ({ x: rect.dx + p.nx * rect.dw, y: rect.dy + p.ny * rect.dh }));
      vfxCtx.fillStyle = '#00C8FF';
      vfxCtx.strokeStyle = '#00C8FF';
      pts.forEach((p) => { vfxCtx.beginPath(); vfxCtx.arc(p.x, p.y, 5, 0, Math.PI * 2); vfxCtx.fill(); });
      if (pts.length === 2) {
        vfxCtx.lineWidth = 2;
        vfxCtx.setLineDash([6, 4]);
        vfxCtx.beginPath(); vfxCtx.moveTo(pts[0].x, pts[0].y); vfxCtx.lineTo(pts[1].x, pts[1].y); vfxCtx.stroke();
        vfxCtx.setLineDash([]);
        const distNorm = Math.hypot(state.measurePts[1].nx - state.measurePts[0].nx, (state.measurePts[1].ny - state.measurePts[0].ny) * 0.5625);
        const meters = (distNorm * 8.4).toFixed(2);
        const feet = (parseFloat(meters) * 3.28084).toFixed(1);
        const mx = (pts[0].x + pts[1].x) * 0.5, my = (pts[0].y + pts[1].y) * 0.5 - 14;
        vfxCtx.fillStyle = 'rgba(8, 12, 20, 0.90)';
        vfxCtx.fillRect(mx - 64, my - 13, 128, 22);
        vfxCtx.strokeRect(mx - 64, my - 13, 128, 22);
        vfxCtx.fillStyle = '#E0F7FF';
        vfxCtx.font = '600 11px "JetBrains Mono", monospace';
        vfxCtx.textAlign = 'center';
        vfxCtx.fillText(`${meters} m (${feet} ft)`, mx, my + 2);
      }
      vfxCtx.restore();
    }
  }

  // =========================================================================
  // 6. BIND ALL CONTROLS, APPLIANCE BUTTONS, ON-SCREEN WALK PAD & MODALS
  // =========================================================================
  // On-Screen Walk Pad (W/A/S/D hold buttons for touch & mouse walking!)
  document.querySelectorAll('.walk-key').forEach((btn) => {
    const dir = btn.dataset.wdir;
    const setPress = (on) => {
      btn.classList.toggle('pressed', on);
      if (dir === 'fwd') interior3D.joyVec.y = on ? 1 : 0;
      if (dir === 'back') interior3D.joyVec.y = on ? -1 : 0;
      if (dir === 'left') interior3D.joyVec.x = on ? -1 : 0;
      if (dir === 'right') interior3D.joyVec.x = on ? 1 : 0;
    };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (state.corona8kOverlay) setCoronaOverlay(false); setPress(true); });
    window.addEventListener('pointerup', () => setPress(false));
    btn.addEventListener('pointerleave', () => setPress(false));
  });

  // 8K Overlay Pan & Laser Measure events
  let ovDrag = false, ovSX = 0, ovSY = 0;
  intVfxCanvas.addEventListener('pointerdown', (e) => {
    if (!state.corona8kOverlay) return;
    if (state.measureOn) {
      const r = intVfxCanvas.getBoundingClientRect();
      const nx = (e.clientX - r.left - lastRect.dx) / lastRect.dw;
      const ny = (e.clientY - r.top - lastRect.dy) / lastRect.dh;
      if (state.measurePts.length >= 2) state.measurePts = [];
      state.measurePts.push({ nx, ny });
      return;
    }
    ovDrag = true; ovSX = e.clientX; ovSY = e.clientY;
  });
  window.addEventListener('pointerup', () => { ovDrag = false; });
  window.addEventListener('pointermove', (e) => {
    if (!state.corona8kOverlay || !ovDrag) return;
    const w = shell.clientWidth || 1, h = shell.clientHeight || 1;
    state.targetPanX = Math.max(-1, Math.min(1, state.targetPanX - ((e.clientX - ovSX) / w) * 2.2));
    state.targetPanY = Math.max(-1, Math.min(1, state.targetPanY - ((e.clientY - ovSY) / h) * 2.2));
    ovSX = e.clientX; ovSY = e.clientY;
  });

  function setCoronaOverlay(on, withCad = false) {
    state.corona8kOverlay = on;
    state.shellOn = on && withCad;
    interiorWrap.classList.toggle('active', on);
    document.getElementById('room-shell-bar').style.display = state.shellOn ? 'flex' : 'none';
    document.getElementById('walk-pad').style.display = on ? 'none' : 'grid';
    walkReticleEl.style.display = on ? 'none' : 'block';
    if (on) walkPromptEl.classList.remove('visible');
    syncControlsUI();
  }

  document.getElementById('ctrl-corona8k').addEventListener('click', () => {
    const next = !(state.corona8kOverlay && !state.shellOn);
    setCoronaOverlay(next, false);
    showToast(next ? 'Render preview (Click again to resume 3D Walk)' : 'Resumed Live First-Person 3D Walkable Tour');
  });

  document.getElementById('ctrl-shell').addEventListener('click', () => {
    const next = !state.shellOn;
    setCoronaOverlay(next, next);
    showToast(next ? 'GPU Sobel CAD Blueprint vs. Still Split Active' : 'Resumed Live 3D Walkable Tour');
  });
  document.getElementById('room-shell-slider').addEventListener('input', (e) => { state.shellPct = parseFloat(e.target.value); });

  document.getElementById('ctrl-measure').addEventListener('click', () => {
    state.measureOn = !state.measureOn;
    state.measurePts = [];
    if (state.measureOn && !state.corona8kOverlay) setCoronaOverlay(true, false);
    intVfxCanvas.classList.toggle('measure-mode', state.measureOn);
    syncControlsUI();
    showToast(state.measureOn ? 'Laser Measure Active: Click 2 points' : 'Laser Measure Closed');
  });

  // Interior Appliance, Water, Cabinet & Light Buttons (Always ensure we are in 3D Walkable View so user sees the 3D doors/water animate!)
  function ensure3DWalk() {
    if (state.corona8kOverlay) setCoronaOverlay(false, false);
  }

  document.getElementById('ctrl-lights').addEventListener('click', () => {
    ensure3DWalk();
    interior3D.setMainLights(!interior3D.mainLightsOn);
    syncControlsUI();
    showToast(interior3D.mainLightsOn ? 'Chandeliers & Ceiling Lights ON' : 'Main Ceiling Lights OFF');
  });

  document.getElementById('ctrl-led').addEventListener('click', () => {
    ensure3DWalk();
    interior3D.setCoveLeds(!interior3D.coveLedsOn);
    syncControlsUI();
    showToast(interior3D.coveLedsOn ? 'Recessed Cove & Under-Cabinet LEDs ON' : 'Concealed Cove LEDs OFF');
  });

  document.getElementById('ctrl-water').addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'kitchen' && state.room !== 'spa') {
      interior3D.teleportToRoom('kitchen');
    }
    interior3D.toggleAllRoomWater();
  });

  document.getElementById('ctrl-fridge').addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'kitchen') interior3D.teleportToRoom('kitchen');
    interior3D.toggleFridge();
  });

  document.getElementById('ctrl-oven').addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'kitchen') interior3D.teleportToRoom('kitchen');
    interior3D.cycleOven();
    if (interior3D.ovenOn && !interior3D.cooktopOn) interior3D.toggleCooktop();
    else if (!interior3D.ovenOn && interior3D.cooktopOn) interior3D.toggleCooktop();
  });

  document.getElementById('ctrl-cabinets').addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'kitchen' && state.room !== 'spa') interior3D.teleportToRoom('kitchen');
    interior3D.toggleAllCabinets();
  });

  document.getElementById('ctrl-curtains').addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'reception') interior3D.teleportToRoom('reception');
    interior3D.toggleCurtains();
  });

  document.getElementById('ctrl-balcony').addEventListener('click', () => {
    ensure3DWalk();
    interior3D.toggleBalconyDoors();
  });

  document.getElementById('ctrl-fire').addEventListener('click', () => {
    ensure3DWalk();
    if (state.room === 'cinema') {
      interior3D.toggleCinema();
    } else if (state.room === 'terrace') {
      interior3D.terraceFireOn = !interior3D.terraceFireOn;
      syncControlsUI();
      showToast(interior3D.terraceFireOn ? 'Sky Terrace Fire-Bowl Lit' : 'Fire-Bowl Extinguished');
    } else {
      interior3D.fireplaceOn = !interior3D.fireplaceOn;
      syncControlsUI();
      showToast(interior3D.fireplaceOn ? 'Travertine Linear Fireplace Lit' : 'Fireplace Extinguished');
    }
  });

  document.getElementById('ctrl-material').addEventListener('click', () => {
    state.materialIdx = (state.materialIdx + 1) % MATERIAL_NAMES.length;
    interior3D.cycleMaterialPalette(state.materialIdx);
    document.getElementById('material-name').textContent = MATERIAL_NAMES[state.materialIdx];
    showToast(`Corona PBR Material Finish: ${MATERIAL_NAMES[state.materialIdx]}`);
  });

  document.getElementById('ctrl-audio').addEventListener('click', () => {
    initAudio();
    state.audioOn = !state.audioOn;
    syncControlsUI();
    syncAudio();
    showToast(state.audioOn ? 'Spatial 3D Stereo Audio Active' : 'Audio Muted');
  });

  document.getElementById('ctrl-share').addEventListener('click', () => {
    const deg = Math.round(tower3D.getOrbitDegrees());
    const hash = `#/fl=${state.activeFloor}&room=${state.mode === 'exterior' ? 'exterior' : state.room}&t=${state.timeNorm.toFixed(2)}&orbit=${deg}`;
    copyText(`${window.location.origin}${window.location.pathname}${hash}`, `Deep link copied (FL ${state.activeFloor} • ${state.room})`);
  });

  document.getElementById('ctrl-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) shell.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });

  // Exterior 3D Architecture Modes & Full City Waypoints
  document.querySelectorAll('.arch-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.arch-mode-btn').forEach((b) => b.classList.remove('active', 'cyan-active'));
      const mode = btn.dataset.archmode;
      btn.classList.add(mode === 'xray' ? 'cyan-active' : 'active');
      tower3D.setArchMode(mode);
      const msgs = {
        redesigned: 'Corona PBR Tower + Full 3D Miami City Metropolis Active',
        xray: 'Structural Engineering X-Ray Active (Shear Core & Columns)',
        original: 'Pre-Critique Pancake Massing Shown for Comparison'
      };
      showToast(msgs[mode]);
    });
  });

  document.querySelectorAll('.waypoint-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      tower3D.focusWaypoint(btn.dataset.wp);
      document.getElementById('orbit-auto')?.classList.remove('active');
      if (btn.dataset.wp === 'cityview') {
        showToast('Full Miami Beach, Marina, Causeways & Downtown Skyline View');
      }
    });
  });

  function setTimeOfDay(norm) {
    state.timeNorm = Math.max(0, Math.min(1, norm));
    tower3D.setTimeOfDay(state.timeNorm);
    interior3D.setTimeOfDay(state.timeNorm);
    const mins = Math.round(7.5 * 60 + state.timeNorm * (13.5 * 60));
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const angle = Math.PI * (1 - state.timeNorm);
    const knob = document.getElementById('arc-knob');
    if (knob) {
      knob.setAttribute('cx', (106 + 88 * Math.cos(angle)).toFixed(1));
      knob.setAttribute('cy', (74 - 88 * Math.sin(angle)).toFixed(1));
    }
    const clk = document.getElementById('arc-clock');
    if (clk) clk.textContent = `${hh}:${mm}`;
    let phase = 'GOLDEN HOUR';
    if (state.timeNorm < 0.28) phase = 'MORNING';
    else if (state.timeNorm < 0.56) phase = 'DAYLIGHT';
    else if (state.timeNorm > 0.84) phase = 'NIGHT';
    const phEl = document.getElementById('arc-phase');
    if (phEl) phEl.textContent = phase;
    document.querySelectorAll('.ext-time-btn').forEach((b) => b.classList.toggle('active', Math.abs(parseFloat(b.dataset.t) - state.timeNorm) < 0.16));
  }

  const arcSvg = document.getElementById('time-arc-svg');
  let draggingArc = false;
  function updateArc(e) {
    const r = arcSvg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 212;
    const y = ((e.clientY - r.top) / r.height) * 86;
    setTimeOfDay(1 - Math.atan2(Math.max(0, 74 - y), x - 106) / Math.PI);
  }
  arcSvg.addEventListener('pointerdown', (e) => {
    if (e.target.dataset && e.target.dataset.t) { setTimeOfDay(parseFloat(e.target.dataset.t)); return; }
    draggingArc = true; updateArc(e);
  });
  window.addEventListener('pointermove', (e) => { if (draggingArc) updateArc(e); });
  window.addEventListener('pointerup', () => { draggingArc = false; });

  document.querySelectorAll('.ext-time-btn').forEach((b) => b.addEventListener('click', () => setTimeOfDay(parseFloat(b.dataset.t))));
  document.querySelectorAll('.weather-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.weather = b.dataset.w;
      tower3D.setWeather(state.weather);
      document.querySelectorAll('.weather-btn').forEach((x) => x.classList.toggle('active', x === b));
      if (state.weather === 'rain' && !state.audioOn) { initAudio(); state.audioOn = true; syncControlsUI(); }
      syncAudio();
      showToast(`Atmosphere: ${state.weather.toUpperCase()}`);
    });
  });

  document.querySelectorAll('.unit-filter-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.unitFilter = b.dataset.filter;
      tower3D.setUnitFilter(state.unitFilter);
      document.querySelectorAll('.unit-filter-btn').forEach((x) => x.classList.toggle('active', x === b));
      showToast(`3D Facade Filter: ${state.unitFilter} RESIDENCES`);
    });
  });

  const orbitSlider = document.getElementById('orbit-slider');
  orbitSlider.addEventListener('pointerdown', () => {
    draggingOrbitSlider = true;
    tower3D.autoOrbit = false;
    document.getElementById('orbit-auto')?.classList.remove('active');
  });
  window.addEventListener('pointerup', () => { draggingOrbitSlider = false; });
  orbitSlider.addEventListener('input', () => tower3D.setOrbitDegrees(parseFloat(orbitSlider.value)));
  document.getElementById('orbit-prev').addEventListener('click', () => { tower3D.autoOrbit = false; document.getElementById('orbit-auto')?.classList.remove('active'); tower3D.targetAzimuth -= 0.35; });
  document.getElementById('orbit-next').addEventListener('click', () => { tower3D.autoOrbit = false; document.getElementById('orbit-auto')?.classList.remove('active'); tower3D.targetAzimuth += 0.35; });
  document.getElementById('orbit-auto').addEventListener('click', () => {
    tower3D.autoOrbit = !tower3D.autoOrbit;
    document.getElementById('orbit-auto').classList.toggle('active', tower3D.autoOrbit);
    showToast(tower3D.autoOrbit ? '360° 3D City & Tower Auto-Orbit Active' : '3D Orbit Paused');
  });

  const railSlider = document.getElementById('rail-floor-slider');
  railSlider.addEventListener('input', () => {
    const fl = parseInt(railSlider.value, 10);
    state.activeFloor = fl;
    tower3D.selectedFloor = fl;
    tower3D.hoveredFloor = fl;
    updateFloorRailUI(fl);
  });
  railSlider.addEventListener('change', () => { tower3D.hoveredFloor = null; });
  document.getElementById('rail-enter-btn').addEventListener('click', () => diveIntoFloor(parseInt(railSlider.value, 10)));
  document.querySelectorAll('.floor-row').forEach((row) => {
    row.addEventListener('mouseenter', () => {
      document.querySelectorAll('.floor-row').forEach((r) => r.classList.remove('selected'));
      row.classList.add('selected');
      const fl = parseInt(row.dataset.fl, 10);
      state.activeFloor = fl;
      tower3D.selectedFloor = fl;
      updateFloorRailUI(fl);
    });
    row.addEventListener('click', () => diveIntoFloor(parseInt(row.dataset.fl, 10), row.dataset.target));
  });

  // Hero & Room Teleport Buttons
  document.getElementById('btn-step-inside').addEventListener('click', () => diveIntoFloor(state.activeFloor, 'reception'));
  document.getElementById('btn-jump-spa').addEventListener('click', () => diveIntoFloor(28, 'kitchen'));
  document.getElementById('btn-back-exterior').addEventListener('click', enterExterior);

  document.querySelectorAll('.room-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      ensure3DWalk();
      enterWalkableInterior(btn.dataset.scene, state.activeFloor);
    });
  });
  document.querySelectorAll('.radar-room').forEach((r) => {
    r.addEventListener('click', () => {
      ensure3DWalk();
      enterWalkableInterior(r.dataset.rscene, state.activeFloor);
    });
  });

  function toggleCleanHUD() { document.body.classList.toggle('clean-hud'); }
  document.getElementById('btn-clean-hud').addEventListener('click', toggleCleanHUD);
  document.getElementById('restore-hud-btn').addEventListener('click', toggleCleanHUD);

  const vidInput = document.getElementById('custom-video-input');
  const vidEl = document.getElementById('custom-video-layer');
  document.getElementById('btn-load-drone-vid').addEventListener('click', () => vidInput.click());
  vidInput.addEventListener('change', () => {
    if (vidInput.files && vidInput.files[0]) {
      vidEl.src = URL.createObjectURL(vidInput.files[0]);
      vidEl.style.display = 'block';
      showToast(`Custom Video Layer Active: ${vidInput.files[0].name}`);
    }
  });

  // Guided Cinematic Director Auto-Tour (Showcases Full City + Walkable Kitchen Appliances + Spa + Cinema!)
  let tourTimers = [];
  function stopAutoTour() {
    tourTimers.forEach(clearTimeout);
    tourTimers = [];
    state.autoTourOn = false;
    document.getElementById('btn-autotour').classList.remove('active');
  }
  document.getElementById('btn-autotour').addEventListener('click', () => {
    if (state.autoTourOn) { stopAutoTour(); showToast('Auto-Tour Paused'); return; }
    state.autoTourOn = true;
    document.getElementById('btn-autotour').classList.add('active');
    showToast('Cinematic Full-City & Walkable 3D Appliance Tour Started');
    enterExterior();
    tower3D.focusWaypoint('cityview');
    tourTimers.push(setTimeout(() => diveIntoFloor(28, 'kitchen'), 3400));
    tourTimers.push(setTimeout(() => { interior3D.toggleFaucet('kitchen'); interior3D.toggleFridge(); }, 5800));
    tourTimers.push(setTimeout(() => { interior3D.cycleOven(); interior3D.toggleCooktop(); interior3D.toggleAllCabinets(); }, 8500));
    tourTimers.push(setTimeout(() => { enterWalkableInterior('spa', 16); interior3D.toggleAllRoomWater(); }, 12000));
    tourTimers.push(setTimeout(() => { enterWalkableInterior('cinema', 33); interior3D.toggleCinema(); }, 15500));
    tourTimers.push(setTimeout(() => { stopAutoTour(); enterExterior(); tower3D.autoOrbit = true; }, 19800));
  });

  // Modals (Compare, ROI, Brochure, White-Label JSON)
  function renderCompare() {
    const a = getFloorSpec(parseInt(document.getElementById('cmp-a-in').value || '18', 10));
    const b = getFloorSpec(parseInt(document.getElementById('cmp-b-in').value || '40', 10));
    const fmt = (s) => `<strong>${s.title}</strong><br/><span class="mono" style="font-size:10px;color:#00C8FF;">${s.zone}</span><br/>Elevation: +${s.elev}m<br/>Area: ${s.sqm} SQM (${s.beds} Bed)`;
    document.getElementById('cmp-a-out').innerHTML = fmt(a);
    document.getElementById('cmp-b-out').innerHTML = fmt(b);
  }
  document.getElementById('btn-open-compare').addEventListener('click', () => { renderCompare(); document.getElementById('modal-compare').classList.add('open'); });
  document.getElementById('cmp-a-in').addEventListener('input', renderCompare);
  document.getElementById('cmp-b-in').addEventListener('input', renderCompare);
  document.getElementById('cmp-a-go').addEventListener('click', () => { document.getElementById('modal-compare').classList.remove('open'); diveIntoFloor(parseInt(document.getElementById('cmp-a-in').value, 10)); });
  document.getElementById('cmp-b-go').addEventListener('click', () => { document.getElementById('modal-compare').classList.remove('open'); diveIntoFloor(parseInt(document.getElementById('cmp-b-in').value, 10)); });

  function renderROI() {
    const fl = parseInt(document.getElementById('roi-fl').value || '40', 10);
    const dpPct = Math.max(10, Math.min(50, parseFloat(document.getElementById('roi-dp').value || '20')));
    const yrs = Math.max(1, Math.min(20, parseFloat(document.getElementById('roi-yrs').value || '8')));
    const s = getFloorSpec(fl);
    const dp = Math.round(s.price * (dpPct / 100));
    const monthly = Math.round((s.price - dp) / (yrs * 12));
    const annualRent = Math.round(s.price * (CLIENT_CONFIG.annualYieldPct / 100));
    document.getElementById('roi-title').textContent = `Floor ${String(s.fl).padStart(2, '0')} — ${s.title}`;
    document.getElementById('roi-summary').innerHTML = `
      <div><div class="mono" style="font-size:9px;color:var(--ink-muted);">UNIT PRICE</div><div class="serif" style="font-size:26px;">${CLIENT_CONFIG.currency}${s.price.toLocaleString()}</div></div>
      <div><div class="mono" style="font-size:9px;color:var(--ink-muted);">DOWN PAYMENT (${dpPct}%)</div><div class="serif" style="font-size:26px;color:#F59E0B;">${CLIENT_CONFIG.currency}${dp.toLocaleString()}</div></div>
      <div><div class="mono" style="font-size:9px;color:var(--ink-muted);">MONTHLY (${yrs} YRS)</div><div class="serif" style="font-size:26px;">${CLIENT_CONFIG.currency}${monthly.toLocaleString()}/mo</div></div>
      <div><div class="mono" style="font-size:9px;color:var(--ink-muted);">EST. ANNUAL RENT (${CLIENT_CONFIG.annualYieldPct}%)</div><div class="serif" style="font-size:26px;color:#34D399;">${CLIENT_CONFIG.currency}${annualRent.toLocaleString()}/yr</div></div>
    `;
  }
  document.getElementById('btn-open-roi').addEventListener('click', () => { document.getElementById('roi-fl').value = state.activeFloor; renderROI(); document.getElementById('modal-roi').classList.add('open'); });
  ['roi-fl', 'roi-dp', 'roi-yrs'].forEach((id) => document.getElementById(id).addEventListener('input', renderROI));

  document.getElementById('btn-download-brochure').addEventListener('click', () => {
    const s = getFloorSpec(state.activeFloor);
    const docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${CLIENT_CONFIG.brandName} — Floor ${s.fl} Architectural Dossier</title><style>body{font-family:Georgia,serif;background:#07090F;color:#F5F1EA;padding:52px;max-width:800px;margin:auto;}h1{font-size:38px;font-weight:400;margin:10px 0;}.tag{font-family:monospace;color:#F59E0B;letter-spacing:2px;font-size:12px;}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:28px 0;border-top:1px solid #2A3040;padding-top:22px;}</style></head><body><div class="tag">${CLIENT_CONFIG.brandName.toUpperCase()} • ${CLIENT_CONFIG.location} • ${s.zone}</div><h1>Floor ${String(s.fl).padStart(2, '0')} — ${s.title}</h1><p>${s.feature}</p><div class="grid"><div><strong>Area:</strong> ${s.sqm} SQM</div><div><strong>Bedrooms:</strong> ${s.beds} Bed</div><div><strong>Elevation:</strong> +${s.elev} Meters</div><div><strong>Status:</strong> ${s.status}</div><div><strong>Estimated Price:</strong> ${CLIENT_CONFIG.currency}${s.price.toLocaleString()}</div><div><strong>Projected Annual Yield:</strong> ${CLIENT_CONFIG.annualYieldPct}%</div></div></body></html>`;
    const blob = new Blob([docHtml], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `design-view-floor-${s.fl}-dossier.html`;
    a.click();
    showToast(`Architectural Dossier Downloaded (FL ${s.fl})`);
  });

  document.getElementById('btn-open-config').addEventListener('click', () => {
    document.getElementById('config-json-area').value = JSON.stringify(CLIENT_CONFIG, null, 2);
    document.getElementById('modal-config').classList.add('open');
  });
  document.getElementById('btn-apply-config').addEventListener('click', () => {
    try {
      const parsed = JSON.parse(document.getElementById('config-json-area').value);
      CLIENT_CONFIG = { ...CLIENT_CONFIG, ...parsed };
      document.getElementById('brand-title-el').textContent = CLIENT_CONFIG.brandName;
      document.getElementById('telemetry-location').textContent = `${CLIENT_CONFIG.location} • ${CLIENT_CONFIG.totalFloors} FLOORS`;
      updateFloorRailUI(state.activeFloor);
      document.getElementById('modal-config').classList.remove('open');
      showToast(`Studio Config Applied: ${CLIENT_CONFIG.brandName}`);
    } catch (_) {
      showToast('Invalid JSON syntax');
    }
  });
  document.getElementById('btn-copy-config').addEventListener('click', () => copyText(document.getElementById('config-json-area').value, 'Client Config JSON copied'));
  document.querySelectorAll('.modal-close').forEach((btn) => btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.remove('open')));

  // =========================================================================
  // 7. EDITORIAL SECTIONS, @WEBLOVED KINETIC ROWS & MAGNETIC CURSOR
  // =========================================================================
  function bindSplitWipe(frameId, maskId, handleId) {
    const frame = document.getElementById(frameId);
    const mask = document.getElementById(maskId);
    const handle = document.getElementById(handleId);
    if (!frame || !mask || !handle) return;
    let active = false;
    const update = (cx) => {
      const r = frame.getBoundingClientRect();
      const pct = Math.max(3, Math.min(97, ((cx - r.left) / r.width) * 100));
      mask.style.width = `${pct}%`;
      handle.style.left = `${pct}%`;
    };
    frame.addEventListener('pointerdown', (e) => { active = true; update(e.clientX); });
    window.addEventListener('pointermove', (e) => { if (active) update(e.clientX); });
    window.addEventListener('pointerup', () => { active = false; });
  }
  bindSplitWipe('critique-split-frame', 'critique-split-mask', 'critique-split-handle');
  bindSplitWipe('split-frame', 'split-mask', 'split-handle');

  document.querySelectorAll('.critique-item').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.critique-item').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      const wp = card.dataset.wp;
      const room = card.dataset.jumpRoom;
      shell.scrollIntoView({ behavior: 'smooth' });
      if (room) {
        setTimeout(() => enterWalkableInterior(room, parseInt(card.dataset.jumpFl || '28', 10)), 420);
      } else if (wp) {
        enterExterior();
        tower3D.setArchMode('redesigned');
        document.querySelectorAll('.arch-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.archmode === 'redesigned'));
        setTimeout(() => {
          tower3D.focusWaypoint(wp);
          document.getElementById('orbit-auto')?.classList.remove('active');
        }, 350);
      }
    });
  });

  const floatPreview = document.getElementById('kinetic-preview-float');
  const floatImg = document.getElementById('kinetic-preview-img');
  let floatX = 0, floatY = 0, targetFloatX = 0, targetFloatY = 0;

  document.querySelectorAll('.kinetic-row').forEach((row) => {
    row.addEventListener('mouseenter', () => {
      if (floatImg && row.dataset.img) floatImg.src = row.dataset.img;
      floatPreview?.classList.add('visible');
    });
    row.addEventListener('mouseleave', () => floatPreview?.classList.remove('visible'));
    row.addEventListener('click', () => {
      floatPreview?.classList.remove('visible');
      shell.scrollIntoView({ behavior: 'smooth' });
      const sc = row.dataset.jumpScene;
      const fl = parseInt(row.dataset.jumpFl || '40', 10);
      setTimeout(() => enterWalkableInterior(sc, fl), 320);
    });
  });

  const cursorEl = document.getElementById('arch-cursor');
  let curX = -100, curY = -100, tCurX = -100, tCurY = -100;
  window.addEventListener('pointermove', (e) => {
    tCurX = e.clientX;
    tCurY = e.clientY;
    targetFloatX = e.clientX + 190;
    targetFloatY = e.clientY - 20;
    if (cursorEl && cursorEl.style.opacity !== '1') cursorEl.style.opacity = '1';
  });
  window.addEventListener('scroll', () => {
    if (cursorEl && cursorEl.classList.contains('expanded')) {
      cursorEl.classList.remove('expanded');
      cursorEl.textContent = '';
    }
    floatPreview?.classList.remove('visible');
  }, { passive: true });

  document.querySelectorAll('[data-cursor]').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      if (!cursorEl) return;
      cursorEl.classList.add('expanded');
      cursorEl.textContent = el.dataset.cursor;
    });
    el.addEventListener('mouseleave', () => {
      if (!cursorEl) return;
      cursorEl.classList.remove('expanded');
      cursorEl.textContent = '';
    });
  });

  function updateCursorLoop() {
    requestAnimationFrame(updateCursorLoop);
    curX += (tCurX - curX) * 0.22;
    curY += (tCurY - curY) * 0.22;
    if (cursorEl) cursorEl.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;
    if (floatPreview && floatPreview.classList.contains('visible')) {
      floatX += (targetFloatX - floatX) * 0.14;
      floatY += (targetFloatY - floatY) * 0.14;
      floatPreview.style.left = `${Math.min(window.innerWidth - 200, floatX).toFixed(1)}px`;
      floatPreview.style.top = `${floatY.toFixed(1)}px`;
    }
  }
  updateCursorLoop();

  // Global Keyboard Shortcuts (H = Clean HUD, Esc = Return to 3D City Exterior)
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === 'h') { toggleCleanHUD(); return; }
    if (state.mode === 'exterior') {
      if (k === 'arrowleft' || k === 'a') { tower3D.autoOrbit = false; tower3D.targetAzimuth -= 0.25; }
      if (k === 'arrowright' || k === 'd') { tower3D.autoOrbit = false; tower3D.targetAzimuth += 0.25; }
      if (k === 'arrowup' || k === 'w') { state.activeFloor = Math.min(CLIENT_CONFIG.totalFloors, state.activeFloor + 1); tower3D.selectedFloor = state.activeFloor; updateFloorRailUI(state.activeFloor); }
      if (k === 'arrowdown' || k === 's') { state.activeFloor = Math.max(1, state.activeFloor - 1); tower3D.selectedFloor = state.activeFloor; updateFloorRailUI(state.activeFloor); }
      if (k === 'enter') diveIntoFloor(state.activeFloor);
    } else if (k === 'escape') {
      if (state.corona8kOverlay) setCoronaOverlay(false, false);
      else enterExterior();
    }
  });

  if (window.Lenis) {
    const lenis = new window.Lenis({ duration: 1.15, smoothWheel: true });
    function lenisRaf(time) { lenis.raf(time); requestAnimationFrame(lenisRaf); }
    requestAnimationFrame(lenisRaf);
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) entry.target.classList.add('in-view'); });
  }, { threshold: 0.14 });
  document.querySelectorAll('.reveal-up').forEach((el) => io.observe(el));

  function restoreDeepLink() {
    const h = window.location.hash || '';
    if (!h.includes('room=')) return;
    const params = new URLSearchParams(h.replace(/^#\/?/, ''));
    const fl = parseInt(params.get('fl') || '40', 10);
    const room = params.get('room') || 'exterior';
    const tn = parseFloat(params.get('t') || '0.72');
    const orb = parseFloat(params.get('orbit') || '31');
    if (!isNaN(orb)) tower3D.setOrbitDegrees(orb);
    if (Number.isFinite(tn) && tn !== state.timeNorm) setTimeOfDay(tn);
    if (room === 'exterior') enterExterior();
    else if (Object.hasOwn(SCENES,room) && Number.isFinite(fl)) enterWalkableInterior(room, fl);
  }

  setTimeOfDay(0.72);
  updateFloorRailUI(40);
  syncControlsUI();
  window.addEventListener('hashchange',restoreDeepLink);
  restoreDeepLink();
  requestAnimationFrame(animate);
})();



