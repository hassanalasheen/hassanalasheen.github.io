import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
// ============================================================================
// DESIGN VIEW — FULL FIRST-PERSON 3D WALKABLE CORONA-PBR PENTHOUSE ENGINE
// Seamless 5-Room Walkable Residence (Reception, Chef's Kitchen, Sky Terrace,
// Monolithic Spa, & 4K Home Cinema) with Corona-Generated Stone/Oak PBR Maps,
// 360° Corona Miami Ocean & Full City Skyline Horizon, UnrealBloom Cove GI,
// & Walk-By Articulated 3D Faucets, French-Door Fridge, Double Ovens,
// Induction Cooktop, Fluted-Oak Cabinets, Drawers, Smart Light Switches & Doors
// ============================================================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  createCoronaHDRIEnvironment,
  createFlutedWoodNormalMap,
  createStoneMicroNormalMap,
  createSoftShadowDecalTexture
} from './pbr-textures.js';

export class WalkablePenthouseEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.active = false;
    this.eyeHeight = 1.64;

    // Player First-Person Position & Smooth Walk/Look Targets
    // Floorplan coordinates (in meters):
    //   Reception:   x [-6.2 .. +1.2], z [-3.6 .. +3.8]
    //   Kitchen:     x [+1.2 .. +8.4], z [-3.6 .. +3.8]
    //   Sky Terrace: x [-6.2 .. +8.4], z [-7.2 .. -3.6] (through sliding glass at z = -3.6!)
    //   Cinema:      x [-6.2 .. +1.0], z [+3.8 .. +9.2] (through doorway at x = -2.4, z = +3.8)
    //   Spa Suite:   x [+1.4 .. +8.4], z [+3.8 .. +9.2] (through doorway at x = +4.8, z = +3.8)
    this.pos = new THREE.Vector3(-2.2, this.eyeHeight, 1.4);
    this.targetPos = this.pos.clone();
    this.yaw = 0.15;        // 0 = looking -Z (toward Oceanfront Glass & Sky Terrace)
    this.targetYaw = 0.15;
    this.pitch = -0.03;
    this.targetPitch = -0.03;

    this.keys = { w: false, a: false, s: false, d: false, up: false, down: false, left: false, right: false, shift: false };
    this.joyVec = { x: 0, y: 0 }; // Mobile / On-Screen Walk Pad

    // Master Interactive States
    this.timeNorm = 0.72;
    this.mainLightsOn = true;
    this.coveLedsOn = true;
    this.curtainsClosed = false;
    this.curtainProgress = 0;
    this.balconyDoorsOpen = false;
    this.balconyProgress = 0;
    this.fireplaceOn = true;
    this.terraceFireOn = true;
    this.cinemaPlaying = false;
    this.materialIdx = 0;

    // Individual Walk-By Appliance & Fixture States
    this.faucets = {
      kitchen: false,
      spaLeft: false,
      spaRight: false,
      shower: false
    };
    this.fridgeOpen = false;
    this.fridgeAnim = 0;
    this.ovenOn = false;
    this.ovenDoorOpen = false;
    this.ovenAnim = 0;
    this.cooktopOn = false;
    this.cabinets = {
      u1: false, u2: false, u3: false, u4: false,
      pantry: false,
      d1: false, d2: false,
      spaDrawer: false
    };
    this.cabAnims = { u1: 0, u2: 0, u3: 0, u4: 0, pantry: 0, d1: 0, d2: 0, spaDrawer: 0 };

    this.interactables = []; // { id, label, actionLabel, meshList, worldPos, triggerDistance, onInteract }
    this.hoveredInteractable = null;
    this.nearbyInteractable = null;

    this.mainLightList = [];
    this.coveMatList = [];
    this.coveLightList = [];
    this.colliders = []; // 2D AABB boxes { minX, maxX, minZ, maxZ, blockingFn? }

    this._initThree();
    this._loadCoronaMaterials();
    this._buildExteriorCoronaPanorama();
    this._buildArchitectureShell();
    this._buildReceptionFurniture();
    this._buildInteractiveChefKitchen();
    this._buildSkyTerrace();
    this._buildMonolithicSpa();
    this._buildPrivateHomeCinema();
    this._buildFloorWalkCursor();
    this._bindEvents();
  }

  _initThree() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, w / Math.max(1, h), 0.12, 300);
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener("wheel", event => {
      if (!this.active) return;
      event.preventDefault();
      this.camera.fov=THREE.MathUtils.clamp(this.camera.fov+event.deltaY*.035,30,78);
      this.camera.updateProjectionMatrix();
    },{passive:false});

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.58, 0.84);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.edgePass = new ShaderPass(FXAAShader);
    this.edgePass.uniforms.resolution.value.set(1/(w*dpr),1/(h*dpr));
    this.composer.addPass(this.edgePass);

    this.envTex = createCoronaHDRIEnvironment(this.renderer, this.timeNorm);
    this.scene.environment = this.envTex;

    // Global Illumination Base + Dramatic Corona Chiaroscuro Sunset Sun Shafts through Oceanfront Windows
    this.hemiLight = new THREE.HemisphereLight(0xFFF3E2, 0x2B2118, 0.42);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xFFB35C, 3.1);
    this.sunLight.position.set(14, 12, -26); // Shining in from Oceanfront (-Z) & Sunset!
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    this.sunLight.shadow.camera.left = -14;
    this.sunLight.shadow.camera.right = 14;
    this.sunLight.shadow.camera.top = 12;
    this.sunLight.shadow.camera.bottom = -6;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(0, 0);
  }

  _loadCoronaMaterials() {
    const loader = new THREE.TextureLoader();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    // 1. Corona 8K Vein-Cut Roman Travertine PBR
    this.travTex = loader.load('assets/corona-travertine.jpg');
    this.travTex.wrapS = THREE.MirroredRepeatWrapping;
    this.travTex.wrapT = THREE.MirroredRepeatWrapping;
    this.travTex.repeat.set(2, 1.5);
    this.travTex.anisotropy = maxAniso;
    this.travTex.colorSpace = THREE.SRGBColorSpace;

    this.travFloorTex = loader.load('assets/corona-travertine.jpg');
    this.travFloorTex.wrapS = this.travFloorTex.wrapT = THREE.MirroredRepeatWrapping;
    this.travFloorTex.anisotropy = maxAniso;
    this.travFloorTex.colorSpace = THREE.SRGBColorSpace;
    this.travFloorTex.repeat.set(5, 5);


    // 2. Corona 8K Wide-Plank European White Oak PBR
    this.oakFloorTex = loader.load('assets/corona-oak-plank.jpg');
    this.oakFloorTex.wrapS = THREE.MirroredRepeatWrapping;
    this.oakFloorTex.wrapT = THREE.MirroredRepeatWrapping;
    this.oakFloorTex.repeat.set(5.5, 5.5);
    this.oakFloorTex.anisotropy = maxAniso;
    this.oakFloorTex.colorSpace = THREE.SRGBColorSpace;

    this.oakMillworkTex = loader.load('assets/corona-oak-plank.jpg');
    this.oakMillworkTex.wrapS = THREE.MirroredRepeatWrapping;
    this.oakMillworkTex.wrapT = THREE.MirroredRepeatWrapping;
    this.oakMillworkTex.repeat.set(1.4, 2.2);
    this.oakMillworkTex.rotation = Math.PI / 2;
    this.oakMillworkTex.colorSpace = THREE.SRGBColorSpace;

    this.flutedNormal = createFlutedWoodNormalMap(44);
    this.stoneNormal = createStoneMicroNormalMap();
    this.shadowDecalTex = createSoftShadowDecalTexture();

    // Core Architectural Materials
    this.mats = {
      oakFloor: new THREE.MeshPhysicalMaterial({
        map: this.oakFloorTex,
        color: 0xF5EDE2,
        roughness: 0.34,
        metalness: 0.02,
        clearcoat: 0.22,
        clearcoatRoughness: 0.35,
        envMapIntensity: 1.05
      }),
      travertine: new THREE.MeshPhysicalMaterial({
        map: this.travTex,
        normalMap: this.stoneNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        color: 0xF7F1E6,
        roughness: 0.36,
        metalness: 0.03,
        clearcoat: 0.16,
        clearcoatRoughness: 0.32,
        envMapIntensity: 1.15
      }),
      travertineFloor: new THREE.MeshPhysicalMaterial({
        map: this.travFloorTex,
        normalMap: this.stoneNormal,
        normalScale: new THREE.Vector2(0.25, 0.25),
        color: 0xEFE7DA,
        roughness: 0.40,
        clearcoat: 0.12,
        envMapIntensity: 1.0
      }),
      flutedOak: new THREE.MeshPhysicalMaterial({
        map: this.oakMillworkTex,
        normalMap: this.flutedNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: 0xCFA87C,
        roughness: 0.44,
        metalness: 0.04,
        envMapIntensity: 0.9
      }),
      flutedWalnut: new THREE.MeshPhysicalMaterial({
        map: this.oakMillworkTex,
        normalMap: this.flutedNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        color: 0x5E412B,
        roughness: 0.46,
        metalness: 0.05,
        envMapIntensity: 0.85
      }),
      plasterWall: new THREE.MeshStandardMaterial({
        color: 0xF3EFE8,
        roughness: 0.82,
        metalness: 0.01
      }),
      brushedBrass: new THREE.MeshPhysicalMaterial({
        color: 0xD9AC5F,
        roughness: 0.20,
        metalness: 0.92,
        clearcoat: 0.55,
        envMapIntensity: 1.85
      }),
      darkBronze: new THREE.MeshPhysicalMaterial({
        color: 0x26201B,
        roughness: 0.26,
        metalness: 0.84,
        envMapIntensity: 1.4
      }),
      stainlessSteel: new THREE.MeshPhysicalMaterial({
        color: 0xD8DDE3,
        roughness: 0.18,
        metalness: 0.92,
        clearcoat: 0.35,
        envMapIntensity: 1.9
      }),
      smokedGlass: new THREE.MeshPhysicalMaterial({
        color: 0x16181D,
        transparent: true,
        opacity: 0.68,
        roughness: 0.06,
        metalness: 0.18,
        clearcoat: 1.0,
        envMapIntensity: 2.2
      }),
      clearGlass: new THREE.MeshPhysicalMaterial({
        color: 0xE6F6FF,
        transparent: true,
        opacity: 0.24,
        roughness: 0.04,
        metalness: 0.1,
        clearcoat: 1.0,
        envMapIntensity: 2.3
      }),
      boucleCream: new THREE.MeshStandardMaterial({
        color: 0xEDE5D8,
        roughness: 0.92,
        bumpMap: this.stoneNormal,
        bumpScale: 0.015
      }),
      cognacLeather: new THREE.MeshPhysicalMaterial({
        color: 0x783F1D,
        roughness: 0.36,
        clearcoat: 0.28,
        envMapIntensity: 1.25
      }),
      waterStream: new THREE.MeshPhysicalMaterial({
        color: 0xD6F5FF,
        transparent: true,
        opacity: 0.78,
        roughness: 0.02,
        metalness: 0.08,
        clearcoat: 1.0,
        emissive: new THREE.Color(0x55C8FF),
        emissiveIntensity: 0.25,
        envMapIntensity: 2.4
      })
    };
  }

  _makeCoveMat(intensity = 1.65) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xFFD591).multiplyScalar(intensity) });
    this.coveMatList.push({ mat: m, baseColor: new THREE.Color(0xFFD591), intensity });
    return m;
  }

  _addShadowDecal(x, z, w, d, y = 0.004) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.shadowDecalTex, transparent: true, depthWrite: false, opacity: 0.75 })
    );
    decal.position.set(x, y, z);
    this.scene.add(decal);
  }

  _registerInteractable(spec) {
    // spec: { id, title, actionText, meshes, pos: Vector3, radius, onInteract }
    spec.meshes.forEach((m) => {
      m.userData.interactId = spec.id;
    });
    this.interactables.push(spec);
  }

  _buildExteriorCoronaPanorama() {
    // 360° Photorealistic Corona Horizon Surround:
    // Front/East (-Z, +X): Miami Beach Oceanfront Coastline & Turquoise Surf (corona-horizon-pano.jpg)
    // West/North (-X, +Z): Full Miami Downtown, Brickell, Marina & Causeway Skyline (corona-city-skyline.jpg)
    const loader = new THREE.TextureLoader();
    const oceanPano = loader.load('assets/corona-horizon-pano.jpg');
    oceanPano.colorSpace = THREE.SRGBColorSpace;

    const cityPano = loader.load('assets/corona-city-skyline.jpg');
    cityPano.colorSpace = THREE.SRGBColorSpace;

    this.oceanCycloMat = new THREE.MeshBasicMaterial({ map: oceanPano, side: THREE.BackSide, depthWrite: false });
    const oceanArc = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 72, 54, 48, 1, true, -Math.PI * 0.15, Math.PI * 1.25),
      this.oceanCycloMat
    );
    oceanArc.position.set(0, 6, 0);
    this.scene.add(oceanArc);

    this.cityCycloMat = new THREE.MeshBasicMaterial({ map: cityPano, side: THREE.BackSide, depthWrite: false });
    const cityArc = new THREE.Mesh(
      new THREE.CylinderGeometry(71.5, 71.5, 54, 48, 1, true, Math.PI * 1.08, Math.PI * 0.80),
      this.cityCycloMat
    );
    cityArc.position.set(0, 6, 0);
    this.scene.add(cityArc);
    this.setViewFloor = floor => {
      const elevation = (Math.max(1, Math.min(40, floor))-1)/39;
      oceanArc.position.y = cityArc.position.y = 15 - elevation*14;
    };

    // Upper sky dome above cyclorama
    this.upperSkyMat = new THREE.MeshBasicMaterial({ color: 0x3D5885, side: THREE.BackSide, depthWrite: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(85, 24, 16), this.upperSkyMat);
    this.scene.add(dome);

    // Shimmering Ocean Plane far below balcony (+125m drop feel!)
    this.belowOceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x0E6B78,
      roughness: 0.16,
      metalness: 0.35,
      envMapIntensity: 1.8
    });
    const belowWater = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), this.belowOceanMat);
    belowWater.position.set(0, -19.5, -55);
    this.scene.add(belowWater);
  }

  _buildArchitectureShell() {
    const H = 3.55; // Luxury 3.55m ceiling height
    this.ceilH = H;
    this.floorMeshes = [];

    // 1. FLOORS: Wide-Plank European Oak (Reception + Kitchen), Travertine (Terrace + Spa), Plush Carpet (Cinema)
    const mainOakFloor = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 7.6).rotateX(-Math.PI / 2), this.mats.oakFloor);
    mainOakFloor.position.set(1.1, 0, 0.1);
    mainOakFloor.receiveShadow = true;
    this.scene.add(mainOakFloor);
    this.floorMeshes.push(mainOakFloor);

    const terraceFloor = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 3.8).rotateX(-Math.PI / 2), this.mats.travertineFloor);
    terraceFloor.position.set(1.1, -0.02, -5.4);
    terraceFloor.receiveShadow = true;
    this.scene.add(terraceFloor);
    this.floorMeshes.push(terraceFloor);

    const spaFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 5.4).rotateX(-Math.PI / 2), this.mats.travertineFloor);
    spaFloor.position.set(4.9, 0.002, 6.5);
    spaFloor.receiveShadow = true;
    this.scene.add(spaFloor);
    this.floorMeshes.push(spaFloor);

    const carpetMat = new THREE.MeshStandardMaterial({ color: 0x5C4E42, roughness: 0.95, bumpMap: this.stoneNormal, bumpScale: 0.02 });
    const cinemaFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 5.4).rotateX(-Math.PI / 2), carpetMat);
    cinemaFloor.position.set(-2.55, 0.002, 6.5);
    cinemaFloor.receiveShadow = true;
    this.scene.add(cinemaFloor);
    this.floorMeshes.push(cinemaFloor);

    // 2. CEILING & RECESSED COFFERED LED COVES
    const ceilMain = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.24, 17.2), this.mats.plasterWall);
    ceilMain.position.set(1.1, H + 0.12, 1.0);
    this.scene.add(ceilMain);

    // Coffered glowing LED cove frames in Reception, Kitchen, Terrace, Spa, Cinema
    const coveZones = [
      { x: -2.5, z: 0.1, w: 5.6, d: 5.4 }, // Reception tray cove
      { x: 4.8,  z: 0.1, w: 5.4, d: 5.4 }, // Kitchen tray cove
      { x: 1.1,  z: -5.2, w: 12.6, d: 2.4 }, // Terrace overhang cove
      { x: 4.9,  z: 6.5, w: 5.4, d: 3.8 }, // Spa ceiling cove
      { x: -2.5, z: 6.5, w: 5.6, d: 3.8 }  // Cinema coffered cove
    ];
    const coveMat = this._makeCoveMat(1.7);
    coveZones.forEach((cz) => {
      const stripF = new THREE.Mesh(new THREE.BoxGeometry(cz.w, 0.04, 0.06), coveMat);
      stripF.position.set(cz.x, H - 0.04, cz.z - cz.d * 0.5);
      const stripB = stripF.clone();
      stripB.position.z = cz.z + cz.d * 0.5;
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, cz.d), coveMat);
      stripL.position.set(cz.x - cz.w * 0.5, H - 0.04, cz.z);
      const stripR = stripL.clone();
      stripR.position.x = cz.x + cz.w * 0.5;
      this.scene.add(stripF, stripB, stripL, stripR);
    });
    // Consolidated high-efficiency cove fill light for 60+ FPS WebGL performance
    const masterCoveFill = new THREE.PointLight(0xFFBE6B, 1.35, 16);
    masterCoveFill.position.set(1.2, H - 0.45, 0.5);
    this.scene.add(masterCoveFill);
    this.coveLightList.push({ light: masterCoveFill, base: 1.35 });

    // Solid Exterior & Perimeter Walls (Closing West Reception Wall & South Back Wall cleanly!)
    const westRecWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, H, 7.6), this.mats.plasterWall);
    westRecWall.position.set(-6.22, H * 0.5, 0.1);
    westRecWall.receiveShadow = true;
    this.scene.add(westRecWall);

    // West Cinema Wall surrounding the panoramic city window (z = 3.8..9.2, window opening z = 4.7..8.3)
    const cinWallTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 5.4), this.mats.flutedWalnut);
    cinWallTop.position.set(-6.18, H - 0.36, 6.5);
    const cinWallBot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 5.4), this.mats.flutedWalnut);
    cinWallBot.position.set(-6.18, 0.16, 6.5);
    const cinWallPillar1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 0.9), this.mats.flutedWalnut);
    cinWallPillar1.position.set(-6.18, H * 0.5, 4.25);
    const cinWallPillar2 = cinWallPillar1.clone();
    cinWallPillar2.position.z = 8.75;
    this.scene.add(cinWallTop, cinWallBot, cinWallPillar1, cinWallPillar2);

    // East Spa Solid Travertine Wall (x = 8.42, z = 3.8..9.2)
    const eastSpaWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 5.4), this.mats.travertine);
    eastSpaWall.position.set(8.42, H * 0.5, 6.5);
    this.scene.add(eastSpaWall);

    // Cinema & Spa Partition Wall (x = 1.2, z = 3.8..9.2)
    const midBackPart = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 5.4), this.mats.plasterWall);
    midBackPart.position.set(1.2, H * 0.5, 6.5);
    this.scene.add(midBackPart);

    // 3. ARCHITECTURAL WALLS, DOORWAYS & PANORAMIC BRONZE GLAZING
    // Outer room boundary colliders
    this.colliders.push(
      { minX: -6.5, maxX: -6.1, minZ: -7.4, maxZ: 9.4 }, // Far West Exterior Wall
      { minX: 8.3,  maxX: 8.7,  minZ: -3.7, maxZ: 9.4 }, // Far East Kitchen/Spa Wall
      { minX: -6.4, maxX: 8.6,  minZ: -7.35, maxZ: -7.05 }, // Sky Terrace Glass Railing!
      { minX: -6.4, maxX: 8.6,  minZ: 9.1,  maxZ: 9.5 },  // Far South Cinema/Spa Back Wall
      { minX: 1.05, maxX: 1.35, minZ: 3.7,  maxZ: 9.3 }   // Partition between Cinema & Spa
    );

    // Mid Partition Wall (z = +3.8) separating Reception/Kitchen from Cinema & Spa, with 2 wide 1.8m portals!
    // Portal 1 (to Cinema): x in [-3.3 .. -1.5]
    // Portal 2 (to Spa):    x in [+4.0 .. +5.8]
    const wallSegs = [
      { x1: -6.3, x2: -3.3 },
      { x1: -1.5, x2: 4.0 },
      { x1: 5.8,  x2: 8.5 }
    ];
    wallSegs.forEach((s) => {
      const sw = s.x2 - s.x1;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sw, H, 0.24), this.mats.plasterWall);
      wall.position.set((s.x1 + s.x2) * 0.5, H * 0.5, 3.8);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this.colliders.push({ minX: s.x1, maxX: s.x2, minZ: 3.62, maxZ: 3.98 });
    });
    // Portal lintels above doorways + bronze door frames
    [[-2.4, 'PRIVATE 4K CINEMA'], [4.9, 'TRAVERTINE SPA SUITE']].forEach(([px]) => {
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.75, 0.25), this.mats.plasterWall);
      lintel.position.set(px, H - 0.375, 3.8);
      this.scene.add(lintel);
      const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.8, 0.28), this.mats.darkBronze);
      frameL.position.set(px - 0.9, 1.4, 3.8);
      const frameR = frameL.clone();
      frameR.position.x = px + 0.9;
      this.scene.add(frameL, frameR);
    });

    // Oceanfront Glazing Line (z = -3.6) with Interactive Sliding Glass Balcony Doors!
    // Fixed Glass Left (-6.2..-3.6), Sliding Portal 1 (-3.6..-0.4), Fixed Center Mullion (-0.4..+2.8), Sliding Portal 2 (+2.8..+6.0), Fixed Right (+6.0..+8.4)
    const fixedGlassSpecs = [
      [-6.2, -3.6],
      [-0.4, 2.8],
      [6.0, 8.4]
    ];
    fixedGlassSpecs.forEach(([gx1, gx2]) => {
      const gw = gx2 - gx1;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(gw, H - 0.1, 0.06), this.mats.clearGlass);
      pane.position.set((gx1 + gx2) * 0.5, (H - 0.1) * 0.5, -3.6);
      this.scene.add(pane);
      const mullL = new THREE.Mesh(new THREE.BoxGeometry(0.08, H, 0.14), this.mats.darkBronze);
      mullL.position.set(gx1, H * 0.5, -3.6);
      const mullR = mullL.clone();
      mullR.position.x = gx2;
      this.scene.add(mullL, mullR);
      this.colliders.push({ minX: gx1, maxX: gx2, minZ: -3.75, maxZ: -3.45 });
    });

    // Animated Sliding Glass Doors (Portals at [-3.6..-0.4] and [+2.8..+6.0])!
    this.slidingDoors = [];
    [[-2.0, 3.2], [4.4, 3.2]].forEach(([cx, pw], idx) => {
      const doorGroup = new THREE.Group();
      doorGroup.position.set(cx, 0, -3.55);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(pw, H - 0.12, 0.05), this.mats.clearGlass);
      glass.position.y = (H - 0.12) * 0.5;
      const borderB = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.07, 0.09), this.mats.darkBronze);
      borderB.position.y = 0.035;
      const borderT = borderB.clone();
      borderT.position.y = H - 0.12;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.65, 0.12), this.mats.brushedBrass);
      handle.position.set(-pw * 0.44, 1.15, 0);
      doorGroup.add(glass, borderB, borderT, handle);
      this.scene.add(doorGroup);
      this.slidingDoors.push({ group: doorGroup, baseX: cx, slideDist: pw * 0.86 });

      this._registerInteractable({
        id: `balcony_door_${idx}`,
        title: 'Minimal Bronze Oceanfront Sliding Glass',
        getActionText: () => this.balconyDoorsOpen ? 'Slide Close Terrace Glass Door' : 'Slide Open Glass & Walk Onto Sky Terrace',
        meshes: [glass, handle],
        pos: new THREE.Vector3(cx, 1.3, -3.5),
        radius: 3.1,
        onInteract: () => this.toggleBalconyDoors()
      });

      // Dynamic collider that only blocks walking onto the terrace when closed!
      this.colliders.push({
        minX: cx - pw * 0.5,
        maxX: cx + pw * 0.5,
        minZ: -3.75,
        maxZ: -3.42,
        blockingFn: () => !this.balconyDoorsOpen
      });
    });

    // East Kitchen Panoramic Ocean Window Wall (x = +8.4, z = -3.6..+3.8) — Looking straight down Miami Beach Coastline!
    const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, H, 7.4), this.mats.clearGlass);
    eastGlass.position.set(8.4, H * 0.5, 0.1);
    this.scene.add(eastGlass);
    for (let mz = -3.6; mz <= 3.8; mz += 2.45) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, H, 0.08), this.mats.darkBronze);
      m.position.set(8.4, H * 0.5, mz);
      this.scene.add(m);
    }

    // Motorized Sheer Linen Drapery Panels along Oceanfront Glazing
    this.curtainMeshes = [];
    const sheerMat = new THREE.MeshPhysicalMaterial({
      color: 0xF5EFE4,
      transparent: true,
      opacity: 0.76,
      roughness: 0.85,
      normalMap: this.flutedNormal,
      normalScale: new THREE.Vector2(0.45, 0.1),
      side: THREE.DoubleSide
    });
    [[-5.8, 1], [0.2, -1]].forEach(([baseX, dir], i) => {
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(0.75, H - 0.14, 0.12), sheerMat);
      cMesh.position.set(baseX, (H - 0.14) * 0.5, -3.38);
      this.scene.add(cMesh);
      this.curtainMeshes.push({ mesh: cMesh, baseX, dir });

      this._registerInteractable({
        id: `curtain_${i}`,
        title: 'Motorized Sheer Linen Drapery',
        getActionText: () => this.curtainsClosed ? 'Open Motorized Sheer Curtains' : 'Close Motorized Sheer Curtains',
        meshes: [cMesh],
        pos: new THREE.Vector3(baseX, 1.4, -3.3),
        radius: 2.8,
        onInteract: () => this.toggleCurtains()
      });
    });
  }

  _buildWallLightSwitch(x, y, z, rotY, roomName) {
    const swGroup = new THREE.Group();
    swGroup.position.set(x, y, z);
    swGroup.rotation.y = rotY;

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), this.mats.brushedBrass);
    swGroup.add(plate);

    const ledDot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.026), new THREE.MeshBasicMaterial({ color: 0xFFB347 }));
    ledDot.position.y = 0.05;
    swGroup.add(ledDot);

    const btn1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.025), this.mats.darkBronze);
    btn1.position.y = -0.02;
    swGroup.add(btn1);

    this.scene.add(swGroup);

    this._registerInteractable({
      id: `light_switch_${roomName}`,
      title: `${roomName} Brushed-Brass Smart Light Panel`,
      getActionText: () => (this.mainLightsOn ? 'Turn Off Main Chandeliers & Spots' : 'Turn On Main Chandeliers & Spots'),
      meshes: [plate, btn1, ledDot],
      pos: new THREE.Vector3(x, y, z),
      radius: 2.8,
      onInteract: () => {
        this.setMainLights(!this.mainLightsOn);
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('lights', this.mainLightsOn, `${roomName} Main Lighting ${this.mainLightsOn ? 'ON' : 'OFF'}`);
      }
    });
  }

  _buildReceptionFurniture() {
    // 1. Floor-to-Ceiling Honed Roman Travertine Fireplace Wall (West Wall x = -6.0, z = -0.2)
    const hearthWall = new THREE.Mesh(new THREE.BoxGeometry(0.72, this.ceilH, 3.6), this.mats.travertine);
    hearthWall.position.set(-5.85, this.ceilH * 0.5, -0.2);
    hearthWall.castShadow = true;
    hearthWall.receiveShadow = true;
    this.scene.add(hearthWall);
    this.colliders.push({ minX: -6.3, maxX: -5.4, minZ: -2.05, maxZ: 1.65 });

    // Recessed Black-Steel Firebox + Live 3D Animated Flames
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.52, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x0C0D10, roughness: 0.7 })
    );
    firebox.position.set(-5.68, 0.86, -0.2);
    this.scene.add(firebox);

    this.hearthFlames = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xFF9D2E });
    for (let i = 0; i < 14; i++) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 6), flameMat);
      fl.position.set(-5.54, 0.74, -1.05 + i * 0.13);
      this.scene.add(fl);
      this.hearthFlames.push({ mesh: fl, phase: i * 0.9 });
    }
    this.hearthLight = new THREE.PointLight(0xFF7B1C, 2.2, 6.5);
    this.hearthLight.position.set(-5.1, 0.95, -0.2);
    this.scene.add(this.hearthLight);

    this._registerInteractable({
      id: 'reception_fireplace',
      title: 'Roman Travertine Linear Fireplace',
      getActionText: () => this.fireplaceOn ? 'Extinguish Linear Hearth Flame' : 'Ignite Linear Hearth Flame',
      meshes: [firebox, hearthWall],
      pos: new THREE.Vector3(-5.4, 0.9, -0.2),
      radius: 3.0,
      onInteract: () => {
        this.fireplaceOn = !this.fireplaceOn;
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('fire', this.fireplaceOn, this.fireplaceOn ? 'Linear Travertine Fireplace Lit' : 'Fireplace Extinguished');
      }
    });

    // 2. Luxury Curved Cream Bouclé Sectional Sofa + Woven Area Rug + Travertine Plinth Table
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.025, 3.8),
      new THREE.MeshStandardMaterial({ color: 0xDDD3C3, roughness: 0.96, bumpMap: this.stoneNormal, bumpScale: 0.025 })
    );
    rug.position.set(-2.5, 0.012, 0.15);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // Sofa Main Run & Chaise
    const sofaGroup = new THREE.Group();
    const seatMain = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.42, 1.05), this.mats.boucleCream);
    seatMain.position.set(-2.1, 0.23, 1.35);
    seatMain.castShadow = true;
    seatMain.receiveShadow = true;

    const backMain = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.42, 0.28), this.mats.boucleCream);
    backMain.position.set(-2.1, 0.56, 1.74);
    backMain.castShadow = true;

    const seatSide = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 1.95), this.mats.boucleCream);
    seatSide.position.set(-0.98, 0.23, 0.32);
    seatSide.castShadow = true;

    const backSide = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 1.95), this.mats.boucleCream);
    backSide.position.set(-0.56, 0.56, 0.32);
    backSide.castShadow = true;

    sofaGroup.add(seatMain, backMain, seatSide, backSide);
    this.scene.add(sofaGroup);
    this._addShadowDecal(-2.1, 1.35, 3.4, 1.35);
    this._addShadowDecal(-0.98, 0.32, 1.35, 2.25);
    this.colliders.push(
      { minX: -3.7, maxX: -0.45, minZ: 0.8, maxZ: 1.95 },
      { minX: -1.55, maxX: -0.42, minZ: -0.7, maxZ: 1.35 }
    );

    // Travertine Plinth Coffee Table + Art Books
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.92), this.mats.travertine);
    tableTop.position.set(-2.55, 0.38, -0.05);
    tableTop.castShadow = true;
    const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.34, 24), this.mats.travertine);
    tableBase.position.set(-2.55, 0.17, -0.05);
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.26, 16), this.mats.travertine);
    vase.position.set(-2.75, 0.55, -0.1);
    this.scene.add(tableTop, tableBase, vase);
    this._addShadowDecal(-2.55, -0.05, 1.55, 1.12);
    this.colliders.push({ minX: -3.28, maxX: -1.82, minZ: -0.55, maxZ: 0.45 });

    // 3. 3-Tier Crystal & Brushed-Brass Chandelier (Interactive Light!)
    const chandGroup = new THREE.Group();
    chandGroup.position.set(-2.5, this.ceilH, -0.05);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.75, 8), this.mats.brushedBrass);
    stem.position.y = -0.375;
    chandGroup.add(stem);

    this.chandelierCrystalMats = [];
    [0.62, 0.44, 0.26].forEach((rad, tier) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.02, 10, 36).rotateX(Math.PI / 2), this.mats.brushedBrass);
      ring.position.y = -0.58 - tier * 0.20;
      chandGroup.add(ring);

      const cMat = new THREE.MeshBasicMaterial({ color: 0xFFE9BA });
      this.chandelierCrystalMats.push(cMat);
      const crystals = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.98, rad * 0.98, 0.15, 28, 1, true), cMat);
      crystals.position.y = -0.66 - tier * 0.20;
      chandGroup.add(crystals);
    });
    this.scene.add(chandGroup);

    const recLight = new THREE.PointLight(0xFFD599, 2.2, 11);
    recLight.position.set(-2.5, this.ceilH - 0.95, -0.05);
    recLight.castShadow = true;
    this.scene.add(recLight);
    this.mainLightList.push({ light: recLight, base: 2.2 });

    // Wall Smart Switch beside Cinema Portal
    this._buildWallLightSwitch(-3.55, 1.35, 3.66, Math.PI, 'Reception');
  }

  _buildInteractiveChefKitchen() {
    // =========================================================================
    // CHEF'S INTERACTIVE TRAVERTINE & FLUTED-OAK SKY KITCHEN (x: +1.6..+8.4)
    // Walk up and operate:
    //  1) Brushed-Brass Island Gooseneck Faucet & Sink
    //  2) Sub-Zero French-Door Stainless/Oak Fridge (Swings Open + Cold LED Shelves!)
    //  3) Stacked Gaggenau Dark-Bronze Wall Ovens (Cavity Light + Hinged Door!)
    //  4) 4-Zone Flush Induction Cooktop + Copper Stockpot & Steam
    //  5) 4 Upper Fluted-Oak Glassware Cabinets + Tall Pantry + 2 Soft-Close Drawers
    //  6) Brushed-Brass Smart Wall Light Panel
    // =========================================================================

    // --- A. MONOLITHIC WATERFALL TRAVERTINE ISLAND (Center x = 5.1, z = -0.35) ---
    const ix = 5.1, iz = -0.35, iw = 3.25, id = 1.18, ih = 0.94;
    // Countertop with undermount sink basin recess
    const counterL = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, id), this.mats.travertine);
    counterL.position.set(ix - 1.035, ih - 0.04, iz);
    const counterR = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, id), this.mats.travertine);
    counterR.position.set(ix + 1.015, ih - 0.04, iz);
    const counterF = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.34), this.mats.travertine);
    counterF.position.set(ix - 0.02, ih - 0.04, iz - 0.42);
    const counterB = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.34), this.mats.travertine);
    counterB.position.set(ix - 0.02, ih - 0.04, iz + 0.42);

    // Waterfall mitered travertine side legs + front panel
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.09, ih, id), this.mats.travertine);
    legL.position.set(ix - iw * 0.5 + 0.045, ih * 0.5, iz);
    const legR = legL.clone();
    legR.position.x = ix + iw * 0.5 - 0.045;
    const frontApron = new THREE.Mesh(new THREE.BoxGeometry(iw - 0.18, ih - 0.08, 0.72), this.mats.travertine);
    frontApron.position.set(ix, (ih - 0.08) * 0.5, iz - 0.16);

    [counterL, counterR, counterF, counterB, legL, legR, frontApron].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    });
    this._addShadowDecal(ix, iz, iw + 0.45, id + 0.45);
    this.colliders.push({ minX: ix - iw * 0.5 - 0.18, maxX: ix + iw * 0.5 + 0.18, minZ: iz - id * 0.5 - 0.25, maxZ: iz + id * 0.5 + 0.18 });

    // Undermount Brushed-Steel Sink Basin & Rising Water Surface
    const sinkBox = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.24, 0.50), this.mats.stainlessSteel);
    sinkBox.position.set(ix - 0.02, ih - 0.20, iz);
    this.scene.add(sinkBox);

    this.kitchenSinkWater = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.46).rotateX(-Math.PI / 2),
      this.mats.waterStream
    );
    this.kitchenSinkWater.position.set(ix - 0.02, ih - 0.26, iz);
    this.kitchenSinkWater.visible = false;
    this.scene.add(this.kitchenSinkWater);

    // 1. WALK-BY INTERACTIVE BRUSHED-BRASS GOOSENECK FAUCET
    const fx = ix - 0.02, fz = iz + 0.28;
    const faucetGroup = new THREE.Group();
    faucetGroup.position.set(fx, ih, fz);

    const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 16), this.mats.brushedBrass);
    fBase.position.y = 0.09;
    faucetGroup.add(fBase);

    // Curved gooseneck tube
    const gooseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.17, 0),
      new THREE.Vector3(0, 0.42, -0.02),
      new THREE.Vector3(0, 0.46, -0.15),
      new THREE.Vector3(0, 0.33, -0.24)
    ]);
    const gooseSpout = new THREE.Mesh(new THREE.TubeGeometry(gooseCurve, 20, 0.016, 12, false), this.mats.brushedBrass);
    gooseSpout.castShadow = true;
    faucetGroup.add(gooseSpout);

    // Articulated Mixer Lever Handle (rotates physically when toggled!)
    this.kitchenFaucetLever = new THREE.Group();
    this.kitchenFaucetLever.position.set(0.04, 0.09, 0);
    const leverPin = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.10, 8), this.mats.brushedBrass);
    leverPin.position.y = 0.04;
    this.kitchenFaucetLever.add(leverPin);
    faucetGroup.add(this.kitchenFaucetLever);

    // 3D Flowing Crystal Water Column + Splash Droplets
    this.kitchenWaterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, 0.52, 12), this.mats.waterStream);
    this.kitchenWaterStream.position.set(0, 0.07, -0.24);
    this.kitchenWaterStream.visible = false;
    faucetGroup.add(this.kitchenWaterStream);

    this.kitchenDroplets = [];
    for (let i = 0; i < 16; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), this.mats.waterStream);
      drop.visible = false;
      faucetGroup.add(drop);
      this.kitchenDroplets.push({ mesh: drop, phase: i / 16, angle: i * 1.9 });
    }
    this.scene.add(faucetGroup);

    this._registerInteractable({
      id: 'faucet_kitchen',
      title: 'Brushed-Brass Gooseneck Island Faucet',
      getActionText: () => this.faucets.kitchen ? 'Turn Off Brass Island Faucet' : 'Turn On Brass Island Faucet Water',
      meshes: [fBase, gooseSpout, leverPin, sinkBox],
      pos: new THREE.Vector3(fx, ih + 0.25, fz - 0.12),
      radius: 2.7,
      onInteract: () => this.toggleFaucet('kitchen')
    });

    // 2. TWO WALK-BY SOFT-CLOSE ISLAND DRAWERS (Chef Side z = iz + 0.59)
    ['d1', 'd2'].forEach((dKey, idx) => {
      const dx = ix - 0.95 + idx * 1.90;
      const dGroup = new THREE.Group();
      dGroup.position.set(dx, 0.56, iz + 0.55);

      const face = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.34, 0.04), this.mats.flutedOak);
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.04), this.mats.brushedBrass);
      pull.position.set(0, 0.11, 0.03);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 0.48), this.mats.flutedWalnut);
      tray.position.set(0, -0.06, -0.24);
      // Silver cutlery blocks inside tray
      for (let k = -2; k <= 2; k++) {
        const utensil = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.28), this.mats.stainlessSteel);
        utensil.position.set(k * 0.16, 0.02, -0.24);
        dGroup.add(utensil);
      }
      dGroup.add(face, pull, tray);
      this.scene.add(dGroup);
      this[`mesh_${dKey}`] = dGroup;
      this[`baseZ_${dKey}`] = iz + 0.55;

      this._registerInteractable({
        id: `island_${dKey}`,
        title: `Soft-Close Waterfall Island Drawer ${idx + 1}`,
        getActionText: () => this.cabinets[dKey] ? 'Close Soft-Close Cutlery Drawer' : 'Slide Open Soft-Close Cutlery Drawer',
        meshes: [face, pull],
        pos: new THREE.Vector3(dx, 0.65, iz + 0.6),
        radius: 2.6,
        onInteract: () => this.toggleCabinet(dKey, `Island Cutlery Drawer ${idx + 1}`)
      });
    });

    // 3 Sculpted Curved Saddle-Cognac Leather & Brushed-Brass Barstools on Ocean Side of Island
    [-0.95, 0, 0.95].forEach((bx) => {
      const sg = new THREE.Group();
      sg.position.set(ix + bx, 0, iz - 0.86);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.065, 24), this.mats.cognacLeather);
      seat.scale.set(1.06, 1, 0.96);
      seat.position.y = 0.66;
      seat.castShadow = true;
      const backrest = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.21, 0.20, 20, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
        this.mats.cognacLeather
      );
      backrest.material = this.mats.cognacLeather.clone();
      backrest.material.side = THREE.DoubleSide;
      backrest.rotation.y = Math.PI;
      backrest.position.set(0, 0.78, 0);
      const footrest = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 8, 24).rotateX(Math.PI / 2), this.mats.brushedBrass);
      footrest.position.y = 0.24;
      [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.66, 8), this.mats.brushedBrass);
        leg.position.set(lx, 0.33, lz);
        sg.add(leg);
      });
      sg.add(seat, backrest, footrest);
      this.scene.add(sg);
      this._addShadowDecal(ix + bx, iz - 0.86, 0.56, 0.56);
    });

    // Linear Brushed-Brass Suspension Lamp over Kitchen Island
    const linBar = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.055, 0.07), this.mats.brushedBrass);
    linBar.position.set(ix, 2.25, iz);
    this.kitchenPendantStrip = new THREE.Mesh(new THREE.BoxGeometry(2.30, 0.015, 0.05), new THREE.MeshBasicMaterial({ color: 0xFFE6B3 }));
    this.kitchenPendantStrip.position.set(ix, 2.218, iz);
    const wire1 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, this.ceilH - 2.25, 6), this.mats.brushedBrass);
    wire1.position.set(ix - 0.85, (this.ceilH + 2.25) * 0.5, iz);
    const wire2 = wire1.clone();
    wire2.position.x = ix + 0.85;
    this.scene.add(linBar, this.kitchenPendantStrip, wire1, wire2);

    const kLight = new THREE.PointLight(0xFFD89C, 2.1, 10);
    kLight.position.set(ix, 2.12, iz);
    kLight.castShadow = true;
    this.scene.add(kLight);
    this.mainLightList.push({ light: kLight, base: 2.1 });

    // --- B. MILLWORK BACK WALL & APPLIANCE TOWER (Along z = +3.35, facing -Z so you walk between Island & Appliances!) ---
    // Layout left-to-right along z = +3.35 (from x = 1.65 to x = 8.15):
    //   [x: 1.70..2.90] Sub-Zero French-Door Stainless/Fluted-Oak Refrigerator!
    //   [x: 2.95..3.85] Stacked Double Gaggenau Dark-Bronze Wall Ovens!
    //   [x: 3.90..7.25] Travertine Counter + Backsplash + Flush Induction Cooktop + 4 Upper Fluted-Oak Glassware Cabinets!
    //   [x: 7.30..8.15] Tall Fluted-Oak Walk-By Pantry Cabinet!
    this.colliders.push({ minX: 1.55, maxX: 8.25, minZ: 2.82, maxZ: 3.85 });

    // 3. WALK-BY INTERACTIVE SUB-ZERO FRENCH-DOOR REFRIGERATOR (xCenter = 2.30, zFront = 2.95)
    const fxC = 2.30, fzF = 2.95;
    const fridgeBox = new THREE.Group();
    fridgeBox.position.set(fxC, 0, 3.32);

    // Outer tall fluted oak surround + recessed cool-white stainless interior cavity
    const fTopCrown = new THREE.Mesh(new THREE.BoxGeometry(1.22, this.ceilH - 2.25, 0.72), this.mats.flutedOak);
    fTopCrown.position.y = 2.25 + (this.ceilH - 2.25) * 0.5;
    const fBack = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.24, 0.06), new THREE.MeshStandardMaterial({ color: 0xEEF5FA, roughness: 0.3 }));
    fBack.position.set(0, 1.12, 0.32);
    const fSideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.24, 0.68), this.mats.flutedOak);
    fSideL.position.set(-0.585, 1.12, 0);
    const fSideR = fSideL.clone();
    fSideR.position.x = 0.585;
    const fFreezerDrawer = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.68, 0.06), this.mats.stainlessSteel);
    fFreezerDrawer.position.set(0, 0.35, -0.35);
    const fFreezerPull = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.025, 0.05), this.mats.brushedBrass);
    fFreezerPull.position.set(0, 0.58, -0.39);
    fridgeBox.add(fTopCrown, fBack, fSideL, fSideR, fFreezerDrawer, fFreezerPull);

    // Interior Cold 5500K LED Light + Stocked Glass Shelves (San Pellegrino bottles, lemons, carafe!)
    this.fridgeLight = new THREE.PointLight(0xDDF4FF, 0, 3.6);
    this.fridgeLight.position.set(0, 1.55, -0.05);
    fridgeBox.add(this.fridgeLight);

    this.fridgeLedStrips = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.03, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xE0F7FF })
    );
    this.fridgeLedStrips.position.set(0, 2.18, -0.10);
    fridgeBox.add(this.fridgeLedStrips);

    // Digital 3°C OLED Telemetry Bar inside top of fridge
    const oledBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: 0x00E5FF }));
    oledBar.position.set(0, 2.12, 0.28);
    fridgeBox.add(oledBar);

    const bottleEmeraldMat = new THREE.MeshPhysicalMaterial({ color: 0x15803D, roughness: 0.08, transmission: 0.5, transparent: true, opacity: 0.88 });
    const lemonMat = new THREE.MeshStandardMaterial({ color: 0xFACC15, roughness: 0.45 });
    const carafeMat = new THREE.MeshPhysicalMaterial({ color: 0xFFFBEB, roughness: 0.12, transparent: true, opacity: 0.85 });

    [0.92, 1.32, 1.72].forEach((sy, sIdx) => {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.02, 0.52), this.mats.clearGlass);
      shelf.position.set(0, sy, 0.02);
      fridgeBox.add(shelf);

      if (sIdx === 2) {
        // 4 Sparkling Green Glass Water Bottles
        for (let b = -1.5; b <= 1.5; b += 1) {
          const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.26, 12), bottleEmeraldMat);
          bot.position.set(b * 0.16, sy + 0.14, 0.04);
          fridgeBox.add(bot);
        }
      } else if (sIdx === 1) {
        // Milk/Juice Carafes + Citrus Bowl
        const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.25, 14), carafeMat);
        carafe.position.set(-0.24, sy + 0.135, 0.02);
        fridgeBox.add(carafe);
        for (let l = 0; l < 4; l++) {
          const lem = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), lemonMat);
          lem.position.set(0.18 + (l % 2) * 0.09, sy + 0.05, (l < 2 ? -0.04 : 0.05));
          fridgeBox.add(lem);
        }
      } else {
        // Lower Crisper Bins
        const binL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.44), this.mats.clearGlass);
        binL.position.set(-0.26, sy + 0.10, 0.02);
        const binR = binL.clone();
        binR.position.x = 0.26;
        fridgeBox.add(binL, binR);
      }
    });

    // Articulated Left & Right Hinged French Doors (Pivot around outer edges -0.56 and +0.56!)
    this.fridgePivotL = new THREE.Group();
    this.fridgePivotL.position.set(-0.56, 1.48, -0.35);
    const fDoorL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.46, 0.06), this.mats.stainlessSteel);
    fDoorL.position.set(0.275, 0, 0);
    fDoorL.castShadow = true;
    const fHandleL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.96, 0.05), this.mats.brushedBrass);
    fHandleL.position.set(0.50, 0, -0.045);
    this.fridgePivotL.add(fDoorL, fHandleL);
    fridgeBox.add(this.fridgePivotL);

    this.fridgePivotR = new THREE.Group();
    this.fridgePivotR.position.set(0.56, 1.48, -0.35);
    const fDoorR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.46, 0.06), this.mats.stainlessSteel);
    fDoorR.position.set(-0.275, 0, 0);
    fDoorR.castShadow = true;
    const fHandleR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.96, 0.05), this.mats.brushedBrass);
    fHandleR.position.set(-0.50, 0, -0.045);
    this.fridgePivotR.add(fDoorR, fHandleR);
    fridgeBox.add(this.fridgePivotR);

    this.scene.add(fridgeBox);

    this._registerInteractable({
      id: 'fridge_main',
      title: 'Sub-Zero Integrated French-Door Refrigerator (3°C)',
      getActionText: () => this.fridgeOpen ? 'Close French-Door Refrigerator' : 'Open French-Door Fridge & Interior LEDs',
      meshes: [fDoorL, fDoorR, fHandleL, fHandleR, fFreezerDrawer],
      pos: new THREE.Vector3(fxC, 1.45, fzF),
      radius: 2.8,
      onInteract: () => this.toggleFridge()
    });

    // 4. WALK-BY INTERACTIVE DOUBLE GAGGENAU DARK-BRONZE WALL OVENS (xCenter = 3.40)
    const oxC = 3.40;
    const ovenCol = new THREE.Group();
    ovenCol.position.set(oxC, 0, 3.32);

    const oBaseCab = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.68, 0.70), this.mats.flutedOak);
    oBaseCab.position.y = 0.34;
    const oTopCab = new THREE.Mesh(new THREE.BoxGeometry(0.92, this.ceilH - 1.98, 0.70), this.mats.flutedOak);
    oTopCab.position.y = 1.98 + (this.ceilH - 1.98) * 0.5;
    const oCavity = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.26, 0.60), new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.4 }));
    oCavity.position.set(0, 1.33, 0.04);
    ovenCol.add(oBaseCab, oTopCab, oCavity);

    // Chrome oven wire racks + copper roasting dish inside cavity
    [0.92, 1.12, 1.56].forEach((ry, ri) => {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.014, 0.46), this.mats.stainlessSteel);
      rack.position.set(0, ry, -0.02);
      ovenCol.add(rack);
      if (ri === 0) {
        const pan = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.30), this.mats.cognacLeather);
        pan.position.set(0, ry + 0.04, -0.02);
        ovenCol.add(pan);
      }
    });

    // Warm 2200K Oven Cavity Light + Glowing Broil Element + OLED 220°C Ring
    this.ovenLight = new THREE.PointLight(0xFF9429, 0, 3.4);
    this.ovenLight.position.set(0, 1.22, -0.10);
    ovenCol.add(this.ovenLight);

    this.ovenDisplayMat = new THREE.MeshBasicMaterial({ color: 0x332922 });
    const ovenCtrlPanel = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, 0.04), this.mats.darkBronze);
    ovenCtrlPanel.position.set(0, 1.90, -0.35);
    const ovenOled = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.045), this.ovenDisplayMat);
    ovenOled.position.set(0, 1.90, -0.352);
    ovenCol.add(ovenCtrlPanel, ovenOled);

    // Upper Combi-Steam Oven Front + Lower Bottom-Hinged Articulated Main Convection Oven Door!
    const upperOvenGlass = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.04), this.mats.smokedGlass);
    upperOvenGlass.position.set(0, 1.58, -0.35);
    ovenCol.add(upperOvenGlass);

    this.ovenDoorPivot = new THREE.Group();
    this.ovenDoorPivot.position.set(0, 0.72, -0.35); // Bottom hinge!
    const lowerOvenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.58, 0.045), this.mats.smokedGlass);
    lowerOvenFrame.position.set(0, 0.29, 0);
    const ovenHandle = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.025, 0.05), this.mats.brushedBrass);
    ovenHandle.position.set(0, 0.52, -0.04);
    this.ovenDoorPivot.add(lowerOvenFrame, ovenHandle);
    ovenCol.add(this.ovenDoorPivot);

    this.scene.add(ovenCol);

    this._registerInteractable({
      id: 'oven_main',
      title: 'Gaggenau Built-In Convection Oven (220°C)',
      getActionText: () => {
        if (!this.ovenOn) return 'Turn On Wall Oven (220°C) & Cavity Light';
        if (!this.ovenDoorOpen) return 'Open Hinged Smoked-Glass Oven Door';
        return 'Close Oven Door & Power Off';
      },
      meshes: [lowerOvenFrame, ovenHandle, upperOvenGlass, ovenCtrlPanel],
      pos: new THREE.Vector3(oxC, 1.25, 2.95),
      radius: 2.8,
      onInteract: () => this.cycleOven()
    });

    // 5. BACK COUNTER, TRAVERTINE BACKSPLASH, INDUCTION COOKTOP & 4 INTERACTIVE UPPER CABINETS (x: 3.90..7.25)
    const bcX = 5.58, bcW = 3.36;
    const backBase = new THREE.Mesh(new THREE.BoxGeometry(bcW, 0.88, 0.66), this.mats.flutedOak);
    backBase.position.set(bcX, 0.44, 3.34);
    const backTop = new THREE.Mesh(new THREE.BoxGeometry(bcW, 0.06, 0.70), this.mats.travertine);
    backTop.position.set(bcX, 0.91, 3.32);
    const backsplash = new THREE.Mesh(new THREE.BoxGeometry(bcW, 0.78, 0.05), this.mats.travertine);
    backsplash.position.set(bcX, 1.32, 3.64);
    this.scene.add(backBase, backTop, backsplash);

    // Concealed Under-Cabinet LED Backsplash Strip!
    const underCabMat = this._makeCoveMat(1.85);
    const underCabStrip = new THREE.Mesh(new THREE.BoxGeometry(bcW - 0.1, 0.025, 0.04), underCabMat);
    underCabStrip.position.set(bcX, 1.69, 3.42);
    this.scene.add(underCabStrip);
    const bsLight = new THREE.PointLight(0xFFBE66, 1.35, 4.5);
    bsLight.position.set(bcX, 1.55, 3.35);
    this.scene.add(bsLight);
    this.coveLightList.push({ light: bsLight, base: 1.35 });

    // Walk-By Interactive 4-Zone Flush Induction Cooktop + Copper Saucepan
    const cooktop = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.016, 0.50),
      new THREE.MeshPhysicalMaterial({ color: 0x0B0C0F, roughness: 0.08, clearcoat: 1.0 })
    );
    cooktop.position.set(5.58, 0.946, 3.30);
    this.scene.add(cooktop);

    this.inductionRings = [];
    this.inductionMat = new THREE.MeshBasicMaterial({ color: 0x2A1816 });
    [[-0.22, -0.11], [0.22, -0.11], [-0.22, 0.12], [0.22, 0.12]].forEach(([rx, rz]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.092, 24).rotateX(-Math.PI / 2), this.inductionMat);
      ring.position.set(5.58 + rx, 0.956, 3.30 + rz);
      this.scene.add(ring);
      this.inductionRings.push(ring);
    });
    // Brushed-Copper Chef Stockpot on Front-Left Burner
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.10, 0.13, 20), this.mats.cognacLeather);
    pot.position.set(5.36, 1.02, 3.19);
    const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.018, 20), this.mats.brushedBrass);
    potLid.position.set(5.36, 1.09, 3.19);
    this.scene.add(pot, potLid);

    this._registerInteractable({
      id: 'cooktop_main',
      title: 'Gaggenau 4-Zone Flush Induction Cooktop',
      getActionText: () => this.cooktopOn ? 'Turn Off Induction Cooktop Zones' : 'Ignite Induction Cooktop Heating Rings',
      meshes: [cooktop, pot, potLid],
      pos: new THREE.Vector3(5.58, 1.0, 3.25),
      radius: 2.7,
      onInteract: () => this.toggleCooktop()
    });

    // 4 Articulated Upper Fluted-Oak Glassware Cabinets (u1, u2, u3, u4)
    const cabW = bcW / 4;
    this.cabShelfLights = {};
    ['u1', 'u2', 'u3', 'u4'].forEach((cKey, idx) => {
      const cx = 3.90 + cabW * (idx + 0.5);
      const boxGroup = new THREE.Group();
      boxGroup.position.set(cx, 2.28, 3.45);

      // Cabinet Carcass Interior + Warm Hidden Shelf LED + Crystal Wine Stemware!
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.02, 1.16, 0.04), this.mats.flutedWalnut);
      cBack.position.z = 0.18;
      const cShelf1 = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.04, 0.025, 0.34), this.mats.flutedOak);
      cShelf1.position.y = -0.16;
      const cShelf2 = cShelf1.clone();
      cShelf2.position.y = 0.22;
      const cBot = cShelf1.clone();
      cBot.position.y = -0.56;
      const cTop = cShelf1.clone();
      cTop.position.y = 0.56;
      boxGroup.add(cBack, cShelf1, cShelf2, cBot, cTop);

      // Crystal wine glasses & ceramic plates on shelves
      for (let g = -1; g <= 1; g++) {
        const glassCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.022, 0.14, 10), this.mats.clearGlass);
        glassCup.position.set(g * 0.20, -0.07, 0.0);
        const plateStack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.05, 16), this.mats.travertine);
        plateStack.position.set(g * 0.22, -0.51, 0.0);
        boxGroup.add(glassCup, plateStack);
      }

      const shelfGlowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(cabW - 0.08, 0.018, 0.03),
        new THREE.MeshBasicMaterial({ color: 0x3D3126 })
      );
      shelfGlowStrip.position.set(0, 0.53, -0.06);
      boxGroup.add(shelfGlowStrip);
      this.cabShelfLights[cKey] = shelfGlowStrip;

      // Hinged Fluted-Oak Door (Even idx hinges Left, Odd idx hinges Right!)
      const hingeLeft = idx % 2 === 0;
      const pivot = new THREE.Group();
      pivot.position.set(hingeLeft ? -cabW * 0.49 : cabW * 0.49, 0, -0.18);
      const door = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.015, 1.15, 0.035), this.mats.flutedOak);
      door.position.x = hingeLeft ? cabW * 0.49 : -cabW * 0.49;
      door.castShadow = true;
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.22, 0.035), this.mats.brushedBrass);
      pull.position.set(hingeLeft ? cabW * 0.88 : -cabW * 0.88, -0.38, -0.025);
      pivot.add(door, pull);
      boxGroup.add(pivot);

      this.scene.add(boxGroup);
      this[`pivot_${cKey}`] = { pivot, dir: hingeLeft ? 1 : -1 };

      this._registerInteractable({
        id: `cab_${cKey}`,
        title: `Upper Fluted-Oak Glassware Cabinet 0${idx + 1}`,
        getActionText: () => this.cabinets[cKey] ? 'Close Fluted-Oak Cabinet Door' : 'Open Cabinet Door & Shelf LEDs',
        meshes: [door, pull],
        pos: new THREE.Vector3(cx, 1.95, 3.25),
        radius: 2.8,
        onInteract: () => this.toggleCabinet(cKey, `Upper Glassware Cabinet 0${idx + 1}`)
      });
    });

    // 6. TALL WALK-BY PANTRY CABINET (xCenter = 7.72)
    const pxC = 7.72, pW = 0.86;
    const pantryGroup = new THREE.Group();
    pantryGroup.position.set(pxC, 1.45, 3.35);
    const pBack = new THREE.Mesh(new THREE.BoxGeometry(pW, 2.88, 0.05), this.mats.flutedWalnut);
    pBack.position.z = 0.28;
    pantryGroup.add(pBack);

    [-0.9, -0.4, 0.1, 0.6].forEach((sy) => {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(pW - 0.06, 0.03, 0.52), this.mats.flutedOak);
      sh.position.y = sy;
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 12), this.mats.brushedBrass);
      jar.position.set(-0.14, sy + 0.10, 0);
      const jar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12), this.mats.travertine);
      jar2.position.set(0.14, sy + 0.12, 0.04);
      pantryGroup.add(sh, jar, jar2);
    });

    const pGlowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(pW - 0.1, 0.025, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x3D3126 })
    );
    pGlowStrip.position.set(0, 1.35, -0.1);
    pantryGroup.add(pGlowStrip);
    this.cabShelfLights.pantry = pGlowStrip;

    const pPivot = new THREE.Group();
    pPivot.position.set(pW * 0.49, 0, -0.32);
    const pDoor = new THREE.Mesh(new THREE.BoxGeometry(pW - 0.02, 2.86, 0.04), this.mats.flutedOak);
    pDoor.position.x = -pW * 0.49;
    pDoor.castShadow = true;
    const pHandle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.85, 0.045), this.mats.brushedBrass);
    pHandle.position.set(-pW * 0.88, -0.1, -0.035);
    pPivot.add(pDoor, pHandle);
    pantryGroup.add(pPivot);
    this.scene.add(pantryGroup);
    this.pivot_pantry = { pivot: pPivot, dir: -1 };

    this._registerInteractable({
      id: 'cab_pantry',
      title: 'Tall Fluted-Oak Chef Pantry',
      getActionText: () => this.cabinets.pantry ? 'Close Tall Pantry Door' : 'Open Tall Chef Pantry & Shelf LEDs',
      meshes: [pDoor, pHandle],
      pos: new THREE.Vector3(pxC, 1.4, 3.0),
      radius: 2.8,
      onInteract: () => this.toggleCabinet('pantry', 'Tall Fluted-Oak Pantry')
    });

    // Kitchen Wall Smart Switch beside Spa Portal
    this._buildWallLightSwitch(3.85, 1.35, 3.66, Math.PI, 'Kitchen');
  }

  _buildSkyTerrace() {
    // Cantilevered Frameless Laminated Glass Balustrade along z = -7.15
    const railGlass = new THREE.Mesh(new THREE.BoxGeometry(15.0, 1.12, 0.04), this.mats.clearGlass);
    railGlass.position.set(1.1, 0.56, -7.15);
    const railCap = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.035, 0.07), this.mats.brushedBrass);
    railCap.position.set(1.1, 1.13, -7.15);
    this.scene.add(railGlass, railCap);

    // Outdoor Travertine Lounge Chairs & Interactive Sunset Fire-Bowl (x = 1.2, z = -5.4)
    [-0.35, 2.55].forEach((cx, i) => {
      const chair = new THREE.Group();
      chair.position.set(cx, 0, -5.35);
      chair.rotation.y = i === 0 ? 0.42 : -0.42;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.30, 0.85), this.mats.travertine);
      base.position.y = 0.15;
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.80), this.mats.boucleCream);
      cushion.position.y = 0.36;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.38, 0.16), this.mats.boucleCream);
      back.position.set(0, 0.56, 0.32);
      chair.add(base, cushion, back);
      this.scene.add(chair);
      this._addShadowDecal(cx, -5.35, 1.05, 1.05, -0.015);
    });

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.32, 0.34, 28), this.mats.travertine);
    bowl.position.set(1.1, 0.15, -5.55);
    this.scene.add(bowl);
    this._addShadowDecal(1.1, -5.55, 1.2, 1.2, -0.015);
    this.colliders.push({ minX: 0.45, maxX: 1.75, minZ: -6.15, maxZ: -4.95 });

    this.terraceFlames = [];
    const tFlameMat = new THREE.MeshBasicMaterial({ color: 0xFFA133 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 6), tFlameMat);
      fl.position.set(1.1 + Math.cos(a) * 0.14, 0.38, -5.55 + Math.sin(a) * 0.14);
      this.scene.add(fl);
      this.terraceFlames.push({ mesh: fl, phase: i * 1.1 });
    }
    this.terraceFireLight = new THREE.PointLight(0xFF8822, 1.8, 6.0);
    this.terraceFireLight.position.set(1.1, 0.65, -5.55);
    this.scene.add(this.terraceFireLight);

    this._registerInteractable({
      id: 'terrace_firebowl',
      title: 'Outdoor Roman Travertine Fire-Bowl',
      getActionText: () => this.terraceFireOn ? 'Extinguish Sunset Fire-Bowl' : 'Ignite Sunset Fire-Bowl',
      meshes: [bowl],
      pos: new THREE.Vector3(1.1, 0.4, -5.55),
      radius: 2.8,
      onInteract: () => {
        this.terraceFireOn = !this.terraceFireOn;
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('fire', this.terraceFireOn, this.terraceFireOn ? 'Sky Terrace Fire-Bowl Lit' : 'Terrace Fire-Bowl Extinguished');
      }
    });
  }

  _buildMonolithicSpa() {
    // Spa Bathroom Suite (x: +1.4..+8.4, z: +3.8..+9.2)
    // Back Fluted-Walnut Feature Wall along z = 9.05
    const walnutWall = new THREE.Mesh(new THREE.BoxGeometry(6.9, this.ceilH, 0.12), this.mats.flutedWalnut);
    walnutWall.position.set(4.85, this.ceilH * 0.5, 9.05);
    this.scene.add(walnutWall);

    // Backlit Mirror + Warm LED Halo Strip
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 1.25, 0.04),
      new THREE.MeshPhysicalMaterial({ color: 0xE2ECF5, roughness: 0.02, metalness: 0.96, envMapIntensity: 2.4 })
    );
    mirror.position.set(4.3, 1.78, 8.96);
    const haloMat = this._makeCoveMat(1.9);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(3.18, 1.32, 0.02), haloMat);
    halo.position.set(4.3, 1.78, 8.98);
    this.scene.add(halo, mirror);

    // Floating Monolithic Roman Travertine Double Vanity (xCenter = 4.3, z = 8.55)
    const vanity = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, 0.68), this.mats.travertine);
    vanity.position.set(4.3, 0.78, 8.62);
    vanity.castShadow = true;
    this.scene.add(vanity);
    this._addShadowDecal(4.3, 8.62, 3.4, 0.95);
    this.colliders.push({ minX: 2.65, maxX: 5.95, minZ: 8.15, maxZ: 9.1 });

    // Interactive Under-Vanity Fluted-Walnut Towel Drawer
    const sDrawer = new THREE.Group();
    sDrawer.position.set(4.3, 0.44, 8.38);
    const sdFace = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.04), this.mats.flutedWalnut);
    const sdPull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.04), this.mats.brushedBrass);
    sdPull.position.set(0, 0.06, -0.03);
    const towel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 12).rotateZ(Math.PI / 2), this.mats.boucleCream);
    towel1.position.set(-0.28, 0.02, 0.18);
    const towel2 = towel1.clone();
    towel2.position.x = 0.28;
    sDrawer.add(sdFace, sdPull, towel1, towel2);
    this.scene.add(sDrawer);
    this.mesh_spaDrawer = sDrawer;
    this.baseZ_spaDrawer = 8.38;

    this._registerInteractable({
      id: 'spa_drawer',
      title: 'Under-Vanity Spa Linen Drawer',
      getActionText: () => this.cabinets.spaDrawer ? 'Close Spa Linen Drawer' : 'Slide Open Spa Towel Drawer',
      meshes: [sdFace, sdPull],
      pos: new THREE.Vector3(4.3, 0.5, 8.35),
      radius: 2.6,
      onInteract: () => this.toggleCabinet('spaDrawer', 'Spa Linen Drawer')
    });

    // TWO INDEPENDENTLY INTERACTIVE WALL-MOUNTED BRASS VANITY FAUCETS (spaLeft & spaRight)
    this.spaFaucetNodes = {};
    [['spaLeft', 3.45, 'Left'], ['spaRight', 5.15, 'Right']].forEach(([fKey, vx, lbl]) => {
      const basin = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.38), this.mats.stainlessSteel);
      basin.position.set(vx, 0.962, 8.60);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 12).rotateX(Math.PI / 2), this.mats.brushedBrass);
      spout.position.set(vx, 1.14, 8.85);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 14).rotateX(Math.PI / 2), this.mats.brushedBrass);
      dial.position.set(vx + 0.14, 1.14, 8.92);

      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.22, 10), this.mats.waterStream);
      stream.position.set(vx, 1.03, 8.73);
      stream.visible = false;

      const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.34).rotateX(-Math.PI / 2), this.mats.waterStream);
      pool.position.set(vx, 0.975, 8.60);
      pool.visible = false;

      this.scene.add(basin, spout, dial, stream, pool);
      this.spaFaucetNodes[fKey] = { dial, stream, pool };

      this._registerInteractable({
        id: `faucet_${fKey}`,
        title: `${lbl} Brushed-Brass Wall Vanity Faucet`,
        getActionText: () => this.faucets[fKey] ? `Turn Off ${lbl} Vanity Faucet` : `Turn On ${lbl} Brass Vanity Faucet`,
        meshes: [spout, dial, basin],
        pos: new THREE.Vector3(vx, 1.05, 8.65),
        radius: 2.7,
        onInteract: () => this.toggleFaucet(fKey)
      });
    });

    // Walk-In Frameless Glass Rainfall Shower (East Corner x: 6.6..8.3, z: 6.8..9.0)
    const shGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.95, 2.2), this.mats.clearGlass);
    shGlass.position.set(6.55, 1.475, 7.9);
    const shFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.95, 0.05), this.mats.brushedBrass);
    shFrame.position.set(6.55, 1.475, 6.8);
    const rainHead = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 24), this.mats.brushedBrass);
    rainHead.position.set(7.45, 3.15, 7.95);
    const rainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 8), this.mats.brushedBrass);
    rainStem.position.set(7.45, 3.35, 7.95);
    const shMixer = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 16).rotateZ(Math.PI / 2), this.mats.brushedBrass);
    shMixer.position.set(8.28, 1.25, 7.95);
    this.scene.add(shGlass, shFrame, rainHead, rainStem, shMixer);

    this.showerStreaks = [];
    for (let i = 0; i < 64; i++) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.34, 5), this.mats.waterStream);
      st.visible = false;
      this.scene.add(st);
      this.showerStreaks.push({
        mesh: st,
        ox: 7.45 + (Math.random() - 0.5) * 0.36,
        oz: 7.95 + (Math.random() - 0.5) * 0.36,
        phase: Math.random(),
        speed: 1.4 + Math.random() * 0.7
      });
    }

    this._registerInteractable({
      id: 'shower_spa',
      title: 'Walk-In Brass Ceiling Rainfall Shower',
      getActionText: () => this.faucets.shower ? 'Turn Off Rainfall Shower' : 'Turn On Walk-In Rainfall Shower',
      meshes: [rainHead, shMixer, shGlass],
      pos: new THREE.Vector3(7.1, 1.4, 7.5),
      radius: 3.0,
      onInteract: () => this.toggleFaucet('shower')
    });

    const spaLight = new THREE.PointLight(0xFFE0B2, 1.6, 8.5);
    spaLight.position.set(4.6, 3.1, 6.6);
    this.scene.add(spaLight);
    this.mainLightList.push({ light: spaLight, base: 1.6 });
  }

  _buildPrivateHomeCinema() {
    // Private 4K Home Cinema (x: -6.2..+1.0, z: +3.8..+9.2)
    // Fluted Smoked-Walnut Acoustic Side & Screen Walls + Vertical Glowing Linear LED Slots!
    const cinBackWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, this.ceilH, 0.14), this.mats.flutedWalnut);
    cinBackWall.position.set(-2.55, this.ceilH * 0.5, 9.04);
    this.scene.add(cinBackWall);

    const slotMat = this._makeCoveMat(1.75);
    [-5.1, -0.1].forEach((sx) => {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.45, 0.04), slotMat);
      slot.position.set(sx, 1.55, 8.95);
      this.scene.add(slot);
    });

    // West Panoramic Twilight Window in Cinema looking directly at the Glowing Full Miami City Skyline!
    // Cut window opening on West Wall x = -6.15, z = 4.6..8.4
    const cinWinFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 3.8), this.mats.clearGlass);
    cinWinFrame.position.set(-6.08, 1.55, 6.5);
    this.scene.add(cinWinFrame);

    // Seamless 16:9 4K Cinema Wall Screen (Live Animated Procedural Film CanvasTexture!)
    this.cinemaCanvas = document.createElement('canvas');
    this.cinemaCanvas.width = 512;
    this.cinemaCanvas.height = 288;
    this.cinemaCtx = this.cinemaCanvas.getContext('2d');
    this.cinemaTex = new THREE.CanvasTexture(this.cinemaCanvas);
    this.cinemaTex.colorSpace = THREE.SRGBColorSpace;
    this._drawCinemaFrame(0);

    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(3.75, 2.15, 0.08), this.mats.darkBronze);
    screenBezel.position.set(-2.55, 1.78, 8.92);
    this.cinemaScreenMat = new THREE.MeshBasicMaterial({ map: this.cinemaTex });
    const screenSurface = new THREE.Mesh(new THREE.PlaneGeometry(3.58, 2.01), this.cinemaScreenMat);
    screenSurface.rotation.y = Math.PI; // Facing -Z toward audience!
    screenSurface.position.set(-2.55, 1.78, 8.87);
    this.scene.add(screenBezel, screenSurface);

    this.cinemaBounceLight = new THREE.PointLight(0xFF9F45, 0, 8.5);
    this.cinemaBounceLight.position.set(-2.55, 1.75, 7.4);
    this.scene.add(this.cinemaBounceLight);

    // Plush Cream Bouclé Cinema Lounge Daybeds
    [-3.55, -1.55].forEach((lx) => {
      const lounge = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.38, 1.45), this.mats.boucleCream);
      lounge.position.set(lx, 0.19, 5.85);
      lounge.castShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.36, 0.26), this.mats.boucleCream);
      back.position.set(lx, 0.52, 5.24);
      this.scene.add(lounge, back);
      this._addShadowDecal(lx, 5.85, 1.75, 1.65);
      this.colliders.push({ minX: lx - 0.82, maxX: lx + 0.82, minZ: 5.08, maxZ: 6.62 });
    });

    this._registerInteractable({
      id: 'cinema_4k',
      title: '4K Anamorphic Home Cinema Wall',
      getActionText: () => this.cinemaPlaying ? 'Stop 4K Projection & Restore Lights' : 'Play 4K Cinema Film & Dim Suite',
      meshes: [screenSurface, screenBezel],
      pos: new THREE.Vector3(-2.55, 1.5, 8.4),
      radius: 4.5,
      onInteract: () => this.toggleCinema()
    });
  }

  _drawCinemaFrame(t) {
    const ctx = this.cinemaCtx;
    if (!ctx) return;
    if (!this.cinemaPlaying) {
      ctx.fillStyle = '#0D0E12';
      ctx.fillRect(0, 0, 512, 288);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
      ctx.strokeRect(18, 18, 476, 252);
      ctx.fillStyle = 'rgba(245, 241, 234, 0.55)';
      ctx.font = '500 18px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('DESIGN VIEW • 4K ANAMORPHIC THEATER', 256, 142);
      ctx.font = '11px monospace';
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('CLICK SCREEN OR PRESS [E] TO PLAY', 256, 166);
      this.cinemaTex.needsUpdate = true;
      return;
    }

    // Cinema Golden-Hour Coastal & Desert Dunes Film Loop
    const g = ctx.createLinearGradient(0, 0, 0, 288);
    g.addColorStop(0.0, '#0C1E3A');
    g.addColorStop(0.46, '#D96B27');
    g.addColorStop(0.58, '#FFD175');
    g.addColorStop(1.0, '#2B180D');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 288);

    const sx = 256 + Math.sin(t * 0.45) * 95;
    const sy = 128 + Math.cos(t * 0.3) * 14;
    const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 110);
    sg.addColorStop(0, '#FFFDF0');
    sg.addColorStop(0.35, 'rgba(255, 198, 92, 0.72)');
    sg.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 512, 288);

    // Parallax mountain/dune ridges
    ['rgba(74, 38, 18, 0.75)', 'rgba(34, 18, 10, 0.95)'].forEach((col, layer) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 288);
      for (let x = 0; x <= 32; x++) {
        const px = (x / 32) * 512;
        const py = (182 + layer * 28) + Math.sin(x * 0.35 + t * (0.5 + layer * 0.35)) * 18;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(512, 288);
      ctx.closePath();
      ctx.fill();
    });
    this.cinemaTex.needsUpdate = true;
  }

  _buildFloorWalkCursor() {
    const ringGeo = new THREE.RingGeometry(0.18, 0.25, 32).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xF59E0B, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    this.walkRing = new THREE.Mesh(ringGeo, ringMat);
    this.walkRing.position.set(0, 0.015, 0);
    this.walkRing.visible = false;
    this.scene.add(this.walkRing);
  }

  // =========================================================================
  // PUBLIC ROOM TELEPORT & INTERACTIVE APPLIANCE TOGGLES
  // =========================================================================
  teleportToRoom(roomKey) {
    const presets = {
      reception: { x: 0.65, z: 3.05, yaw: 0.88, pitch: -0.19 },
      kitchen:   { x: 5.05, z: 1.42, yaw: Math.PI + 0.18, pitch: -0.05 }, // Facing Island Faucet, Fridge, Ovens & Cabinets!
      terrace:   { x: 1.1,  z: -4.45, yaw: 0.25, pitch: -0.04 },
      spa:       { x: 4.5,  z: 5.45, yaw: Math.PI, pitch: -0.05 },
      cinema:    { x: -2.55, z: 4.55, yaw: Math.PI, pitch: -0.03 }
    };
    const p = presets[roomKey] || presets.reception;
    if (roomKey === 'terrace' && !this.balconyDoorsOpen) {
      this.balconyDoorsOpen = true;
    }
    this.targetPos.set(p.x, this.eyeHeight, p.z);
    this.pos.copy(this.targetPos);
    this.targetYaw = p.yaw;
    this.yaw = p.yaw;
    this.targetPitch = p.pitch;
    this.pitch = p.pitch;
  }

  getCurrentRoomKey() {
    if (this.pos.z < -3.6) return 'terrace';
    if (this.pos.z > 3.8) return this.pos.x < 1.2 ? 'cinema' : 'spa';
    return this.pos.x > 1.3 ? 'kitchen' : 'reception';
  }

  getRadarCoords() {
    // Maps world x [-6.2..8.4], z [-7.2..9.2] -> SVG viewBox [4..136], [4..90]
    const ux = THREE.MathUtils.clamp((this.pos.x - (-6.2)) / 14.6, 0, 1);
    const uz = THREE.MathUtils.clamp((this.pos.z - (-7.2)) / 16.4, 0, 1);
    return {
      rx: 8 + ux * 124,
      ry: 8 + uz * 80,
      rotDeg: -THREE.MathUtils.radToDeg(this.yaw)
    };
  }

  setMainLights(on) {
    this.mainLightsOn = on;
    this.mainLightList.forEach((item) => {
      item.light.intensity = on ? item.base : 0.05;
    });
    this.chandelierCrystalMats.forEach((m) => m.color.setHex(on ? 0xFFE9BA : 0x554D42));
    if (this.kitchenPendantStrip) {
      this.kitchenPendantStrip.material.color.setHex(on ? 0xFFE6B3 : 0x4A4238);
    }
  }

  setCoveLeds(on) {
    this.coveLedsOn = on;
    this.coveLightList.forEach((item) => {
      item.light.intensity = on ? item.base : 0.0;
    });
    this.coveMatList.forEach((item) => {
      item.mat.color.copy(item.baseColor).multiplyScalar(on ? item.intensity : 0.18);
    });
  }

  toggleFaucet(which = 'kitchen') {
    this.faucets[which] = !this.faucets[which];
    const anyWater = Object.values(this.faucets).some(Boolean);
    const labels = {
      kitchen: 'Kitchen Brass Gooseneck Faucet',
      spaLeft: 'Left Spa Brass Vanity Faucet',
      spaRight: 'Right Spa Brass Vanity Faucet',
      shower: 'Walk-In Brass Rainfall Shower'
    };
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('water', anyWater, `${labels[which]} ${this.faucets[which] ? 'OPENED' : 'CLOSED'}`);
    }
    return this.faucets[which];
  }

  toggleAllRoomWater() {
    const room = this.getCurrentRoomKey();
    if (room === 'spa') {
      const next = !(this.faucets.spaLeft || this.faucets.spaRight || this.faucets.shower);
      this.faucets.spaLeft = next;
      this.faucets.spaRight = next;
      this.faucets.shower = next;
    } else {
      this.faucets.kitchen = !this.faucets.kitchen;
    }
    const anyWater = Object.values(this.faucets).some(Boolean);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('water', anyWater, anyWater ? 'Brass Faucets Running' : 'All Faucets Shut Off');
    }
  }

  toggleFridge() {
    this.fridgeOpen = !this.fridgeOpen;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('fridge', this.fridgeOpen, this.fridgeOpen ? 'Sub-Zero French-Door Fridge Opened (3°C LEDs Active)' : 'Refrigerator Doors Closed');
    }
  }

  cycleOven() {
    if (!this.ovenOn) {
      this.ovenOn = true;
      this.ovenDoorOpen = false;
    } else if (!this.ovenDoorOpen) {
      this.ovenDoorOpen = true;
    } else {
      this.ovenDoorOpen = false;
      this.ovenOn = false;
    }
    this.ovenLight.intensity = this.ovenOn ? 2.4 : 0;
    this.ovenDisplayMat.color.setHex(this.ovenOn ? 0xFFA733 : 0x332922);
    if (this.callbacks.onStateChange) {
      const msg = !this.ovenOn ? 'Gaggenau Wall Oven Off' : (this.ovenDoorOpen ? 'Wall Oven Door Opened (220°C Cavity Lit)' : 'Wall Oven Heating (220°C Convection)');
      this.callbacks.onStateChange('oven', this.ovenOn || this.cooktopOn, msg);
    }
  }

  toggleCooktop() {
    this.cooktopOn = !this.cooktopOn;
    this.inductionMat.color.setHex(this.cooktopOn ? 0xFF451A : 0x2A1816);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('oven', this.ovenOn || this.cooktopOn, this.cooktopOn ? '4-Zone Induction Cooktop Ignited' : 'Induction Cooktop Off');
    }
  }

  toggleCabinet(key, label = 'Cabinet') {
    this.cabinets[key] = !this.cabinets[key];
    const anyOpen = Object.values(this.cabinets).some(Boolean);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('cabinets', anyOpen, `${label} ${this.cabinets[key] ? 'Opened' : 'Closed'}`);
    }
  }

  toggleAllCabinets() {
    const anyOpen = Object.values(this.cabinets).some(Boolean);
    const next = !anyOpen;
    Object.keys(this.cabinets).forEach((k) => { this.cabinets[k] = next; });
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('cabinets', next, next ? 'Fluted-Oak Cabinets & Soft-Close Drawers Opened' : 'All Cabinets & Drawers Closed');
    }
  }

  toggleCurtains() {
    this.curtainsClosed = !this.curtainsClosed;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('curtains', this.curtainsClosed, this.curtainsClosed ? 'Motorized Sheer Curtains Drawn' : 'Sheer Curtains Opened');
    }
  }

  toggleBalconyDoors() {
    this.balconyDoorsOpen = !this.balconyDoorsOpen;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('balcony', this.balconyDoorsOpen, this.balconyDoorsOpen ? 'Sliding Glass Doors Open — Walk Outside Onto Sky Terrace!' : 'Balcony Glass Doors Closed');
    }
  }

  toggleCinema() {
    this.cinemaPlaying = !this.cinemaPlaying;
    this.setMainLights(!this.cinemaPlaying);
    this._drawCinemaFrame(performance.now() * 0.001);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('cinema', this.cinemaPlaying, this.cinemaPlaying ? '4K Anamorphic Cinema Playing — Lights Dimmed' : 'Cinema Standby');
    }
  }

  cycleMaterialPalette(idx) {
    this.materialIdx = idx;
    if (idx === 0) {
      // Honed Roman Travertine & Natural European Oak
      this.mats.travertine.color.setHex(0xF7F1E6);
      this.mats.oakFloor.color.setHex(0xF5EDE2);
      this.mats.flutedOak.color.setHex(0xCFA87C);
    } else if (idx === 1) {
      // Smoked Walnut & Dark Espresso Oak
      this.mats.travertine.color.setHex(0xDFD3C3);
      this.mats.oakFloor.color.setHex(0x8C6B4F);
      this.mats.flutedOak.color.setHex(0x6E4E35);
    } else {
      // Calacatta Marble & Pale Nordic Ash
      this.mats.travertine.color.setHex(0xFAFAFC);
      this.mats.oakFloor.color.setHex(0xF7F5F0);
      this.mats.flutedOak.color.setHex(0xDFCBB2);
    }
  }

  setTimeOfDay(norm) {
    this.timeNorm = Math.max(0, Math.min(1, norm));
    const sunsetW = THREE.MathUtils.smoothstep(this.timeNorm, 0.42, 0.72) * (1 - THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.95));
    const nightW = THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.96);

    const dayCol = new THREE.Color(0xFFF6EB);
    const sunsetCol = new THREE.Color(0xFFA048);
    const nightCol = new THREE.Color(0x2D4880);
    this.sunLight.color.copy(dayCol).lerp(sunsetCol, sunsetW).lerp(nightCol, nightW);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.7, 0.18, nightW);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.82, 0.25, nightW);

    const panoTint = new THREE.Color(0xFFFFFF).lerp(new THREE.Color(0xFFB878), sunsetW * 0.3).lerp(new THREE.Color(0x3B5278), nightW * 0.75);
    this.oceanCycloMat.color.copy(panoTint);
    this.cityCycloMat.color.copy(panoTint);
    this.upperSkyMat.color.copy(new THREE.Color(0x5288C4).lerp(new THREE.Color(0x3B3459), sunsetW).lerp(new THREE.Color(0x060A17), nightW));
  }

  // =========================================================================
  // COLLISION-SAFE WALKING, CLICK-TO-WALK & PROXIMITY / CLICK INTERACTION
  // =========================================================================
  _tryMoveTo(nx, nz) {
    // Clamp outer penthouse bounds
    let x = THREE.MathUtils.clamp(nx, -5.95, 8.15);
    let z = THREE.MathUtils.clamp(nz, -6.90, 8.85);
    const r = 0.32; // player body radius

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.blockingFn && !c.blockingFn()) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        // Slide smoothly along whichever axis penetrates less
        const penLeft = (x + r) - c.minX;
        const penRight = c.maxX - (x - r);
        const penTop = (z + r) - c.minZ;
        const penBot = c.maxZ - (z - r);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) x = c.minX - r;
        else if (minPen === penRight) x = c.maxX + r;
        else if (minPen === penTop) z = c.minZ - r;
        else z = c.maxZ + r;
      }
    }
    this.targetPos.x = x;
    this.targetPos.z = z;
  }

  _bindEvents() {
    let dragging = false;
    let didDrag = false;
    let sx = 0, sy = 0;
    const el = this.renderer.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      dragging = true;
      didDrag = false;
      sx = e.clientX;
      sy = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const rect = el.getBoundingClientRect();
      if (dragging) {
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) didDrag = true;
        sx = e.clientX;
        sy = e.clientY;
        this.targetYaw += dx * 0.0042;
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0034, -1.05, 0.95);
      } else if (
        e.clientX >= rect.left && e.clientX <= rect.right &&
        e.clientY >= rect.top && e.clientY <= rect.bottom &&
        e.target === el
      ) {
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this._updateHoverRaycast();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.active) { dragging = false; return; }
      if (dragging && !didDrag && e.target === el) {
        this._handleSceneClick(e);
      }
      dragging = false;
    });

    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (k === 'w') this.keys.w = true;
      if (k === 's') this.keys.s = true;
      if (k === 'a') this.keys.a = true;
      if (k === 'd') this.keys.d = true;
      if (k === 'arrowup') { this.keys.up = true; e.preventDefault(); }
      if (k === 'arrowdown') { this.keys.down = true; e.preventDefault(); }
      if (k === 'arrowleft') { this.keys.left = true; e.preventDefault(); }
      if (k === 'arrowright') { this.keys.right = true; e.preventDefault(); }
      if (k === 'shift') this.keys.shift = true;
      if (k === 'e') {
        const target = this.hoveredInteractable || this.nearbyInteractable;
        if (target) target.onInteract();
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w') this.keys.w = false;
      if (k === 's') this.keys.s = false;
      if (k === 'a') this.keys.a = false;
      if (k === 'd') this.keys.d = false;
      if (k === 'arrowup') this.keys.up = false;
      if (k === 'arrowdown') this.keys.down = false;
      if (k === 'arrowleft') this.keys.left = false;
      if (k === 'arrowright') this.keys.right = false;
      if (k === 'shift') this.keys.shift = false;
    });

    window.addEventListener('resize', () => this.resize());
  }

  _updateHoverRaycast() {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const allInteractMeshes = [];
    this.interactables.forEach((it) => allInteractMeshes.push(...it.meshes));

    const hits = this.raycaster.intersectObjects(allInteractMeshes, false);
    if (hits.length > 0 && hits[0].distance < 9.5) {
      const id = hits[0].object.userData.interactId;
      this.hoveredInteractable = this.interactables.find((x) => x.id === id) || null;
      this.renderer.domElement.style.cursor = 'pointer';
      this.walkRing.visible = false;
      return;
    }

    this.hoveredInteractable = null;

    // Check floor hit for Click-to-Walk ring!
    const floorHits = this.raycaster.intersectObjects(this.floorMeshes, false);
    if (floorHits.length > 0 && floorHits[0].distance < 16) {
      this.walkRing.position.set(floorHits[0].point.x, floorHits[0].point.y + 0.015, floorHits[0].point.z);
      this.walkRing.visible = true;
      this.renderer.domElement.style.cursor = 'pointer';
    } else {
      this.walkRing.visible = false;
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  _handleSceneClick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    const allInteractMeshes = [];
    this.interactables.forEach((it) => allInteractMeshes.push(...it.meshes));
    const hits = this.raycaster.intersectObjects(allInteractMeshes, false);

    if (hits.length > 0 && hits[0].distance < 11.5) {
      const id = hits[0].object.userData.interactId;
      const spec = this.interactables.find((x) => x.id === id);
      if (spec) {
        // If user clicked an appliance from across the room (> 2.9m away), walk right up to it AND operate it!
        const dist = this.pos.distanceTo(spec.pos);
        if (dist > 2.9) {
          const dir = new THREE.Vector3().subVectors(this.pos, spec.pos).setY(0).normalize();
          this._tryMoveTo(spec.pos.x + dir.x * 1.45, spec.pos.z + dir.z * 1.45);
        }
        spec.onInteract();
        return;
      }
    }

    // Otherwise Click-on-Floor Smooth Walk!
    const floorHits = this.raycaster.intersectObjects(this.floorMeshes, false);
    if (floorHits.length > 0 && floorHits[0].distance < 16) {
      this._tryMoveTo(floorHits[0].point.x, floorHits[0].point.z);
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

  update(dt, elapsed) {
    if (!this.active) return;

    // 1. First-Person WASD / Arrow / On-Screen Walk Pad Movement
    const speed = (this.keys.shift ? 4.8 : 3.1) * dt;
    let fwd = (this.keys.w || this.keys.up ? 1 : 0) - (this.keys.s || this.keys.down ? 1 : 0) + this.joyVec.y;
    let strafe = (this.keys.d || this.keys.right ? 1 : 0) - (this.keys.a || this.keys.left ? 1 : 0) + this.joyVec.x;

    if (Math.abs(fwd) > 0.01 || Math.abs(strafe) > 0.01) {
      const len = Math.hypot(fwd, strafe);
      if (len > 1) { fwd /= len; strafe /= len; }
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      // Camera looks along (-sinY, 0, -cosY), right vector is (cosY, 0, -sinY)
      const dx = (-sinY * fwd + cosY * strafe) * speed;
      const dz = (-cosY * fwd - sinY * strafe) * speed;
      this._tryMoveTo(this.targetPos.x + dx, this.targetPos.z + dz);
    }

    const posDamp = 1 - Math.exp(-dt * 9.5);
    const lookDamp = 1 - Math.exp(-dt * 14.0);
    const moveDelta = Math.hypot(this.targetPos.x - this.pos.x, this.targetPos.z - this.pos.z);

    this.pos.x += (this.targetPos.x - this.pos.x) * posDamp;
    this.pos.z += (this.targetPos.z - this.pos.z) * posDamp;
    // Subtle natural walking stride bob when in motion
    const strideBob = moveDelta > 0.02 ? Math.sin(elapsed * 9.5) * 0.018 * Math.min(1, moveDelta * 4) : 0;
    this.pos.y = this.eyeHeight + strideBob;

    this.yaw += (this.targetYaw - this.yaw) * lookDamp;
    this.pitch += (this.targetPitch - this.pitch) * lookDamp;

    this.camera.position.copy(this.pos);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // 2. Check Closest Walk-By Proximity Interactable (within 2.4m in front of player)
    let bestNear = null;
    let bestDist = 2.45;
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize();
    for (let i = 0; i < this.interactables.length; i++) {
      const it = this.interactables[i];
      const d = Math.hypot(it.pos.x - this.pos.x, it.pos.z - this.pos.z);
      if (d < bestDist) {
        const toObj = new THREE.Vector3(it.pos.x - this.pos.x, 0, it.pos.z - this.pos.z).normalize();
        if (lookDir.dot(toObj) > 0.32) {
          bestDist = d;
          bestNear = it;
        }
      }
    }
    this.nearbyInteractable = bestNear;

    if (this.callbacks.onPromptUpdate) {
      const activePrompt = this.hoveredInteractable || this.nearbyInteractable;
      this.callbacks.onPromptUpdate(activePrompt ? {
        title: activePrompt.title,
        action: activePrompt.getActionText()
      } : null, this.getCurrentRoomKey(), this.getRadarCoords());
    }

    // 3. Animate Articulated 3D Doors, Fridge, Ovens, Cabinets, Drawers, Curtains & Water!
    const mechDamp = 1 - Math.exp(-dt * 7.5);

    // Sub-Zero French-Door Fridge Hinges (Swing OUTWARD toward -Z into the kitchen!)
    this.fridgeAnim += ((this.fridgeOpen ? 1 : 0) - this.fridgeAnim) * mechDamp;
    this.fridgePivotL.rotation.y = this.fridgeAnim * 1.52;
    this.fridgePivotR.rotation.y = -this.fridgeAnim * 1.52;
    this.fridgeLight.intensity = this.fridgeAnim * 1.35;

    // Gaggenau Bottom-Hinged Wall Oven Door (Tilts OUTWARD & DOWNWARD toward -Z!)
    this.ovenAnim += ((this.ovenDoorOpen ? 1 : 0) - this.ovenAnim) * mechDamp;
    this.ovenDoorPivot.rotation.x = -this.ovenAnim * 1.22;

    // Fluted-Oak Upper Cabinets & Tall Pantry (Swing OUTWARD toward -Z!) + Soft-Close Drawers
    ['u1', 'u2', 'u3', 'u4', 'pantry'].forEach((k) => {
      this.cabAnims[k] += ((this.cabinets[k] ? 1 : 0) - this.cabAnims[k]) * mechDamp;
      const pv = this[`pivot_${k}`];
      if (pv) pv.pivot.rotation.y = pv.dir * (this.cabAnims[k] * 1.48);
      if (this.cabShelfLights[k]) {
        this.cabShelfLights[k].material.color.setHex(this.cabAnims[k] > 0.15 ? 0xFFD98E : 0x3D3126);
      }
    });
    ['d1', 'd2'].forEach((k) => {
      this.cabAnims[k] += ((this.cabinets[k] ? 1 : 0) - this.cabAnims[k]) * mechDamp;
      const m = this[`mesh_${k}`];
      if (m) m.position.z = this[`baseZ_${k}`] + this.cabAnims[k] * 0.44;
    });
    this.cabAnims.spaDrawer += ((this.cabinets.spaDrawer ? 1 : 0) - this.cabAnims.spaDrawer) * mechDamp;
    if (this.mesh_spaDrawer) {
      this.mesh_spaDrawer.position.z = this.baseZ_spaDrawer - this.cabAnims.spaDrawer * 0.40;
    }

    // Sliding Balcony Glass Doors & Sheer Linen Curtains
    this.balconyProgress += ((this.balconyDoorsOpen ? 1 : 0) - this.balconyProgress) * mechDamp;
    this.slidingDoors.forEach((sd, idx) => {
      sd.group.position.x = sd.baseX + (idx === 0 ? 1 : -1) * sd.slideDist * this.balconyProgress;
    });

    this.curtainProgress += ((this.curtainsClosed ? 1 : 0) - this.curtainProgress) * mechDamp;
    this.curtainMeshes.forEach((cm) => {
      cm.mesh.scale.x = 1 + this.curtainProgress * 3.6;
      cm.mesh.position.x = cm.baseX + cm.dir * this.curtainProgress * 1.45;
    });

    // Kitchen Brass Island Faucet Water Physics
    const kOn = this.faucets.kitchen;
    this.kitchenFaucetLever.rotation.z = THREE.MathUtils.lerp(this.kitchenFaucetLever.rotation.z, kOn ? -0.62 : 0, mechDamp);
    this.kitchenWaterStream.visible = kOn;
    this.kitchenSinkWater.visible = kOn;
    if (kOn) {
      const ripple = 1 + Math.sin(elapsed * 22) * 0.14;
      this.kitchenWaterStream.scale.set(ripple, 1, ripple);
      this.kitchenSinkWater.position.y = 0.72 + Math.sin(elapsed * 4) * 0.004;
    }
    this.kitchenDroplets.forEach((d) => {
      d.mesh.visible = kOn;
      if (kOn) {
        const ph = (elapsed * 2.8 + d.phase) % 1;
        d.mesh.position.set(
          Math.cos(d.angle) * ph * 0.16,
          -0.16 + Math.sin(ph * Math.PI) * 0.11,
          -0.24 + Math.sin(d.angle) * ph * 0.14
        );
      }
    });

    // Spa Dual Vanity Faucets & Walk-In Rainfall Shower
    ['spaLeft', 'spaRight'].forEach((fk) => {
      const node = this.spaFaucetNodes[fk];
      const on = this.faucets[fk];
      node.stream.visible = on;
      node.pool.visible = on;
      node.dial.rotation.z = on ? 0.8 : 0;
      if (on) {
        const rp = 1 + Math.sin(elapsed * 20) * 0.15;
        node.stream.scale.set(rp, 1, rp);
      }
    });

    const shOn = this.faucets.shower;
    this.showerStreaks.forEach((st) => {
      st.mesh.visible = shOn;
      if (shOn) {
        const pr = (st.phase + elapsed * st.speed) % 1;
        st.mesh.position.set(st.ox, 3.05 - pr * 2.9, st.oz);
      }
    });

    // Fireplaces & 4K Home Cinema Projection
    this.hearthLight.intensity = this.fireplaceOn ? 2.0 + Math.sin(elapsed * 14) * 0.35 : 0;
    this.hearthFlames.forEach((fl) => {
      fl.mesh.visible = this.fireplaceOn;
      if (this.fireplaceOn) {
        fl.mesh.scale.y = 0.75 + Math.sin(elapsed * 16 + fl.phase) * 0.35;
      }
    });

    this.terraceFireLight.intensity = this.terraceFireOn ? 1.7 + Math.cos(elapsed * 12) * 0.3 : 0;
    this.terraceFlames.forEach((fl) => {
      fl.mesh.visible = this.terraceFireOn;
      if (this.terraceFireOn) {
        fl.mesh.scale.y = 0.75 + Math.cos(elapsed * 15 + fl.phase) * 0.32;
      }
    });

    if (this.cinemaPlaying) {
      this._drawCinemaFrame(elapsed);
      this.cinemaBounceLight.intensity = 1.65 + Math.sin(elapsed * 2.2) * 0.25;
    } else {
      this.cinemaBounceLight.intensity = 0;
    }

    if (this.walkRing.visible) {
      const s = 0.92 + Math.sin(elapsed * 4.5) * 0.08;
      this.walkRing.scale.set(s, s, 1);
    }

    this.composer.render();
  }
}





