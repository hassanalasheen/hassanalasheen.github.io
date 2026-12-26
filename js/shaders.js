// ============================================================================
// DESIGN VIEW — CUSTOM GLSL GPU SHADER SUITE
// Real-Time Atmospheric Sky, Atlantic Ocean Gerstner Waves, Pool Caustics,
// & 2.5D Depth-Parallax Interior Shader with Live Sobel CAD Blueprint Pass
// ============================================================================

export const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTimeNorm;   // 0.0 (07:30) -> 0.38 (13:00) -> 0.72 (17:25 Sunset) -> 1.0 (21:30 Night)
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform float uWeather;    // 0 = clear, 1 = clouds, 2 = rain
  varying vec3 vWorldPosition;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldPosition-cameraPosition);
    float h = clamp(dir.y, -0.05, 1.0);
    float hPow = pow(max(0.0, h), 0.52);

    // Phase weights
    float morningW = 1.0 - smoothstep(0.0, 0.32, uTimeNorm);
    float dayW = smoothstep(0.12, 0.38, uTimeNorm) * (1.0 - smoothstep(0.45, 0.68, uTimeNorm));
    float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW = smoothstep(0.76, 0.96, uTimeNorm);

    vec3 zenithMorning = vec3(0.20, 0.45, 0.74);
    vec3 horizMorning  = vec3(0.84, 0.88, 0.95);

    vec3 zenithDay     = vec3(0.12, 0.40, 0.76);
    vec3 horizDay      = vec3(0.68, 0.84, 0.96);

    vec3 zenithSunset  = vec3(0.13, 0.17, 0.34);
    vec3 midSunset     = vec3(0.58, 0.35, 0.38);
    vec3 horizSunset   = vec3(0.98, 0.64, 0.34);

    vec3 zenithNight   = vec3(0.02, 0.03, 0.08);
    vec3 horizNight    = vec3(0.06, 0.10, 0.20);

    vec3 skyMorning = mix(horizMorning, zenithMorning, hPow);
    vec3 skyDay     = mix(horizDay, zenithDay, hPow);
    vec3 skySunset  = mix(horizSunset, mix(midSunset, zenithSunset, smoothstep(0.12, 0.75, h)), smoothstep(0.0, 0.42, max(0.0, h)));
    vec3 skyNight   = mix(horizNight, zenithNight, hPow);

    float wSum = max(0.001, morningW + dayW + sunsetW + nightW);
    vec3 col = (skyMorning * morningW + skyDay * dayW + skySunset * sunsetW + skyNight * nightW) / wSum;

    vec3 dawn=mix(vec3(1.05,.69,.45),vec3(.1,.36,.88),smoothstep(.02,.29,h));
    dawn=mix(dawn,vec3(.09,.24,.55),smoothstep(.32,.76,h));
    col=mix(col,dawn,dayW*.90);
    // Solar disc & atmospheric Mie glow
    float sunAmt = max(0.0, dot(dir, normalize(uSunDir)));
    float sunVis = (1.0 - nightW * 0.92) * (uWeather > 1.5 ? 0.15 : 1.0);
    vec3 sunTint = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.56, 0.20), sunsetW);
    col += sunTint * pow(sunAmt, 18.0) * 0.16 * sunVis;
    col += sunTint * pow(sunAmt, 190.0) * .66 + sunTint * smoothstep(.99987,.99997,sunAmt) * 3.0 * sunVis;

    // Procedural high-altitude clouds
    if (dir.y > 0.01) {
      vec2 cloudUV = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.012, uTime * 0.005);
      float c = fbm(cloudUV);
      float cloudCover = uWeather > 0.5 ? (uWeather > 1.5 ? 0.28 : 0.38) : 0.56;
      float cloudAlpha = smoothstep(cloudCover, cloudCover + 0.32, c) * smoothstep(0.01, 0.22, dir.y);
      vec3 cloudCol = mix(vec3(0.96, 0.97, 1.0), vec3(1.0, 0.70, 0.44), sunsetW * 0.85);
      cloudCol = mix(cloudCol, vec3(0.10, 0.13, 0.22), nightW * 0.88);
      if (uWeather > 1.5) cloudCol *= 0.52;
      col = mix(col, cloudCol, cloudAlpha * (uWeather > 0.5 ? 0.78 : 0.34));
    }

    // Subtle twilight/night stars
    if (nightW > 0.15 && dir.y > 0.12 && uWeather < 0.5) {
      float st = pow(hash(floor(dir.xz / (dir.y + 0.1) * 260.0)), 26.0);
      col += vec3(0.85, 0.92, 1.0) * st * nightW * smoothstep(0.12, 0.5, dir.y) * 0.85;
    }

    // Overcast / rain desaturation
    if (uWeather > 1.5) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(lum) * vec3(0.76, 0.83, 0.92), 0.62);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vWaveH;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.14 + uTime * 1.35) * cos(wp.z * 0.11 + uTime * 0.95) * 0.22;
    float w2 = sin(wp.x * 0.34 - uTime * 1.85 + wp.z * 0.24) * 0.09;
    float shoreDamp = smoothstep(-28.0, 20.0, wp.x); // calmer right at beach edge
    vWaveH = (w1 + w2) * shoreDamp;
    wp.y += vWaveH;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uTimeNorm;
  uniform vec3 uSunDir;
  uniform vec3 uCameraPos;
  uniform float uWeather;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vWaveH;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    // Multi-scale animated water normal
    vec2 p = vWorldPos.xz * 0.28;
    float n1 = noise(p + vec2(uTime * 0.55, uTime * 0.32));
    float n2 = noise(p * 2.4 - vec2(uTime * 0.42, uTime * 0.61));
    float n3 = noise(p * 5.8 + vec2(uTime * 0.85, -uTime * 0.45));
    vec3 N = normalize(vec3((n1 - 0.5) * 0.32 + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.14, 1.0, (n2 - 0.5) * 0.30 + (n3 - 0.5) * 0.16));

    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 L = normalize(uSunDir);
    float fresnel = pow(1.0 - max(0.0, dot(N, V)), 4.2);

    float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW = smoothstep(0.76, 0.96, uTimeNorm);

    // Coastal shallow turquoise near beach (x ~ -18) transitioning to deep Atlantic sapphire
    float shoreDist = clamp((vWorldPos.x - 14.0) / 85.0, 0.0, 1.0);
    vec3 shallowCol = vec3(0.09, 0.56, 0.58);
    vec3 deepCol    = vec3(0.03, 0.18, 0.32);
    vec3 waterBase  = mix(shallowCol, deepCol, smoothstep(0.0, 0.75, shoreDist));

    waterBase = mix(waterBase, waterBase * vec3(1.05, 0.78, 0.68), sunsetW * 0.55);
    waterBase = mix(waterBase, vec3(0.015, 0.04, 0.09), nightW * 0.86);

    vec3 skyReflect = mix(vec3(0.21, 0.39, 0.65), vec3(0.96, 0.58, 0.30), sunsetW);
    skyReflect = mix(skyReflect, vec3(0.05, 0.10, 0.22), nightW);

    vec3 col = mix(waterBase, skyReflect, clamp(fresnel * 0.78, 0.05, 0.88));

    // Golden solar glitter path across waves
    vec3 H = normalize(L + V);
    float spec = pow(max(0.0, dot(N, H)), 140.0);
    vec3 specCol = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.64, 0.26), sunsetW);
    float sunVis = (1.0 - nightW * 0.85) * (uWeather > 1.5 ? 0.18 : 1.0);
    col += specCol * spec * 1.65 * sunVis;

    // Gentle surf foam ribbon along beach shoreline
    float surfZone = 1.0 - smoothstep(0.0, 8.0, abs(vWorldPos.x-14.0));
    float surfWave = sin(vWorldPos.x * 1.2 - uTime * 2.4 + n1 * 3.2);
    float foam = surfZone * smoothstep(0.45, 0.92, surfWave) * (1.0 - nightW * 0.6);
    col = mix(col, vec3(0.94, 0.96, 0.98), foam * 0.68);

    // Distance horizon atmospheric blend
    float dist = length(vWorldPos.xz);
    float fogFactor = smoothstep(160.0, 420.0, dist);
    col = mix(col, mix(vec3(.85,.61,.51),skyReflect,nightW), fogFactor * 0.94);

    gl_FragColor = vec4(col, 0.96);
  }
