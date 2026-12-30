import * as THREE from 'three';
import { GATES, FINISH_S, GATE_RADIUS, PROPS, TRACK_END, trackX, trackY } from './track.js';
import { createOverlay } from './overlay.js';

export const FOG_COLOR = 0x07031c;
export const FOG_DENSITY = 0.0030;

const FOG_COLOR_OBJ = new THREE.Color(FOG_COLOR);
const UP = new THREE.Vector3(0, 1, 0);

const ROLE_COLORS = {
  future: 0x45d9ff,
  next: 0xffc857,
  passed: 0x62ffb5,
  missed: 0xff476b,
};

function posAt(s, ox, oy, out = new THREE.Vector3()) {
  return out.set(trackX(s) + ox, trackY(s) + oy, -s);
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.8)');
  g.addColorStop(0.48, 'rgba(255,255,255,0.24)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTextSprite(text, opts = {}) {
  const { w = 512, h = 128, size = 56, font = '700', pad = 0.08 } = opts;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${font} ${size}px Orbitron, sans-serif`;
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, w / 2, h / 2 + 2, w * (1 - pad * 2));
  // Thin side dashes.
  const tw = Math.min(w * (1 - pad * 2), ctx.measureText(text).width);
  const y = h / 2;
  ctx.shadowBlur = 0;
  ctx.fillRect(w / 2 - tw / 2 - 52, y - 2, 34, 4);
  ctx.fillRect(w / 2 + tw / 2 + 18, y - 2, 34, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.9,
  });
}

function makeEnvironment(renderer) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0.0, '#010006');
  sky.addColorStop(0.22, '#040119');
  sky.addColorStop(0.4, '#0d0632');
  sky.addColorStop(0.49, '#34105f');
  sky.addColorStop(0.53, '#190a3a');
  sky.addColorStop(0.7, '#070219');
  sky.addColorStop(1.0, '#020108');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  // Aurora-like nebula clouds, kept above the horizon.
  ctx.globalCompositeOperation = 'lighter';
  const blobs = [
    [130, 170, 230, 'rgba(66, 44, 235, 0.34)'],
    [410, 120, 210, 'rgba(0, 170, 255, 0.18)'],
    [760, 150, 270, 'rgba(255, 44, 180, 0.22)'],
    [930, 210, 190, 'rgba(90, 60, 255, 0.25)'],
    [280, 225, 190, 'rgba(255, 82, 190, 0.12)'],
    [600, 235, 260, 'rgba(70, 20, 220, 0.2)'],
  ];
  for (const [x, y, r, color] of blobs) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.55);
    ctx.translate(-x, -y);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Horizon bloom.
  const hg = ctx.createLinearGradient(0, 220, 0, 310);
  hg.addColorStop(0, 'rgba(120, 50, 255, 0)');
  hg.addColorStop(0.5, 'rgba(165, 85, 255, 0.35)');
  hg.addColorStop(1, 'rgba(120, 50, 255, 0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 220, 1024, 90);

  // Star field.
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 680; i++) {
    const x = rand() * 1024;
    const y = rand() * 262;
    const size = rand() < 0.9 ? rand() * 1.2 + 0.25 : rand() * 1.8 + 1.0;
    const a = 0.35 + rand() * 0.65;
    ctx.fillStyle = rand() < 0.22 ? `rgba(160,230,255,${a})` : rand() < 0.3 ? `rgba(255,180,240,${a})` : `rgba(235,240,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    if (size > 1.7) {
      ctx.fillStyle = `rgba(255,255,255,${a * 0.22})`;
      ctx.beginPath();
      ctx.arc(x, y, size * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  const skyTex = new THREE.CanvasTexture(c);
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(skyTex);
  const envMap = rt.texture;
  pmrem.dispose();
  return { skyTex, envMap };
}

// ---------- Track ribbons ----------
function makeRibbonGeometry(kind) {
  const step = 8;
  const s0 = -72;
  const s1 = TRACK_END + 32;
  const pos = [];
  const uv = [];
  const idx = [];
  let row = 0;
  for (let s = s0; s <= s1; s += step, row++) {
    const cx = trackX(s);
    const cy = trackY(s);
    const z = -s;
    const v = s / 18;
    if (kind === 'floor') {
      pos.push(cx - 19.8, cy - 6, z, cx + 19.8, cy - 6, z);
      uv.push(0, v, 1, v);
    } else if (kind === 'wallL') {
      pos.push(cx - 19.8, cy - 6, z, cx - 19.8, cy + 25, z);
      uv.push(0, v, 1, v);
    } else {
      pos.push(cx + 19.8, cy - 6, z, cx + 19.8, cy + 25, z);
      uv.push(0, v, 1, v);
    }
    if (row > 0) {
      const a0 = (row - 1) * 2;
      const b0 = a0 + 1;
      const a1 = row * 2;
      const b1 = a1 + 1;
      idx.push(a0, a1, b0, b0, a1, b1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

const FLOOR_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uBoost;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    float u = vUv.x;
    float v = vUv.y;
    float t = uTime;
    float au = abs(u - 0.5);

    vec3 col = vec3(0.008, 0.012, 0.045);
    // Subtle polished-glass banding.
    float bands = 0.5 + 0.5 * sin(v * 8.0 + sin(u * 22.0) * 0.9);
    col += vec3(0.010, 0.016, 0.052) * bands;
    float streak = pow(0.5 + 0.5 * sin(v * 2.2 + u * 30.0), 8.0);
    col += vec3(0.02, 0.025, 0.07) * streak * smoothstep(0.1, 0.45, au);

    // Longitudinal guide rails.
    float edgeRail = smoothstep(0.012, 0.0, abs(au - 0.40));
    float edgeGlow = 0.045 / (abs(au - 0.40) + 0.02);
    float innerRail = smoothstep(0.006, 0.0, abs(au - 0.265));
    float centre = smoothstep(0.005, 0.0, au);
    float centreGlow = 0.04 / (au + 0.025);

    col += vec3(0.12, 0.82, 1.45) * (edgeRail * 1.4 + edgeGlow * 0.5);
    col += vec3(0.48, 0.26, 1.15) * innerRail * 0.85;
    col += vec3(1.0, 0.28, 0.78) * (centre * 0.75 + centreGlow * 0.32);

    // Dashes along the inner lanes move toward the pilot.
    float lanePhase = fract(v * 2.4 + t * 1.7 + au * 3.0);
    float laneDash = smoothstep(0.42, 0.46, lanePhase) * smoothstep(0.54, 0.5, lanePhase);
    float laneMask = smoothstep(0.012, 0.0, abs(au - 0.14)) + smoothstep(0.012, 0.0, abs(au - 0.33));
    col += vec3(0.3, 0.55, 1.3) * laneDash * laneMask * 0.9;

    // Chevrons across the flight deck.
    float chevPhase = fract(v * 1.55 - au * 7.0 + t * 2.15);
    float chev = smoothstep(0.085, 0.0, chevPhase) * smoothstep(0.395, 0.36, au);
    vec3 chevCol = mix(vec3(0.10, 0.55, 1.15), vec3(1.0, 0.28, 0.78), 0.3 + 0.55 * u);
    col += chevCol * chev * (0.5 + uBoost * 0.9);

    // Outer edge spill from the glass walls.
    col += vec3(0.22, 0.10, 0.5) * smoothstep(0.455, 0.5, au) * 0.65;
    col += vec3(0.1, 0.55, 0.95) * smoothstep(0.48, 0.5, au) * 0.4;

    // Overdrive heat creeping down the centre line.
    col += vec3(0.8, 0.22, 0.62) * uBoost * 0.22 * exp(-au * 5.0);

    float d = distance(vWorld, cameraPosition);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d * 1.55);
    col = mix(col, uFogColor, fog);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const WALL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTint;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    float u = vUv.x;
    float v = vUv.y;
    float t = uTime;

    vec3 col = vec3(0.010, 0.015, 0.055);
    float alpha = 0.27;

    // Glass panes with slightly different tints.
    float pane = floor(u * 6.0);
    float cell = floor(v);
    float h = fract(sin(pane * 17.31 + cell * 7.13) * 43758.5453);
    col += uTint * 0.055 * h;
    col += vec3(0.02, 0.03, 0.08) * smoothstep(0.2, 0.9, u);

    // Mullions and transoms.
    float mull = smoothstep(0.475, 0.5, abs(fract(u * 6.0) - 0.5));
    float trans = smoothstep(0.482, 0.5, abs(fract(v) - 0.5));
    vec3 frameCol = mix(vec3(0.3, 0.72, 1.0), uTint, 0.62);
    col += frameCol * (mull * 0.34 + trans * 0.22);
    alpha += mull * 0.24 + trans * 0.11;

    // Neon rails.
    float lowStrip = smoothstep(0.03, 0.0, abs(u - 0.085));
    float hiStrip = smoothstep(0.024, 0.0, abs(u - 0.9));
    col += uTint * lowStrip * 2.1;
    col += vec3(1.0, 0.3, 0.82) * hiStrip * 1.15;
    alpha += lowStrip * 0.5 + hiStrip * 0.34;

    // Energy pulses racing along the corridor.
    float wave = exp(-pow(fract(v * 0.5 + t * 0.16) - 0.5, 2.0) * 34.0);
    col += uTint * wave * (0.12 + lowStrip * 1.9 + mull * 0.5);
    alpha += wave * 0.08;

    // Sweeping specular sheen.
    float sheen = exp(-pow((u - 0.5) - 0.28 * sin(v * 0.85 + t * 0.19), 2.0) * 24.0);
    col += vec3(0.12, 0.18, 0.36) * sheen * 0.6;
    alpha += sheen * 0.1;

    // Faceted diamond seams.
    float diag = smoothstep(0.035, 0.0, abs(fract((v * 2.0 + u * 1.6) * 2.0) - 0.5));
    col += uTint * diag * 0.085;
    alpha += diag * 0.045;

    float d = distance(vWorld, cameraPosition);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d * 1.55);
    col = mix(col, uFogColor, fog * 0.86);
    alpha = mix(alpha, alpha * 0.32, fog);
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------- Particle bursts ----------
class BurstPool {
  constructor(scene, glowTex, count = 9, per = 38) {
    this.pool = [];
    this.cursor = 0;
    this.per = per;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(per * 3), 3));
    for (let i = 0; i < count; i++) {
      const mat = new THREE.PointsMaterial({
        map: glowTex, size: 0.9, transparent: true, opacity: 1, depthWrite: false,
        blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false,
      });
      const points = new THREE.Points(i === 0 ? geo : geo.clone(), mat);
      points.frustumCulled = false;
      points.visible = false;
      scene.add(points);
      this.pool.push({ points, mat, geo: points.geometry, vel: new Float32Array(per * 3), life: 0, max: 1, active: false });
    }
  }

  spawn(pos, colorHex, power = 1, size = 1.0) {
    const b = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    const arr = b.geo.attributes.position.array;
    for (let i = 0; i < this.per; i++) {
      arr[i * 3] = pos.x + (Math.random() - 0.5) * 0.4;
      arr[i * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.4;
      arr[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.4;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (4 + Math.random() * 16) * power;
      b.vel[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      b.vel[i * 3 + 1] = Math.cos(phi) * speed;
      b.vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }
    b.geo.attributes.position.needsUpdate = true;
    b.mat.color.set(colorHex);
    b.mat.size = 0.85 * size;
    b.max = 0.7 + Math.random() * 0.35;
    b.life = b.max;
    b.active = true;
    b.points.visible = true;
  }

  update(dt) {
    for (const b of this.pool) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.points.visible = false;
        continue;
      }
      const arr = b.geo.attributes.position.array;
      const k = Math.exp(-dt * 1.8);
      for (let i = 0; i < this.per; i++) {
        arr[i * 3] += b.vel[i * 3] * dt;
        arr[i * 3 + 1] += b.vel[i * 3 + 1] * dt;
        arr[i * 3 + 2] += b.vel[i * 3 + 2] * dt;
        b.vel[i * 3] *= k;
        b.vel[i * 3 + 1] = b.vel[i * 3 + 1] * k - 2.0 * dt;
        b.vel[i * 3 + 2] *= k;
      }
      b.geo.attributes.position.needsUpdate = true;
      const r = b.life / b.max;
      b.mat.opacity = r * r;
    }
  }
}

export function createWorld(renderer) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  const { skyTex, envMap } = makeEnvironment(renderer);
  scene.background = skyTex;
  scene.environment = envMap;
  scene.environmentIntensity = 1.1;

  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, 650);
  scene.add(camera);

  const hemi = new THREE.HemisphereLight(0xa8bcff, 0x24104a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0x9fdfff, 1.3);
  sun.position.set(-12, 22, 8);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xff6bdc, 0.8);
  fill.position.set(14, 6, -12);
  scene.add(fill);

  const glowTex = makeGlowTexture();

  // ---------- Floor & walls ----------
  const floorMat = new THREE.ShaderMaterial({
    vertexShader: FLOOR_VERT,
    fragmentShader: FLOOR_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uBoost: { value: 0 },
      uFogColor: { value: FOG_COLOR_OBJ },
      uFogDensity: { value: FOG_DENSITY },
    },
  });
  const floor = new THREE.Mesh(makeRibbonGeometry('floor'), floorMat);
  floor.frustumCulled = false;
  scene.add(floor);

  const wallMatL = new THREE.ShaderMaterial({
    vertexShader: WALL_VERT,
    fragmentShader: WALL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(0x2bdcff) },
      uFogColor: { value: FOG_COLOR_OBJ },
      uFogDensity: { value: FOG_DENSITY },
    },
  });
  const wallMatR = new THREE.ShaderMaterial({
    vertexShader: WALL_VERT,
    fragmentShader: WALL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(0xff3fcf) },
      uFogColor: { value: FOG_COLOR_OBJ },
      uFogDensity: { value: FOG_DENSITY },
    },
  });
  const wallL = new THREE.Mesh(makeRibbonGeometry('wallL'), wallMatL);
  wallL.frustumCulled = false;
  wallL.renderOrder = 2;
  scene.add(wallL);
  const wallR = new THREE.Mesh(makeRibbonGeometry('wallR'), wallMatR);
  wallR.frustumCulled = false;
  wallR.renderOrder = 2;
  scene.add(wallR);

  // ---------- Cathedral arches ----------
  {
    const archGeo = new THREE.TorusGeometry(19.0, 0.15, 6, 56, Math.PI);
    const countEach = [];
    const positions = [];
    let i = 0;
    for (let s = 24, k = 0; s <= TRACK_END + 20; s += 34, k++, i++) {
      positions.push(s);
      const dx = (trackX(s + 3) - trackX(s - 3)) / 6;
      countEach.push({ s, ry: Math.atan2(-dx, 1), cyan: i % 2 === 0 });
    }
    for (const cyan of [true, false]) {
      const list = countEach.filter((p) => p.cyan === cyan);
      const mat = new THREE.MeshBasicMaterial({
        color: cyan ? 0x52e8ff : 0xff5bd8, transparent: true, opacity: cyan ? 0.5 : 0.4,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
      });
      const mesh = new THREE.InstancedMesh(archGeo, mat, list.length);
      const dummy = new THREE.Object3D();
      list.forEach((p, idx) => {
        dummy.position.set(trackX(p.s), trackY(p.s) + 1.0, -p.s);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.set(1, 1.06, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      scene.add(mesh);
    }
  }

  // ---------- Crystal formations behind the glass walls ----------
  {
    const rand = (() => {
      let seed = 90210;
      return () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
    })();
    const palette = [0x2fe4ff, 0x8f6bff, 0xff4fc8, 0xffb24a, 0x3f6cff, 0x4fffe0, 0xff7a4a];
    const list = [];
    for (let s = -36; s < TRACK_END + 30; s += 12) {
      for (const side of [-1, 1]) {
        // Large formations outside the corridor.
        if (rand() < 0.86) {
          const n = rand() < 0.45 ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const x = trackX(s) + side * (21.6 + rand() * 8.5 + k * 2.2);
            const height = 5 + rand() * 11;
            const rad = 1.1 + rand() * 2.0;
            list.push({
              x, y: trackY(s) - 6.6, z: -s + (rand() - 0.5) * 11, height, rad,
              yaw: rand() * 6.283, tiltX: (rand() - 0.5) * 0.28, tiltZ: (rand() - 0.5) * 0.28,
              color: palette[Math.floor(rand() * palette.length)], inner: false,
            });
          }
        }
        // Smaller shards along the inside edge of the deck.
        if (rand() < 0.58) {
          const x = trackX(s + 4) + side * (16.6 + rand() * 2.2);
          const height = 1.2 + rand() * 2.9;
          list.push({
            x, y: trackY(s) - 6.05, z: -s - 4 + (rand() - 0.5) * 8, height, rad: 0.35 + rand() * 0.55,
            yaw: rand() * 6.283, tiltX: (rand() - 0.5) * 0.35, tiltZ: (rand() - 0.5) * 0.35,
            color: palette[Math.floor(rand() * palette.length)], inner: true,
          });
        }
      }
    }
    const geo = new THREE.ConeGeometry(1, 4, 5, 1);
    geo.translate(0, 2, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.1, metalness: 0.2, envMapIntensity: 2.7,
      flatShading: true, transparent: true, opacity: 0.94,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    list.forEach((c, idx) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(c.tiltX, c.yaw, c.tiltZ);
      dummy.scale.set(c.rad, c.height / 4, c.rad);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      col.set(c.color);
      mesh.setColorAt(idx, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // ---------- Floating glass shards ----------
  {
    const rand = (() => {
      let seed = 55121;
      return () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
    })();
    const palette = [0x45e9ff, 0xff5bd8, 0xffc857, 0x8e7bff, 0x78fff0];
    const count = 260;
    const geo = new THREE.OctahedronGeometry(0.3, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: true, toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const s = 12 + (i / count) * (TRACK_END + 10) + rand() * 8;
      const ox = (rand() - 0.5) * 35;
      const oy = -4.5 + rand() * 22;
      const sc = 0.45 + rand() * 1.35;
      dummy.position.set(trackX(s) + ox, trackY(s) + oy, -s);
      dummy.rotation.set(rand() * 6.283, rand() * 6.283, rand() * 6.283);
      dummy.scale.set(sc, sc * (0.8 + rand() * 1.6), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.set(palette[Math.floor(rand() * palette.length)]);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
  }

  // ---------- Speed streaks ----------
  const LINE_COUNT = 230;
  const LINE_SPAN = 118;
  const linePositions = new Float32Array(LINE_COUNT * 2 * 3);
  const lineColors = new Float32Array(LINE_COUNT * 2 * 3);
  const lineData = [];
  {
    const rand = (() => {
      let seed = 8675309;
      return () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
    })();
    const palette = [new THREE.Color(0x9ff4ff), new THREE.Color(0xffffff), new THREE.Color(0xff8ae6), new THREE.Color(0x7f9bff)];
    for (let i = 0; i < LINE_COUNT; i++) {
      const c = palette[Math.floor(rand() * palette.length)];
      lineData.push({
        x: (rand() - 0.5) * 46, y: -7 + rand() * 28, phase: rand() * LINE_SPAN,
        len: 2.2 + rand() * 7.5,
      });
      const j = i * 6;
      lineColors[j] = c.r; lineColors[j + 1] = c.g; lineColors[j + 2] = c.b;
      lineColors[j + 3] = c.r; lineColors[j + 4] = c.g; lineColors[j + 5] = c.b;
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, toneMapped: false,
  });
  const speedLines = new THREE.LineSegments(lineGeo, lineMat);
  speedLines.frustumCulled = false;
  speedLines.renderOrder = 5;
  scene.add(speedLines);

  // ---------- Gates ----------
  const gateGeoMain = new THREE.TorusGeometry(GATE_RADIUS, 0.27, 10, 72);
  const gateGeoInner = new THREE.TorusGeometry(GATE_RADIUS - 0.44, 0.052, 6, 72);
  const gateGeoOuter = new THREE.TorusGeometry(GATE_RADIUS + 0.78, 0.062, 6, 72);
  const gateGeoDisc = new THREE.CircleGeometry(GATE_RADIUS - 0.4, 48);
  const gateGeoBolt = new THREE.BoxGeometry(0.22, 0.95, 0.26);
  const gateBoltPositions = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    gateBoltPositions.push([Math.cos(a) * (GATE_RADIUS + 1.12), Math.sin(a) * (GATE_RADIUS + 1.12), a]);
  }

  const gates = GATES.map((g, index) => {
    const group = new THREE.Group();
    const worldPos = posAt(g.s, g.x, g.y);
    group.position.copy(worldPos);
    // Match curvature slightly so the ring faces oncoming pilots.
    const dx = (trackX(g.s + 3) - trackX(g.s - 3)) / 6;
    group.rotation.y = Math.atan2(-dx, 1) * 0.75;

    const mats = {
      main: new THREE.MeshStandardMaterial({
        color: 0x10314a, emissive: 0x45d9ff, emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.24, envMapIntensity: 1.4,
      }),
      glow: new THREE.MeshBasicMaterial({ color: 0x45d9ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, toneMapped: false }),
      outer: new THREE.MeshBasicMaterial({ color: 0x45d9ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, toneMapped: false }),
      membrane: new THREE.MeshBasicMaterial({ color: 0x45d9ff, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true, toneMapped: false }),
      bolts: new THREE.MeshBasicMaterial({ color: 0x45d9ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, toneMapped: false }),
    };
    const ring = new THREE.Mesh(gateGeoMain, mats.main);
    const inner = new THREE.Mesh(gateGeoInner, mats.glow);
    const outer = new THREE.Mesh(gateGeoOuter, mats.outer);
    const membrane = new THREE.Mesh(gateGeoDisc, mats.membrane);
    membrane.renderOrder = 3;
    const bolts = new THREE.InstancedMesh(gateGeoBolt, mats.bolts, gateBoltPositions.length);
    const dummy = new THREE.Object3D();
    gateBoltPositions.forEach(([x, y, a], k) => {
      dummy.position.set(x, y, 0);
      dummy.rotation.set(0, 0, a - Math.PI / 2);
      dummy.updateMatrix();
      bolts.setMatrixAt(k, dummy.matrix);
    });
    bolts.instanceMatrix.needsUpdate = true;
    const spin = new THREE.Group();
    spin.add(bolts);
    const label = new THREE.Sprite(makeTextSprite(`GATE ${String(index + 1).padStart(2, '0')}`));
    label.position.set(0, GATE_RADIUS + 2.05, 0);
    label.scale.set(5.7, 1.42, 1);

    group.add(ring, inner, outer, membrane, spin, label);
    scene.add(group);

    return {
      ...g, index, worldPos, group, mats, ring, inner, outer, membrane, bolts, spin, label,
      role: 'future', state: 'pending', anim: 0, animKind: null, flash: 0, color: new THREE.Color(ROLE_COLORS.future),
    };
  });

  // ---------- Finish gate + Prism Core ----------
  const finishPos = posAt(FINISH_S, 0, 0);
  const finishGroup = new THREE.Group();
  finishGroup.position.copy(finishPos);
  {
    const dx = (trackX(FINISH_S + 3) - trackX(FINISH_S - 3)) / 6;
    finishGroup.rotation.y = Math.atan2(-dx, 1) * 0.75;
  }
  const finishMats = {
    main: new THREE.MeshStandardMaterial({ color: 0x4a2a20, emissive: 0xffd27a, emissiveIntensity: 2.3, metalness: 0.65, roughness: 0.2, envMapIntensity: 1.6 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, toneMapped: false }),
    outer: new THREE.MeshBasicMaterial({ color: 0xff78dd, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, toneMapped: false }),
    membrane: new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true, toneMapped: false }),
  };
  const finishRing = new THREE.Mesh(new THREE.TorusGeometry(5.75, 0.4, 12, 84), finishMats.main);
  const finishInner = new THREE.Mesh(new THREE.TorusGeometry(5.15, 0.07, 6, 84), finishMats.glow);
  const finishOuter = new THREE.Mesh(new THREE.TorusGeometry(6.65, 0.08, 6, 84), finishMats.outer);
  const finishOrbit = new THREE.Mesh(new THREE.TorusGeometry(7.4, 0.045, 6, 84), finishMats.outer);
  finishOrbit.rotation.set(0.5, 0.2, 0.35);
  const finishDisc = new THREE.Mesh(new THREE.CircleGeometry(5.1, 48), finishMats.membrane);
  const finishLabel = new THREE.Sprite(makeTextSprite('PRISM CORE', { w: 640, h: 128, size: 58 }));
  finishLabel.material.color.set(0xffe2a8);
  finishLabel.position.set(0, 5.75 + 2.25, 0);
  finishLabel.scale.set(8.4, 1.7, 1);
  finishGroup.add(finishRing, finishInner, finishOuter, finishOrbit, finishDisc, finishLabel);
  scene.add(finishGroup);

  const coreGroup = new THREE.Group();
  coreGroup.position.copy(posAt(FINISH_S + 34, 0, 0.5));
  {
    const dx = (trackX(FINISH_S + 37) - trackX(FINISH_S + 31)) / 6;
    coreGroup.rotation.y = Math.atan2(-dx, 1);
  }
  const coreCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xff9be8, emissive: 0xff4fd6, emissiveIntensity: 2.6, metalness: 0.3, roughness: 0.08,
    envMapIntensity: 2.2, flatShading: true,
  });
  const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(3.8, 0), coreCrystalMat);
  coreCrystal.scale.set(1, 2.05, 1);
  const coreWire = new THREE.Mesh(
    new THREE.OctahedronGeometry(3.95, 0),
    new THREE.MeshBasicMaterial({ color: 0x9af6ff, wireframe: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  coreWire.scale.set(1, 2.05, 1);
  const coreHaloMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff68de, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const coreHalo = new THREE.Sprite(coreHaloMat);
  coreHalo.scale.set(34, 34, 1);
  coreGroup.add(coreHalo, coreCrystal, coreWire);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(9 + i * 3.2, 0.09, 6, 84),
      new THREE.MeshBasicMaterial({ color: i === 1 ? 0xff6fdc : 0x64efff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    ring.rotation.set(0.9 + i * 0.5, 0.4 * i, 0.3 + i * 0.4);
    ring.userData.speed = 0.2 + i * 0.13;
    coreGroup.add(ring);
  }
  scene.add(coreGroup);

  // ---------- Light shards (collectibles) ----------
  const orbGeo = new THREE.OctahedronGeometry(0.58, 0);
  const orbMat = new THREE.MeshStandardMaterial({
    color: 0xffcf6a, emissive: 0xffa02e, emissiveIntensity: 2.8, metalness: 0.3, roughness: 0.16, envMapIntensity: 1.8,
  });
  const orbHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffb347, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const orbs = PROPS.orbs.map((o, index) => {
    const group = new THREE.Group();
    const basePos = posAt(o.s, o.x, o.y);
    group.position.copy(basePos);
    const mesh = new THREE.Mesh(orbGeo, orbMat);
    const halo = new THREE.Sprite(orbHaloMat);
    halo.scale.set(3.9, 3.9, 1);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.028, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    group.add(halo, mesh, ring);
    scene.add(group);
    return { ...o, index, basePos, group, mesh, ring, halo, taken: false };
  });

  // ---------- Obsidian spike clusters ----------
  const SHARDS = 5;
  const obsLayout = [
    { p: [0, 0.0, 0], r: [0, 0.2, 0], s: [1.02, 1.16, 1.02] },
    { p: [-0.95, -0.2, 0.18], r: [0.12, 0.5, 0.52], s: [0.72, 0.84, 0.72] },
    { p: [0.98, -0.25, -0.1], r: [-0.16, 1.2, -0.56], s: [0.78, 0.9, 0.78] },
    { p: [0.18, -0.38, 0.78], r: [0.5, 0.3, 0.08], s: [0.56, 0.7, 0.56] },
    { p: [-0.28, 0.38, -0.62], r: [-0.42, 0.8, 0.18], s: [0.52, 0.68, 0.52] },
  ];
  const localMats = obsLayout.map((l) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...l.r));
    m.compose(new THREE.Vector3(...l.p), q, new THREE.Vector3(...l.s));
    return m;
  });
  const wireScale = new THREE.Matrix4().makeScale(1.035, 1.02, 1.035);
  const localWireMats = localMats.map((m) => m.clone().multiply(wireScale));

  const obsGeo = new THREE.ConeGeometry(0.88, 2.65, 5, 1);
  const obsMat = new THREE.MeshPhysicalMaterial({
    color: 0x120b25, metalness: 0.55, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06,
    envMapIntensity: 2.1, emissive: 0x26001a, emissiveIntensity: 0.9, flatShading: true,
  });
  const obsWireMat = new THREE.MeshBasicMaterial({
    color: 0xff405f, wireframe: true, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: true, toneMapped: false,
  });
  const obsCount = PROPS.obstacles.length * SHARDS;
  const obsMesh = new THREE.InstancedMesh(obsGeo, obsMat, obsCount);
  const obsWire = new THREE.InstancedMesh(obsGeo, obsWireMat, obsCount);
  obsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  obsWire.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  obsMesh.frustumCulled = false;
  obsWire.frustumCulled = false;
  obsMesh.renderOrder = 1;
  obsWire.renderOrder = 4;
  scene.add(obsMesh, obsWire);

  const obsHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xff3b5e, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const obstacles = PROPS.obstacles.map((o, index) => {
    const basePos = posAt(o.s, o.x, o.y);
    const halo = new THREE.Sprite(obsHaloMat);
    halo.position.copy(basePos);
    halo.scale.set(5.6, 5.6, 1);
    scene.add(halo);
    return { ...o, index, basePos, halo, alive: true, ids: Array.from({ length: SHARDS }, (_, k) => index * SHARDS + k) };
  });

  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const dummy = new THREE.Object3D();
  const worldMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();

  function writeObstacleMatrices(ob, time) {
    if (!ob.alive) return;
    const bob = Math.sin(time * 0.95 + ob.seed) * 0.18;
    const spin = time * 0.34 + ob.seed;
    tmpPos.set(ob.basePos.x, ob.basePos.y + bob, ob.basePos.z);
    tmpEuler.set(0, spin, 0);
    tmpQuat.setFromEuler(tmpEuler);
    worldMat.compose(tmpPos, tmpQuat, tmpScale);
    for (let k = 0; k < SHARDS; k++) {
      const id = ob.ids[k];
      tmpMat.multiplyMatrices(worldMat, localMats[k]);
      obsMesh.setMatrixAt(id, tmpMat);
      tmpMat.multiplyMatrices(worldMat, localWireMats[k]);
      obsWire.setMatrixAt(id, tmpMat);
    }
    ob.halo.position.set(ob.basePos.x, ob.basePos.y + bob, ob.basePos.z);
    const hs = 5.3 + Math.sin(time * 2.1 + ob.seed) * 0.5;
    ob.halo.scale.set(hs, hs, 1);
  }

  // Initial matrices for every cluster.
  for (const ob of obstacles) writeObstacleMatrices(ob, 0);
  obsMesh.instanceMatrix.needsUpdate = true;
  obsWire.instanceMatrix.needsUpdate = true;

  // ---------- Burst pool ----------
  const bursts = new BurstPool(scene, glowTex);

  // ---------- Overlay (joystick cockpit) ----------
  const overlay = createOverlay(envMap);

  // Camera look vectors.
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  let currentRoleIndex = -1;

  function setGateRole(g, role) {
    const colorHex = ROLE_COLORS[role];
    const c = g.color.set(colorHex);
    g.role = role;
    const isNext = role === 'next';
    const passed = role === 'passed';
    const missed = role === 'missed';
    g.mats.main.color.copy(c).multiplyScalar(isNext ? 0.42 : 0.24);
    g.mats.main.emissive.copy(c);
    g.mats.main.emissiveIntensity = isNext ? 2.35 : missed ? 1.1 : passed ? 1.0 : 1.1;
    g.mats.glow.color.copy(c);
    g.mats.glow.opacity = isNext ? 0.95 : missed ? 0.5 : passed ? 0.38 : 0.5;
    g.mats.outer.color.copy(c);
    g.mats.outer.opacity = isNext ? 0.72 : missed ? 0.28 : passed ? 0.22 : 0.32;
    g.mats.membrane.color.copy(c);
    g.mats.membrane.opacity = isNext ? 0.062 : passed || missed ? 0.012 : 0.032;
    g.mats.bolts.color.copy(c);
    g.mats.bolts.opacity = isNext ? 0.95 : passed || missed ? 0.35 : 0.58;
    g.label.material.color.copy(c);
    g.label.material.opacity = isNext ? 1.0 : passed || missed ? 0.28 : 0.62;
  }

  function highlightNext(nextIndex) {
    if (nextIndex === currentRoleIndex) return;
    currentRoleIndex = nextIndex;
    gates.forEach((g, i) => {
      if (g.role === 'passed' || g.role === 'missed') return;
      setGateRole(g, i === nextIndex ? 'next' : 'future');
    });
  }

  function markGate(index, passed, perfect) {
    const g = gates[index];
    g.anim = 0.001;
    g.animKind = passed ? 'pass' : 'miss';
    g.flash = 1;
    setGateRole(g, passed ? 'passed' : 'missed');
    if (passed) {
      bursts.spawn(g.worldPos, perfect ? 0xffe6a0 : 0x62ffb5, perfect ? 2.2 : 1.5, 1.25);
      bursts.spawn(g.worldPos, 0x62dfff, 1.1, 0.9);
    } else {
      bursts.spawn(g.worldPos, 0xff476b, 1.0, 0.9);
    }
  }

  function resetRun() {
    currentRoleIndex = -1;
    gates.forEach((g) => {
      g.state = 'pending';
      g.anim = 0;
      g.animKind = null;
      g.flash = 0;
      g.group.scale.setScalar(1);
      setGateRole(g, 'future');
    });
    setGateRole(gates[0], 'next');
    currentRoleIndex = 0;

    for (const o of orbs) {
      o.taken = false;
      o.group.visible = true;
      o.group.scale.setScalar(1);
    }
    for (const ob of obstacles) {
      ob.alive = true;
      ob.halo.visible = true;
    }
    for (const ob of obstacles) writeObstacleMatrices(ob, 0);
    obsMesh.instanceMatrix.needsUpdate = true;
    obsWire.instanceMatrix.needsUpdate = true;
  }

  function collectOrb(index) {
    const o = orbs[index];
    if (o.taken) return;
    o.taken = true;
    o.group.visible = false;
    bursts.spawn(o.basePos, 0xffb347, 1.1, 0.8);
  }

  function hitObstacle(index) {
    const ob = obstacles[index];
    if (!ob.alive) return;
    ob.alive = false;
    ob.halo.visible = false;
    for (const id of ob.ids) {
      obsMesh.setMatrixAt(id, zeroMatrix);
      obsWire.setMatrixAt(id, zeroMatrix);
    }
    obsMesh.instanceMatrix.needsUpdate = true;
    obsWire.instanceMatrix.needsUpdate = true;
    bursts.spawn(ob.basePos, 0xff476b, 1.9, 1.25);
    bursts.spawn(ob.basePos, 0xb28cff, 1.1, 0.9);
  }

  function spawnCoreBurst() {
    bursts.spawn(coreGroup.position, 0xff6fde, 3.0, 1.7);
    bursts.spawn(finishPos, 0xffe6a0, 2.2, 1.3);
  }

  function resize(w, h, dpr) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    overlay.resize(w / h);
  }

  function updateCamera(s, px, py, vx, vy, joyX, joyY, boostAmt, shake, time, fovBase) {
    camPos.set(trackX(s) + px, trackY(s) + py, -s);
    if (shake > 0.001) {
      camPos.x += (Math.random() - 0.5) * shake * 0.8;
      camPos.y += (Math.random() - 0.5) * shake * 0.8;
    }
    // Subtle hover float.
    camPos.y += Math.sin(time * 2.3) * 0.025;

    ahead.set(trackX(s + 20) + px * 0.2, trackY(s + 20) + py * 0.2, -(s + 20));
    fwd.copy(ahead).sub(camPos);
    // Use the pure track tangent for a stable horizon.
    fwd.set(trackX(s + 20) - trackX(s), trackY(s + 20) - trackY(s), -20).normalize();
    right.crossVectors(fwd, UP).normalize();
    up.crossVectors(right, fwd).normalize();

    const lookSide = joyX * 2.6 + vx * 0.055;
    const lookUp = joyY * 2.2 + vy * 0.05;
    camTarget.copy(camPos).addScaledVector(fwd, 22).addScaledVector(right, lookSide).addScaledVector(up, lookUp);

    const roll = -joyX * 0.24 - vx * 0.007 + (shake > 0.001 ? (Math.random() - 0.5) * shake * 0.03 : 0);
    camUp.copy(up).multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll));
    camera.position.copy(camPos);
    camera.up.copy(camUp);
    camera.lookAt(camTarget);

    const targetFov = fovBase + boostAmt * 7 + shake * 4;
    camera.fov += (targetFov - camera.fov) * 0.12;
    camera.updateProjectionMatrix();
    return camPos;
  }

  function updateLines(s, speed, boostAmt, time) {
    const cx = camPos.x;
    const cy = camPos.y;
    const scale = 0.62 + boostAmt * 1.5 + Math.max(0, speed - 70) * 0.004;
    for (let i = 0; i < LINE_COUNT; i++) {
      const d = lineData[i];
      let rel = (d.phase - s) % LINE_SPAN;
      if (rel < 0) rel += LINE_SPAN;
      const zHead = -rel - 1.2;
      const zTail = zHead + d.len * scale;
      const j = i * 6;
      linePositions[j] = cx + d.x;
      linePositions[j + 1] = cy + d.y;
      linePositions[j + 2] = zHead;
      linePositions[j + 3] = cx + d.x;
      linePositions[j + 4] = cy + d.y;
      linePositions[j + 5] = zTail;
    }
    lineGeo.attributes.position.needsUpdate = true;
    lineMat.opacity = 0.34 + boostAmt * 0.34;
  }

  function updateAmbient(dt, time, s, speed, boostAmt) {
    floorMat.uniforms.uTime.value = time;
    floorMat.uniforms.uBoost.value = boostAmt;
    wallMatL.uniforms.uTime.value = time;
    wallMatR.uniforms.uTime.value = time;

    updateLines(s, speed, boostAmt, time);

    // Orbs.
    for (const o of orbs) {
      if (o.taken) continue;
      const bob = Math.sin(time * 2.2 + o.index * 0.9) * 0.22;
      o.group.position.set(o.basePos.x, o.basePos.y + bob, o.basePos.z);
      o.mesh.rotation.y = time * 2.1 + o.index;
      o.mesh.rotation.x = 0.35 + Math.sin(time * 1.3 + o.index) * 0.2;
      o.ring.rotation.x = Math.PI / 2 + Math.sin(time * 1.6 + o.index) * 0.5;
      o.ring.rotation.y = time * 1.4 + o.index;
      const sc = 1 + Math.sin(time * 3.1 + o.index) * 0.06;
      o.halo.scale.set(3.8 * sc, 3.8 * sc, 1);
    }

    // Obstacles.
    for (const ob of obstacles) writeObstacleMatrices(ob, time);
    obsMesh.instanceMatrix.needsUpdate = true;
    obsWire.instanceMatrix.needsUpdate = true;

    // Gates.
    for (const g of gates) {
      const active = g.role === 'next';
      g.spin.rotation.z = time * (active ? 0.55 : 0.18) + g.index;
      if (active) {
        const pulse = 1 + Math.sin(time * 4.2) * 0.014;
        g.ring.scale.setScalar(pulse);
        g.inner.scale.setScalar(1 + Math.sin(time * 5.1 + 1) * 0.012);
        g.mats.main.emissiveIntensity = 2.25 + Math.sin(time * 4.2) * 0.35;
        g.label.position.y = GATE_RADIUS + 2.05 + Math.sin(time * 2.2) * 0.16;
      } else {
        g.ring.scale.setScalar(1);
        g.inner.scale.setScalar(1);
      }
      if (g.anim > 0) {
        g.anim += dt;
        const p = Math.min(1, g.anim / 0.85);
        const ease = 1 - Math.pow(1 - p, 3);
        g.flash = 1 - ease;
        if (g.animKind === 'pass') {
          const sc = 1 + ease * 0.22;
          g.group.scale.setScalar(sc);
          g.mats.glow.opacity = (1 - p) * 0.95;
          g.mats.outer.opacity = (1 - p) * 0.7 + 0.2;
        } else {
          g.mats.glow.opacity = 0.25 + 0.35 * (1 - p);
          g.mats.main.emissiveIntensity = 1.1 + 1.2 * (1 - p);
        }
        if (p >= 1) {
          g.anim = 0;
          g.flash = 0;
          g.group.scale.setScalar(1);
          if (g.animKind === 'pass') {
            g.mats.glow.opacity = 0.3;
            g.mats.outer.opacity = 0.22;
          }
        }
      }
      g.flash = Math.max(0, g.flash - dt * 0.7);
    }

    // Finish core.
    coreGroup.rotation.y += dt * 0.34;
    coreCrystal.rotation.y += dt * 0.5;
    coreCrystal.position.y = Math.sin(time * 1.15) * 0.8;
    coreWire.position.y = coreCrystal.position.y;
    coreWire.rotation.y = -time * 0.35;
    coreCrystalMat.emissiveIntensity = 2.4 + Math.sin(time * 2.7) * 0.5;
    coreHaloMat.opacity = 0.5 + Math.sin(time * 2.1) * 0.12;
    for (const child of coreGroup.children) {
      if (child.userData.speed) {
        child.rotation.z += dt * child.userData.speed;
        child.rotation.x += dt * child.userData.speed * 0.4;
      }
    }
    finishOrbit.rotation.z = 0.35 + time * 0.22;
    const fp = 1 + Math.sin(time * 2.6) * 0.01;
    finishRing.scale.setScalar(fp);
    finishInner.scale.setScalar(1 + Math.sin(time * 4.0) * 0.02);

    bursts.update(dt);
  }

  function render() {
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(overlay.scene, overlay.camera);
  }

  return {
    scene, camera, overlay, gates, finishPos, orbs, obstacles, bursts,
    resize, updateCamera, updateAmbient, highlightNext, markGate, resetRun,
    collectOrb, hitObstacle, spawnCoreBurst, render, setGateRole,
    getCameraPosition: () => camPos,
  };
}