`;

export const POOL_CAUSTICS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uTimeNorm;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 7.0;
    float c1 = sin(p.x * 2.4 + uTime * 1.8 + cos(p.y * 2.9 - uTime * 1.3));
    float c2 = cos(p.x * 3.1 - uTime * 1.4 + sin(p.y * 2.2 + uTime * 1.9));
    float caustic = pow(clamp((c1 + c2) * 0.5 + 0.5, 0.0, 1.0), 3.2);
    float nightW = smoothstep(0.74, 0.94, uTimeNorm);
    vec3 basePool = mix(vec3(0.10, 0.66, 0.76), vec3(0.05, 0.45, 0.68), nightW);
    vec3 glow = mix(vec3(0.68, 0.96, 1.0), vec3(0.32, 0.86, 1.0), nightW);
    vec3 col = basePool + glow * caustic * (0.42 + nightW * 0.35);
    gl_FragColor = vec4(col, 0.90);
  }
`;

export const INTERIOR_QUAD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const INTERIOR_QUAD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform sampler2D uTexCurr;
  uniform sampler2D uTexPrev;
  uniform float uTransition;
  uniform vec2 uResolution;
  uniform vec2 uTexSize;
  uniform vec2 uPan;
  uniform float uZoom;
  uniform float uTime;
  uniform float uTimeNorm;
  uniform float uLights;
  uniform float uLed;
  uniform float uMaterialIdx;
  uniform float uShellOn;
  uniform float uShellPct;
  uniform float uCinemaDim;
  varying vec2 vUv;

  vec2 coverUV(vec2 uv, vec2 res, vec2 tex, vec2 pan, float zoom) {
    float rs = res.x / max(1.0, res.y);
    float ts = tex.x / max(1.0, tex.y);
    vec2 ratio = rs > ts ? vec2(1.0, ts / rs) : vec2(rs / ts, 1.0);
    vec2 zoomed = ratio / zoom;
    vec2 maxPan = max(vec2(0.0), (vec2(1.0) - zoomed) * 0.5);
    // Subtle 2.5D spherical barrel depth warp (@webloved-inspired spatial lens feel)
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    vec2 lensWarp = centered * (1.0 - 0.035 * r2 * (zoom - 0.95));
    vec2 finalUv = (lensWarp + 0.5 - 0.5) * zoomed + 0.5 + vec2(pan.x, -pan.y) * maxPan;
    return clamp(finalUv, vec2(0.001), vec2(0.999));
  }

  void main() {
    vec2 sampleUv = coverUV(vUv, uResolution, uTexSize, uPan, uZoom);
    vec4 curr = texture2D(uTexCurr, sampleUv);
    if (uTransition < 0.999) {
      vec4 prev = texture2D(uTexPrev, sampleUv);
      curr = mix(prev, curr, smoothstep(0.0, 1.0, uTransition));
    }

    vec3 col = curr.rgb;

    // Live Material Finish Grade (0 = Honed Travertine, 1 = Smoked Walnut & Oak, 2 = Calacatta Viola)
    if (uMaterialIdx > 0.5 && uMaterialIdx < 1.5) {
      col = pow(col, vec3(1.10)) * vec3(1.02, 0.93, 0.84);
    } else if (uMaterialIdx > 1.5) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lum), col, 0.76) * vec3(1.03, 1.04, 1.07);
    }

    // Real-time architectural lighting pass (Main spots + Cove LEDs + Time of Day + Cinema Dimming)
    float expMult = 1.0;
    if (uLights < 0.5) expMult -= 0.22;
    if (uLed < 0.5) expMult -= 0.10;
    expMult *= (1.0 - uCinemaDim * 0.44);
    col *= expMult;

    // Time-of-Day physically inspired color temperature grading
    float morningW = 1.0 - smoothstep(0.0, 0.30, uTimeNorm);
    float sunsetW  = smoothstep(0.48, 0.74, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW   = smoothstep(0.76, 0.98, uTimeNorm);

    col = mix(col, col * vec3(0.92, 0.98, 1.10), morningW * 0.42);
    col += vec3(0.14, 0.07, 0.015) * sunsetW * (1.0 - length(vUv - vec2(0.55, 0.52)));
    col = mix(col, col * vec3(0.46, 0.54, 0.76), nightW * 0.62);

    // Real GPU Sobel Edge-Detection Architectural CAD Blueprint Split Wipe!
    if (uShellOn > 0.5 && vUv.x < uShellPct) {
      vec2 texel = 1.5 / uResolution;
      vec3 tl = texture2D(uTexCurr, coverUV(vUv + vec2(-texel.x,  texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 tr = texture2D(uTexCurr, coverUV(vUv + vec2( texel.x,  texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 bl = texture2D(uTexCurr, coverUV(vUv + vec2(-texel.x, -texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 br = texture2D(uTexCurr, coverUV(vUv + vec2( texel.x, -texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 gx = (tr + br) - (tl + bl);
      vec3 gy = (tl + tr) - (bl + br);
      float edge = clamp(length(gx) + length(gy), 0.0, 1.0);
      edge = smoothstep(0.08, 0.42, edge);

      // Architectural CAD Blueprint Grid
      vec2 gridPx = vUv * uResolution;
      float minorGrid = (mod(gridPx.x, 28.0) < 1.0 || mod(gridPx.y, 28.0) < 1.0) ? 0.09 : 0.0;
      float majorGrid = (mod(gridPx.x, 140.0) < 1.2 || mod(gridPx.y, 140.0) < 1.2) ? 0.20 : 0.0;

      vec3 cadBg = vec3(0.024, 0.052, 0.115) + vec3(0.0, 0.55, 0.85) * (minorGrid + majorGrid);
      vec3 cadLines = vec3(0.28, 0.86, 1.0) * edge * 1.35;
      col = cadBg + cadLines;
    }

    // Subtle cinematic vignette
    float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.28;
    col *= vig;

    gl_FragColor = vec4(col, 1.0);
  }
`;


