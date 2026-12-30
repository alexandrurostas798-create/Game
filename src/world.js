import * as THREE from 'three';
import { SHARDS, MINES, FINISH_DIST, MAX_X } from './track.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.wrap) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = opts.aniso || 4;
  return tex;
}

// ---------- Procedural textures ----------
function makeGlowTex() {
  return makeCanvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function makeDotTex() {
  return makeCanvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
}

function makeSkyTex() {
  return makeCanvasTex(2048, 1024, (ctx, w, h) => {
    // Base gradient: abyss above, burning violet-pink horizon, deep cloud sea below.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#020110');
    g.addColorStop(0.18, '#060324');
    g.addColorStop(0.34, '#140a45');
    g.addColorStop(0.445, '#3a1478');
    g.addColorStop(0.492, '#8f2a9e');
    g.addColorStop(0.506, '#ff5fa8');
    g.addColorStop(0.523, '#ff8f8a');
    g.addColorStop(0.545, '#7a2a9e');
    g.addColorStop(0.64, '#2a1060');
    g.addColorStop(0.84, '#0c052c');
    g.addColorStop(1.0, '#030112');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Stars, mostly above the horizon.
    const rand = mulberry32(0x5c1f1e5);
    for (let i = 0; i < 1500; i++) {
      const x = 30 + rand() * (w - 60);
      const y = rand() * 512;
      const big = rand() < 0.07;
      const r = big ? 1.4 + rand() * 1.4 : 0.4 + rand() * 0.9;
      const a = 0.3 + rand() * 0.65;
      const pick = rand();
      ctx.fillStyle = pick < 0.25 ? `rgba(150,232,255,${a})` : pick < 0.45 ? `rgba(255,178,240,${a})` : `rgba(235,240,255,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (big) {
        ctx.fillStyle = `rgba(255,255,255,${a * 0.16})`;
        ctx.beginPath();
        ctx.arc(x, y, r * 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Aurora / nebula clouds using additive radial blobs.
    ctx.globalCompositeOperation = 'lighter';
    const blob = (x, y, rx, ry, color, alpha) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gr.addColorStop(0, color.replace('ALPHA', alpha));
      gr.addColorStop(1, color.replace('ALPHA', '0'));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    blob(520, 380, 420, 170, 'rgba(72,96,255,ALPHA)', 0.34);
    blob(820, 430, 380, 150, 'rgba(255,70,196,ALPHA)', 0.3);
    blob(1020, 340, 330, 140, 'rgba(80,220,255,ALPHA)', 0.2);
    blob(1320, 410, 400, 160, 'rgba(150,80,255,ALPHA)', 0.3);
    blob(1680, 360, 360, 150, 'rgba(255,90,170,ALPHA)', 0.22);
    blob(250, 440, 300, 130, 'rgba(60,200,255,ALPHA)', 0.2);
    blob(640, 300, 260, 100, 'rgba(255,150,230,ALPHA)', 0.16);
    blob(1150, 270, 300, 110, 'rgba(90,70,255,ALPHA)', 0.25);

    // Luminous horizon glow band.
    const hg = ctx.createLinearGradient(0, 452, 0, 596);
    hg.addColorStop(0, 'rgba(255,80,200,0)');
    hg.addColorStop(0.42, 'rgba(255,120,215,0.42)');
    hg.addColorStop(0.5, 'rgba(255,196,170,0.55)');
    hg.addColorStop(0.58, 'rgba(255,100,200,0.32)');
    hg.addColorStop(1, 'rgba(255,80,200,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 452, w, 144);
    blob(560, 522, 320, 46, 'rgba(255,160,210,ALPHA)', 0.5);
    blob(1040, 524, 360, 40, 'rgba(255,110,200,ALPHA)', 0.38);
    blob(1560, 520, 320, 42, 'rgba(120,200,255,ALPHA)', 0.32);

    // The Prism Moon: ringed crystal planet hanging ahead-left of the course.
    const mx = 648;
    const my = 372;
    blob(mx, my, 300, 300, 'rgba(255,130,235,ALPHA)', 0.3);
    blob(mx, my, 190, 190, 'rgba(130,225,255,ALPHA)', 0.32);

    // Back half of the ring.
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.34);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? 'rgba(255,190,250,0.5)' : i === 1 ? 'rgba(130,230,255,0.34)' : 'rgba(255,120,220,0.26)';
      ctx.lineWidth = 7 - i * 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 142 - i * 11, 30 - i * 3, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Moon disc.
    const mg = ctx.createRadialGradient(mx - 18, my - 20, 4, mx, my, 70);
    mg.addColorStop(0, 'rgba(255,255,255,1)');
    mg.addColorStop(0.35, 'rgba(214,246,255,1)');
    mg.addColorStop(0.72, 'rgba(150,190,255,0.96)');
    mg.addColorStop(1, 'rgba(190,120,255,0.9)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, 62, 0, Math.PI * 2);
    ctx.fill();
    // Facet lines on the moon.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mx - 62, my);
    ctx.lineTo(mx - 16, my - 28);
    ctx.lineTo(mx + 22, my - 44);
    ctx.moveTo(mx - 16, my - 28);
    ctx.lineTo(mx + 8, my + 18);
    ctx.lineTo(mx + 50, my + 3);
    ctx.moveTo(mx + 8, my + 18);
    ctx.lineTo(mx - 34, my + 42);
    ctx.stroke();
    // Terminator shade.
    const sg = ctx.createLinearGradient(mx - 62, my, mx + 62, my);
    sg.addColorStop(0, 'rgba(20,10,60,0)');
    sg.addColorStop(1, 'rgba(20,10,60,0.5)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(mx, my, 62, 0, Math.PI * 2);
    ctx.fill();

    // Front half of the ring.
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.34);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? 'rgba(255,210,250,0.72)' : i === 1 ? 'rgba(140,235,255,0.5)' : 'rgba(255,130,225,0.36)';
      ctx.lineWidth = 7 - i * 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 142 - i * 11, 30 - i * 3, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();

    // Faint far aurora curtain bands.
    for (let i = 0; i < 5; i++) {
      const bx = 300 + i * 340;
      ctx.strokeStyle = i % 2 ? 'rgba(110,235,255,0.1)' : 'rgba(255,120,230,0.1)';
      ctx.lineWidth = 26 + i * 6;
      ctx.beginPath();
      ctx.moveTo(bx, 330);
      ctx.bezierCurveTo(bx + 90, 250, bx + 180, 380, bx + 280, 290);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
}

function makeCloudTex(seed) {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const rand = mulberry32(seed);
    ctx.clearRect(0, 0, w, h);
    const drawSet = (ox, oy) => {
      for (let i = 0; i < 46; i++) {
        const x = ox + rand() * w;
        const y = oy + rand() * h;
        const r = 40 + rand() * 95;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const warm = rand() < 0.25;
        const a = 0.05 + rand() * 0.1;
        g.addColorStop(0, warm ? `rgba(255,170,230,${a})` : `rgba(168,150,255,${a})`);
        g.addColorStop(0.55, warm ? `rgba(230,130,230,${a * 0.5})` : `rgba(110,110,255,${a * 0.5})`);
        g.addColorStop(1, 'rgba(80,60,200,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    // Draw 3×3 wraps so the texture tiles seamlessly.
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) drawSet(ox, oy);
  }, { wrap: true });
}

function makeDeckDecalTex() {
  return makeCanvasTex(1024, 1024, (ctx, w) => {
    const c = w / 2;
    ctx.clearRect(0, 0, w, w);
    ctx.translate(c, c);
    const R = 500;
    const cyan = (a) => `rgba(110,238,255,${a})`;
    const pink = (a) => `rgba(255,120,225,${a})`;
    const white = (a) => `rgba(235,250,255,${a})`;

    // Soft radial fill so the glass has an inner glow toward the rim.
    const rg = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
    rg.addColorStop(0, 'rgba(80,200,255,0.0)');
    rg.addColorStop(0.62, 'rgba(70,180,255,0.06)');
    rg.addColorStop(0.9, 'rgba(100,225,255,0.16)');
    rg.addColorStop(1, 'rgba(100,225,255,0.0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();

    const ring = (r, lw, style) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, R * r, 0, Math.PI * 2);
      ctx.stroke();
    };
    ring(0.985, 5, cyan(0.55));
    ring(0.955, 2, white(0.4));
    ring(0.882, 3, cyan(0.55));
    ring(0.868, 1.5, pink(0.5));
    ring(0.63, 2, cyan(0.28));
    ring(0.36, 2, cyan(0.3));
    ring(0.155, 2.5, white(0.45));
    ring(0.1, 1.5, pink(0.5));

    // Compass ticks around the edge.
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const major = i % 10 === 0;
      const mid = i % 5 === 0;
      const r0 = R * (major ? 0.885 : mid ? 0.9 : 0.908);
      const r1 = R * 0.945;
      ctx.strokeStyle = major ? white(0.75) : cyan(0.42);
      ctx.lineWidth = major ? 3.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }

    // Radial guide lines.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.strokeStyle = i % 2 ? cyan(0.16) : pink(0.14);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.38, Math.sin(a) * R * 0.38);
      ctx.lineTo(Math.cos(a) * R * 0.84, Math.sin(a) * R * 0.84);
      ctx.stroke();
    }

    // Four cardinal chevrons pointing outward (readable lean reference!).
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i / 4) * Math.PI * 2);
      ctx.strokeStyle = cyan(0.75);
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const y = -R * 0.76;
      ctx.beginPath();
      ctx.moveTo(-24, y + 20);
      ctx.lineTo(0, y - 8);
      ctx.lineTo(24, y + 20);
      ctx.stroke();
      ctx.strokeStyle = pink(0.6);
      ctx.lineWidth = 5;
      const y2 = -R * 0.70;
      ctx.beginPath();
      ctx.moveTo(-18, y2 + 16);
      ctx.lineTo(0, y2 - 6);
      ctx.lineTo(18, y2 + 16);
      ctx.stroke();
      ctx.restore();
    }

    // Diamond markers at the diagonals.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.cos(a) * R * 0.76;
      const y = Math.sin(a) * R * 0.76;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = white(0.6);
      ctx.lineWidth = 3;
      ctx.strokeRect(-13, -13, 26, 26);
      ctx.fillStyle = pink(0.55);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }

    // Center prism emblem (mostly under the player's feet, visible when leaning).
    ctx.strokeStyle = white(0.6);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.1);
    ctx.lineTo(R * 0.075, 0);
    ctx.lineTo(0, R * 0.1);
    ctx.lineTo(-R * 0.075, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = cyan(0.25);
    ctx.fill();
  });
}

function probeSoftware() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { low: true, name: 'no-webgl' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return { low: /swiftshader|llvmpipe|software|basic render|mali-4/i.test(name), name };
  } catch (e) {
    return { low: true, name: 'unknown' };
  }
}

// ============================================================================
export function createWorld(canvas) {
  const params = new URLSearchParams(location.search);
  const probe = probeSoftware();
  const qParam = params.get('quality');
  const low = qParam === 'low' ? true : qParam === 'high' ? false : probe.low;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !low,
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1d0b4a, low ? 0.0021 : 0.00175);

  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.04, 2400);
  const BASE_EYE = new THREE.Vector3(0, 1.62, 0.12);
  const BASE_LOOK = -0.155;
  camera.position.copy(BASE_EYE);
  camera.rotation.x = BASE_LOOK;

  // ---------- Sky & environment ----------
  const skyTex = makeSkyTex();
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = skyTex;
  scene.backgroundIntensity = 1.0;

  let envMap = null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    envMap = pmrem.fromEquirectangular(skyTex).texture;
    pmrem.dispose();
    scene.environment = envMap;
    scene.environmentIntensity = 1.0;
  } catch (err) {
    console.warn('PMREM unavailable, falling back to raw sky env', err);
    envMap = skyTex;
  }

  const glowTex = makeGlowTex();
  const dotTex = makeDotTex();

  // ---------- Lights ----------
  const hemi = new THREE.HemisphereLight(0xb2ddff, 0x34106b, 1.15);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xdff5ff, 2.5);
  keyLight.position.set(-7, 11, 8);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xff62d6, 1.35);
  fillLight.position.set(8, 4, -3);
  scene.add(fillLight);
  const warmLight = new THREE.DirectionalLight(0xffc88a, 0.55);
  warmLight.position.set(0, 6, -10);
  scene.add(warmLight);

  // ---------- Shared materials ----------
  const glassDeckMat = new THREE.MeshPhongMaterial({
    color: 0x66d6ff,
    specular: 0xffffff,
    shininess: 190,
    envMap,
    combine: THREE.MixOperation,
    reflectivity: 0.5,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glassStickMat = new THREE.MeshPhongMaterial({
    color: 0x8fe6ff,
    specular: 0xffffff,
    shininess: 240,
    envMap,
    combine: THREE.MixOperation,
    reflectivity: 0.72,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    flatShading: true,
  });
  const glassBallMat = new THREE.MeshPhongMaterial({
    color: 0xb4f1ff,
    specular: 0xffffff,
    shininess: 260,
    envMap,
    combine: THREE.MixOperation,
    reflectivity: 0.8,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
    flatShading: true,
  });
  const darkMetalMat = new THREE.MeshPhongMaterial({
    color: 0x121c3c,
    specular: 0x9fdcff,
    shininess: 160,
    envMap,
    combine: THREE.MixOperation,
    reflectivity: 0.45,
  });
  const edgeGlowMatBase = new THREE.LineBasicMaterial({
    color: 0xc8f8ff,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // ================= PLATFORM =================
  const platformGroup = new THREE.Group();
  platformGroup.rotation.order = 'XYZ';
  scene.add(platformGroup);
  // The player's eye rides on the platform (deck-local coordinates), so the
  // joystick stays in front of you and the horizon tilts as the deck tips.
  platformGroup.add(camera);
  camera.position.copy(BASE_EYE);
  camera.rotation.set(BASE_LOOK, 0, 0);

  // Glowing decks under the glass give the platform visible thickness.
  const deckUnder = new THREE.Mesh(
    new THREE.CylinderGeometry(2.62, 2.5, 0.08, 48),
    new THREE.MeshPhongMaterial({
      color: 0x14295c, specular: 0x7fc8ff, shininess: 140, envMap,
      combine: THREE.MixOperation, reflectivity: 0.35, transparent: true, opacity: 0.72,
    })
  );
  deckUnder.position.y = -0.2;
  platformGroup.add(deckUnder);

  const deckGlass = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.72, 0.2, 64, 1, true), glassDeckMat);
  deckGlass.position.y = -0.1;
  deckGlass.renderOrder = 3;
  platformGroup.add(deckGlass);

  // Top glass skin (slightly reflective, additive rim glow handled by decal).
  const deckTop = new THREE.Mesh(
    new THREE.CircleGeometry(2.8, 72),
    new THREE.MeshPhongMaterial({
      color: 0x2aa6e8, specular: 0xffffff, shininess: 200, envMap,
      combine: THREE.MixOperation, reflectivity: 0.38,
      transparent: true, opacity: 0.24, depthWrite: false,
    })
  );
  deckTop.rotation.x = -Math.PI / 2;
  deckTop.position.y = 0.002;
  deckTop.renderOrder = 2;
  platformGroup.add(deckTop);

  const decalTex = makeDeckDecalTex();
  const decalMat = new THREE.MeshBasicMaterial({
    map: decalTex,
    color: 0xbff4ff,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const deckDecal = new THREE.Mesh(new THREE.CircleGeometry(2.79, 96), decalMat);
  deckDecal.rotation.x = -Math.PI / 2;
  deckDecal.position.y = 0.012;
  deckDecal.renderOrder = 4;
  platformGroup.add(deckDecal);

  // Rim structure.
  const rimMetal = new THREE.Mesh(new THREE.TorusGeometry(2.82, 0.085, 10, 96), darkMetalMat);
  rimMetal.rotation.x = Math.PI / 2;
  rimMetal.position.y = -0.01;
  platformGroup.add(rimMetal);

  const rimGlowMat = new THREE.MeshBasicMaterial({
    color: 0x4feaff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(2.88, 0.028, 8, 120), rimGlowMat);
  rimGlow.rotation.x = Math.PI / 2;
  rimGlow.position.y = 0.02;
  platformGroup.add(rimGlow);

  const rimPinkMat = new THREE.MeshBasicMaterial({
    color: 0xff58d6, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  for (const [rot, len] of [[0.5, 1.5], [2.6, 1.1], [4.3, 1.35]]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(2.97, 0.02, 6, 56, len), rimPinkMat);
    arc.rotation.x = Math.PI / 2;
    arc.rotation.z = rot;
    arc.position.y = 0.035;
    platformGroup.add(arc);
  }

  // Rim crystal nodes — peripheral tilt references.
  const nodeGeo = new THREE.OctahedronGeometry(0.105, 0);
  const nodeMats = [
    new THREE.MeshBasicMaterial({ color: 0x5ff0ff, toneMapped: false }),
    new THREE.MeshBasicMaterial({ color: 0xff68da, toneMapped: false }),
  ];
  const nodeBaseColors = [new THREE.Color(0x5ff0ff), new THREE.Color(0xff68da)];
  const nodeMeshes = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const m = new THREE.Mesh(nodeGeo, nodeMats[i % 2]);
    m.position.set(Math.cos(a) * 2.84, 0.085, Math.sin(a) * 2.84);
    m.scale.set(0.8, 1.35, 0.8);
    m.rotation.y = a;
    platformGroup.add(m);
    nodeMeshes.push(m);
  }

  // Perimeter glow sprites for bloom.
  const edgeSpriteMats = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const mat = new THREE.SpriteMaterial({
      map: glowTex, color: 0x49e6ff, transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(Math.cos(a) * 2.86, 0.03, Math.sin(a) * 2.86);
    sp.scale.set(1.35, 1.35, 1);
    platformGroup.add(sp);
    edgeSpriteMats.push(mat);
  }

  // Underside: levitation lens, gyro rings and thruster glows.
  const underGlowMat = new THREE.MeshBasicMaterial({
    color: 0x3fe4ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const underLens = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), underGlowMat);
  underLens.position.y = -0.82;
  underLens.scale.set(1.0, 1.25, 1.0);
  platformGroup.add(underLens);

  const underRingMat = new THREE.MeshBasicMaterial({
    color: 0x4fe6ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const underRingA = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.035, 6, 64), underRingMat);
  underRingA.rotation.x = Math.PI / 2;
  underRingA.position.y = -0.5;
  platformGroup.add(underRingA);
  const underRingB = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.028, 6, 72), underRingMat);
  underRingB.rotation.x = Math.PI / 2;
  underRingB.position.y = -0.68;
  platformGroup.add(underRingB);

  const underHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0x39dcff, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const underHalo = new THREE.Sprite(underHaloMat);
  underHalo.position.set(0, -0.7, 0);
  underHalo.scale.set(7.5, 7.5, 1);
  platformGroup.add(underHalo);

  // Soft deck point lights: cyan glow from below, the joystick sits in a crisp key light.
  const deckLight = new THREE.PointLight(0x46e2ff, 9, 8, 2);
  deckLight.position.set(0, 0.55, 0.4);
  platformGroup.add(deckLight);
  const underLight = new THREE.PointLight(0x3fd8ff, 7, 8, 2);
  underLight.position.set(0, -0.9, 0);
  platformGroup.add(underLight);
  const accentLight = new THREE.PointLight(0xff5ed6, 2.4, 5, 2);
  accentLight.position.set(1.9, 1.2, -1.6);
  platformGroup.add(accentLight);

  // ================= GLASS JOYSTICK CONSOLE =================
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(0, 0, -0.95);
  platformGroup.add(consoleGroup);

  // Soft contact shadow on the glass.
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 32),
    new THREE.MeshBasicMaterial({ color: 0x03041a, transparent: true, opacity: 0.45, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.scale.set(1, 1.15, 1);
  contactShadow.position.set(0, 0.008, 0.02);
  consoleGroup.add(contactShadow);

  // Plinth + stepped base.
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.4, 0.1, 36), darkMetalMat);
  plinth.position.y = 0.05;
  consoleGroup.add(plinth);
  const plinthTier = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.3, 0.13, 28), darkMetalMat);
  plinthTier.position.y = 0.165;
  consoleGroup.add(plinthTier);

  const baseRingMat = new THREE.MeshBasicMaterial({
    color: 0x54ecff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.348, 0.017, 6, 56), baseRingMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.104;
  consoleGroup.add(baseRing);
  const baseRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.01, 6, 48), baseRingMat);
  baseRing2.rotation.x = Math.PI / 2;
  baseRing2.position.y = 0.234;
  consoleGroup.add(baseRing2);

  // Faceted glass pedestal.
  const pedestalProfile = [
    new THREE.Vector2(0.2, 0.16),
    new THREE.Vector2(0.235, 0.2),
    new THREE.Vector2(0.17, 0.27),
    new THREE.Vector2(0.105, 0.4),
    new THREE.Vector2(0.1, 0.52),
    new THREE.Vector2(0.15, 0.6),
    new THREE.Vector2(0.188, 0.64),
    new THREE.Vector2(0.188, 0.69),
    new THREE.Vector2(0.155, 0.725),
  ];
  const pedestalGeo = new THREE.LatheGeometry(pedestalProfile, 10, Math.PI / 10);
  const pedestal = new THREE.Mesh(pedestalGeo, glassStickMat);
  pedestal.renderOrder = 6;
  consoleGroup.add(pedestal);
  const pedestalEdges = new THREE.LineSegments(new THREE.EdgesGeometry(pedestalGeo, 24), edgeGlowMatBase);
  pedestalEdges.renderOrder = 7;
  consoleGroup.add(pedestalEdges);

  // Inner light vein in the pedestal.
  const veinMat = new THREE.MeshBasicMaterial({
    color: 0x4ceaff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const vein = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.48, 8), veinMat);
  vein.position.y = 0.44;
  consoleGroup.add(vein);
  const veinCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.062, 0), veinMat);
  veinCrystal.position.y = 0.44;
  veinCrystal.scale.set(0.8, 1.5, 0.8);
  consoleGroup.add(veinCrystal);

  // Gimbal collar.
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.036, 10, 44), darkMetalMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.745;
  consoleGroup.add(collar);
  const collarGlowMat = new THREE.MeshBasicMaterial({
    color: 0x58eeff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const collarGlow = new THREE.Mesh(new THREE.TorusGeometry(0.252, 0.013, 6, 48), collarGlowMat);
  collarGlow.rotation.x = Math.PI / 2;
  collarGlow.position.y = 0.75;
  consoleGroup.add(collarGlow);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.135, 0.085, 24), darkMetalMat);
  cup.position.y = 0.78;
  consoleGroup.add(cup);
  // Little U-joint pins on the collar.
  const pinGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.5, 12);
  const pinA = new THREE.Mesh(pinGeo, darkMetalMat);
  pinA.rotation.z = Math.PI / 2;
  pinA.position.y = 0.752;
  consoleGroup.add(pinA);
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), darkMetalMat);
    cap.position.set(sx * 0.25, 0.752, 0);
    consoleGroup.add(cap);
  }

  // ---------- The stick itself ----------
  const PIVOT_Y = 0.79;
  const pivot = new THREE.Group();
  pivot.position.set(0, PIVOT_Y, 0);
  consoleGroup.add(pivot);

  // Gimbal boot.
  const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.105, 0.075, 20), darkMetalMat);
  boot.position.y = 0.005;
  pivot.add(boot);
  const bootRingMat = new THREE.MeshBasicMaterial({
    color: 0x63f1ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const bootRing = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.011, 6, 32), bootRingMat);
  bootRing.rotation.x = Math.PI / 2;
  bootRing.position.y = 0.045;
  pivot.add(bootRing);

  // Faceted glass shaft.
  const shaftProfile = [
    new THREE.Vector2(0.058, 0.05),
    new THREE.Vector2(0.068, 0.075),
    new THREE.Vector2(0.05, 0.14),
    new THREE.Vector2(0.044, 0.22),
    new THREE.Vector2(0.058, 0.285),
    new THREE.Vector2(0.075, 0.325),
    new THREE.Vector2(0.04, 0.36),
  ];
  const shaftGeo = new THREE.LatheGeometry(shaftProfile, 8, Math.PI / 8);
  const shaft = new THREE.Mesh(shaftGeo, glassStickMat);
  shaft.renderOrder = 8;
  pivot.add(shaft);
  const shaftEdges = new THREE.LineSegments(new THREE.EdgesGeometry(shaftGeo, 26), edgeGlowMatBase);
  shaftEdges.renderOrder = 9;
  pivot.add(shaftEdges);

  // Inner light core running up the shaft.
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x52edff, toneMapped: false });
  const coreMatSoft = new THREE.MeshBasicMaterial({
    color: 0x52edff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const coreLine = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.28, 8), coreMatSoft);
  coreLine.position.y = 0.2;
  pivot.add(coreLine);
  const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), coreMat);
  coreOrb.position.y = 0.3;
  pivot.add(coreOrb);

  // Crystal ball top.
  const BALL_Y = 0.405;
  const ballGeo = new THREE.IcosahedronGeometry(0.108, 0);
  const ball = new THREE.Mesh(ballGeo, glassBallMat);
  ball.position.y = BALL_Y;
  ball.renderOrder = 10;
  pivot.add(ball);
  const ballEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(ballGeo, 10),
    new THREE.LineBasicMaterial({ color: 0xd8fbff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ballEdges.position.y = BALL_Y;
  ballEdges.renderOrder = 11;
  pivot.add(ballEdges);

  const ballCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 1), coreMat);
  ballCore.position.y = BALL_Y;
  pivot.add(ballCore);
  const ballHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0x55efff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const ballHalo = new THREE.Sprite(ballHaloMat);
  ballHalo.position.set(0, BALL_Y, 0);
  ballHalo.scale.set(0.78, 0.78, 1);
  pivot.add(ballHalo);

  // Orbiting gimbal rings around the crystal ball.
  const orbitMatA = new THREE.MeshBasicMaterial({
    color: 0x5cf0ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const orbitMatB = new THREE.MeshBasicMaterial({
    color: 0xff62db, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const orbitA = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.007, 6, 44), orbitMatA);
  orbitA.position.y = BALL_Y;
  orbitA.rotation.x = 1.15;
  pivot.add(orbitA);
  const orbitB = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.006, 6, 44, Math.PI * 1.35), orbitMatB);
  orbitB.position.y = BALL_Y;
  orbitB.rotation.set(0.55, 0.4, 0.6);
  pivot.add(orbitB);

  const stickLight = new THREE.PointLight(0x52eaff, 1.4, 2.6, 2);
  stickLight.position.set(0, BALL_Y, 0.08);
  pivot.add(stickLight);

  // ================= SHARDS =================
  const shardGeo = new THREE.OctahedronGeometry(0.5, 0);
  function buildShardLayer(list, color, emissive, glowColor) {
    const mat = new THREE.MeshPhongMaterial({
      color, emissive, emissiveIntensity: 0.95, specular: 0xffffff, shininess: 220,
      envMap, combine: THREE.MixOperation, reflectivity: 0.35, flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(shardGeo, mat, Math.max(1, list.length));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    if (list.length === 0) mesh.visible = false;
    scene.add(mesh);
    return { mesh, list, glowPoints: [] };
  }
  const normalList = SHARDS.filter((s) => !s.gold);
  const goldList = SHARDS.filter((s) => s.gold);
  const shardLayers = [
    buildShardLayer(normalList, 0x9df4ff, 0x2fb8e8, 0x6ff0ff),
    buildShardLayer(goldList, 0xffd978, 0xb0721a, 0xffd070),
  ];
  // Glow points for all shards (one draw call each).
  const shardGlowCount = SHARDS.length;
  const shardGlowPos = new Float32Array(shardGlowCount * 3);
  const shardGlowCol = new Float32Array(shardGlowCount * 3);
  const shardGlowBaseCol = new Float32Array(shardGlowCount * 3);
  {
    const cCyan = new THREE.Color(0x63ecff);
    const cGold = new THREE.Color(0xffcf66);
    SHARDS.forEach((s, i) => {
      const c = s.gold ? cGold : cCyan;
      shardGlowBaseCol[i * 3] = c.r; shardGlowBaseCol[i * 3 + 1] = c.g; shardGlowBaseCol[i * 3 + 2] = c.b;
      shardGlowCol.set([c.r, c.g, c.b], i * 3);
      shardGlowPos.set([s.x, s.y, -s.s], i * 3);
    });
  }
  const shardGlowGeo = new THREE.BufferGeometry();
  shardGlowGeo.setAttribute('position', new THREE.BufferAttribute(shardGlowPos, 3));
  shardGlowGeo.setAttribute('color', new THREE.BufferAttribute(shardGlowCol, 3));
  const shardGlowMat = new THREE.PointsMaterial({
    map: dotTex, size: 2.9, sizeAttenuation: true, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, toneMapped: false, fog: false,
  });
  const shardGlow = new THREE.Points(shardGlowGeo, shardGlowMat);
  shardGlow.frustumCulled = false;
  scene.add(shardGlow);

  // ================= STORM MINES =================
  const mines = MINES.map((m) => {
    const group = new THREE.Group();
    group.position.set(m.x, m.y, -m.s);
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.72, 0),
      new THREE.MeshPhongMaterial({
        color: 0x1c0f3d, emissive: 0xff2f8f, emissiveIntensity: 0.55, specular: 0xffa6e2,
        shininess: 180, envMap, combine: THREE.MixOperation, reflectivity: 0.3, flatShading: true,
      })
    );
    core.scale.set(1, 1.25, 1);
    group.add(core);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.08, 0.045, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xff4aa8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    group.add(ring);
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.34, 0.016, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd0f0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    ring2.rotation.x = 1.1;
    group.add(ring2);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff3d9a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    halo.scale.set(3.6, 3.6, 1);
    group.add(halo);
    scene.add(group);
    return { group, core, ring, ring2, halo, m, seed: (m.id * 1.7) % 6.28 };
  });

  // ================= FINISH SPIRE =================
  const spire = new THREE.Group();
  spire.position.set(0, 0, -(FINISH_DIST + 62));
  scene.add(spire);

  const spireProfile = [
    new THREE.Vector2(0.2, 0), new THREE.Vector2(3.4, 6), new THREE.Vector2(5.6, 13),
    new THREE.Vector2(7.4, 23), new THREE.Vector2(5.2, 32), new THREE.Vector2(2.8, 39), new THREE.Vector2(0.2, 48),
  ];
  const spireCrystal = new THREE.Mesh(
    new THREE.LatheGeometry(spireProfile, 8, Math.PI / 8),
    new THREE.MeshPhongMaterial({
      color: 0x9feeff, emissive: 0x2fc4ff, emissiveIntensity: 0.8, specular: 0xffffff, shininess: 240,
      envMap, combine: THREE.MixOperation, reflectivity: 0.5, flatShading: true, transparent: true, opacity: 0.92,
      fog: false, depthWrite: false,
    })
  );
  spire.add(spireCrystal);
  const spireCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(3.4, 0),
    new THREE.MeshBasicMaterial({ color: 0xe8fdff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })
  );
  spireCore.position.y = 23;
  spireCore.scale.set(1, 4.4, 1);
  spire.add(spireCore);
  const spireHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0x8fefff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  });
  const spireHalo = new THREE.Sprite(spireHaloMat);
  spireHalo.position.y = 25;
  spireHalo.scale.set(130, 130, 1);
  spire.add(spireHalo);
  const spireHaloSmall = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xff8be6, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  }));
  spireHaloSmall.position.y = 23;
  spireHaloSmall.scale.set(52, 52, 1);
  spire.add(spireHaloSmall);

  const spireRingMatA = new THREE.MeshBasicMaterial({ color: 0x6cf2ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const spireRingMatB = new THREE.MeshBasicMaterial({ color: 0xff74dd, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const spireRingA = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.32, 6, 80), spireRingMatA);
  spireRingA.position.y = 23;
  spireRingA.rotation.x = 1.15;
  spire.add(spireRingA);
  const spireRingB = new THREE.Mesh(new THREE.TorusGeometry(22, 0.24, 6, 80), spireRingMatB);
  spireRingB.position.y = 21;
  spireRingB.rotation.x = 1.32;
  spireRingB.rotation.y = 0.5;
  spire.add(spireRingB);

  for (const [sx, sc, col, emi] of [[-15, 0.55, 0xff7ae0, 0xb52cff], [15, 0.6, 0x8fe9ff, 0x1e9cff]]) {
    const side = new THREE.Mesh(
      new THREE.LatheGeometry(spireProfile.map((p) => new THREE.Vector2(p.x * 0.55, p.y * sc)), 6),
      new THREE.MeshPhongMaterial({
        color: col, emissive: emi, emissiveIntensity: 0.8, specular: 0xffffff, shininess: 200,
        envMap, combine: THREE.MixOperation, reflectivity: 0.4, flatShading: true, transparent: true, opacity: 0.85, fog: false, depthWrite: false,
      })
    );
    side.position.set(sx, 1, 6);
    spire.add(side);
  }
  const spireIsland = new THREE.Mesh(
    new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshPhongMaterial({ color: 0x1c1150, emissive: 0x2c1c86, emissiveIntensity: 0.5, specular: 0x9f8cff, shininess: 120, flatShading: true, fog: false })
  );
  spireIsland.position.y = -9;
  spireIsland.scale.set(17, 8, 17);
  spire.add(spireIsland);

  // Finish line strip + twin beacon pillars.
  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * MAX_X + 6, 2.2),
    new THREE.MeshBasicMaterial({ color: 0x8ff4ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0, -FINISH_DIST);
  scene.add(finishStrip);
  const pillarMat = new THREE.MeshBasicMaterial({ color: 0x7df1ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  for (const sx of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 26, 8), pillarMat);
    pillar.position.set(sx * 14, 6, -FINISH_DIST);
    scene.add(pillar);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0x7df1ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    }));
    glow.position.set(sx * 14, 8, -FINISH_DIST);
    glow.scale.set(16, 16, 1);
    scene.add(glow);
  }

  // ================= FLOATING CRYSTAL SCENERY =================
  const decorRand = mulberry32(0xc0ffee);
  const crystalCount = low ? 54 : 112;
  const crystalGeo = new THREE.OctahedronGeometry(1, 0);
  const crystalMat = new THREE.MeshPhongMaterial({
    color: 0xffffff, specular: 0xffffff, shininess: 120, envMap,
    combine: THREE.MixOperation, reflectivity: 0.34, flatShading: true,
    transparent: true, opacity: 0.92,
  });
  const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, crystalCount);
  const crystalPalette = [
    0x5b3df5, 0x26c9ff, 0xff4fd0, 0x7a5cff, 0x35218f, 0xffb347, 0x9d7bff, 0x19a4e8,
  ].map((h) => new THREE.Color(h));
  const glowPositions = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < crystalCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const nearCorridor = decorRand() < 0.24;
    const x = side * (nearCorridor ? 18 + decorRand() * 14 : 32 + decorRand() * 62);
    const y = nearCorridor ? -12 + decorRand() * 30 : -22 + decorRand() * 52;
    const z = -(24 + decorRand() * 2480);
    const s = 1.4 + decorRand() * 4.6;
    dummy.position.set(x, y, z);
    dummy.rotation.set((decorRand() - 0.5) * 0.8, decorRand() * Math.PI * 2, (decorRand() - 0.5) * 0.8);
    dummy.scale.set(s, s * (1.7 + decorRand() * 2.4), s * (0.7 + decorRand() * 0.7));
    dummy.updateMatrix();
    crystals.setMatrixAt(i, dummy.matrix);
    col.copy(crystalPalette[Math.floor(decorRand() * crystalPalette.length)]);
    crystals.setColorAt(i, col);
    if (i % 5 === 0) glowPositions.push(x, y, z, col.r, col.g, col.b);
  }
  crystals.instanceMatrix.needsUpdate = true;
  if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
  crystals.frustumCulled = false;
  scene.add(crystals);

  const crystalGlowGeo = new THREE.BufferGeometry();
  crystalGlowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPositions.filter((_, i) => i % 6 < 3), 3));
  crystalGlowGeo.setAttribute('color', new THREE.Float32BufferAttribute(glowPositions.filter((_, i) => i % 6 >= 3), 3));
  const crystalGlows = new THREE.Points(crystalGlowGeo, new THREE.PointsMaterial({
    map: dotTex, size: low ? 10 : 14, sizeAttenuation: true, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, toneMapped: false,
  }));
  crystalGlows.frustumCulled = false;
  scene.add(crystalGlows);

  // Corridor boundary buoys (cyan left, pink right) — speed + bounds reference.
  const buoyCount = 64;
  const buoyGeo = new THREE.OctahedronGeometry(0.55, 0);
  const buoys = new THREE.InstancedMesh(buoyGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  }), buoyCount);
  const cLeft = new THREE.Color(0x4fe8ff);
  const cRight = new THREE.Color(0xff5bd8);
  for (let i = 0; i < buoyCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const s = 24 + Math.floor(i / 2) * 70;
    dummy.position.set(side * (MAX_X + 2.4), 0.2, -s);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.9, 1.8, 0.9);
    dummy.updateMatrix();
    buoys.setMatrixAt(i, dummy.matrix);
    buoys.setColorAt(i, side < 0 ? cLeft : cRight);
  }
  buoys.instanceMatrix.needsUpdate = true;
  if (buoys.instanceColor) buoys.instanceColor.needsUpdate = true;
  buoys.frustumCulled = false;
  scene.add(buoys);

  // ================= CLOUD SEA =================
  const cloudLayers = [];
  const cloudDefs = low
    ? [{ y: -42, opacity: 0.72, color: 0x6f56e6, repeat: 2.4, speed: 0.006, size: 1500 }]
    : [
        { y: -36, opacity: 0.34, color: 0xb388ff, repeat: 3.0, speed: 0.009, size: 1300 },
        { y: -43, opacity: 0.62, color: 0x7658ec, repeat: 2.2, speed: 0.005, size: 1650 },
        { y: -52, opacity: 0.75, color: 0x4a34b8, repeat: 1.7, speed: -0.004, size: 2000 },
      ];
  cloudDefs.forEach((def, i) => {
    const tex = makeCloudTex(900 + i * 37);
    tex.repeat.set(def.repeat, def.repeat);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(def.size, def.size),
      new THREE.MeshBasicMaterial({
        map: tex, color: def.color, transparent: true, opacity: def.opacity, depthWrite: false, fog: false, toneMapped: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = -2;
    scene.add(mesh);
    cloudLayers.push({ mesh, tex, speed: def.speed, y: def.y, size: def.size });
  });

  // ================= PUBIC / FX POOLS =================
  const localGroup = new THREE.Group();
  scene.add(localGroup);

  // Speed streaks around the camera (world-space, not attached to tilt).
  const streakGeo = new THREE.BufferGeometry();
  const streakCount = low ? 64 : 128;
  const streakArr = new Float32Array(streakCount * 6);
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakArr, 3));
  const streakMat = new THREE.LineBasicMaterial({
    color: 0xaef2ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  });
  const streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  localGroup.add(streaks);
  const streakState = [];
  const sRand = mulberry32(0x57ea4);
  for (let i = 0; i < streakCount; i++) {
    streakState.push({ x: (sRand() * 2 - 1) * 17, y: -7 + sRand() * 19, z: -54 + sRand() * 57, len: 0.7 + sRand() * 1.3 });
  }

  // Ambient drifting motes.
  let moteGeo = null;
  let moteMat = null;
  if (!low) {
    const moteCount = 130;
    const mp = new Float32Array(moteCount * 3);
    const mRand = mulberry32(0x3d057);
    for (let i = 0; i < moteCount; i++) {
      mp[i * 3] = (mRand() * 2 - 1) * 16;
      mp[i * 3 + 1] = -5 + mRand() * 14;
      mp[i * 3 + 2] = -24 + mRand() * 25;
    }
    moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    moteMat = new THREE.PointsMaterial({
      map: dotTex, color: 0x9fdcff, size: 0.16, sizeAttenuation: true, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.frustumCulled = false;
    localGroup.add(motes);
  }

  // Wind streaks (show direction + strength of gusts across the view).
  const windGeo = new THREE.BufferGeometry();
  const windCount = low ? 46 : 88;
  const windArr = new Float32Array(windCount * 6);
  windGeo.setAttribute('position', new THREE.BufferAttribute(windArr, 3));
  const windMat = new THREE.LineBasicMaterial({
    color: 0xffe1f7, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  });
  const windLines = new THREE.LineSegments(windGeo, windMat);
  windLines.frustumCulled = false;
  localGroup.add(windLines);
  const wRand = mulberry32(0x91d);
  const windState = [];
  for (let i = 0; i < windCount; i++) {
    windState.push({ x: (wRand() * 2 - 1) * 12, y: -5 + wRand() * 13, z: -16 + wRand() * 16 });
  }

  // Burst particle pool.
  const BURST_MAX = 220;
  const burstPos = new Float32Array(BURST_MAX * 3);
  const burstCol = new Float32Array(BURST_MAX * 3);
  const burstVel = new Float32Array(BURST_MAX * 3);
  const burstLife = new Float32Array(BURST_MAX);
  for (let i = 0; i < BURST_MAX; i++) burstPos[i * 3 + 1] = -9999;
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  burstGeo.setAttribute('color', new THREE.BufferAttribute(burstCol, 3));
  const burstMat = new THREE.PointsMaterial({
    map: dotTex, size: 0.62, sizeAttenuation: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, toneMapped: false, fog: false,
  });
  const bursts = new THREE.Points(burstGeo, burstMat);
  bursts.frustumCulled = false;
  scene.add(bursts);
  let burstCursor = 0;
  const tmpCol = new THREE.Color();
  const BURST_COLORS = {
    shard: [0x8ff4ff, 0xffffff, 0x5fe4ff],
    gold: [0xffd166, 0xfff2b0, 0xffb347],
    mine: [0xff4a9e, 0xff9ad4, 0xfff0f6],
    gyro: [0x9ff6ff, 0xffffff, 0x62ecff],
    win: [0x8ff4ff, 0xff7ae0, 0xffe38a, 0xffffff],
  };
  function spawnBurst(kind, x, y, s, count = 15, power = 1) {
    const palette = BURST_COLORS[kind] || BURST_COLORS.shard;
    for (let k = 0; k < count; k++) {
      const i = burstCursor;
      burstCursor = (burstCursor + 1) % BURST_MAX;
      burstPos[i * 3] = x;
      burstPos[i * 3 + 1] = y;
      burstPos[i * 3 + 2] = -s;
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.5) * 1.6;
      const sp = (3 + Math.random() * 6) * power;
      burstVel[i * 3] = Math.cos(a) * Math.cos(el) * sp;
      burstVel[i * 3 + 1] = Math.sin(el) * sp + 1.2 * power;
      burstVel[i * 3 + 2] = Math.sin(a) * Math.cos(el) * sp + 2.0;
      burstLife[i] = 0.45 + Math.random() * 0.4;
      tmpCol.set(palette[Math.floor(Math.random() * palette.length)]);
      burstCol[i * 3] = tmpCol.r; burstCol[i * 3 + 1] = tmpCol.g; burstCol[i * 3 + 2] = tmpCol.b;
    }
    burstGeo.attributes.color.needsUpdate = true;
  }

  // Gyro shockwave ring (deck-local).
  const shockMat = new THREE.MeshBasicMaterial({
    color: 0xbff8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 72), shockMat);
  shockRing.rotation.x = -Math.PI / 2;
  shockRing.position.y = 0.03;
  shockRing.visible = false;
  platformGroup.add(shockRing);
  let shockT = 1;

  // ================= UPDATE =================
  const tmpV = new THREE.Vector3();
  const tmpC1 = new THREE.Color();
  const tmpC2 = new THREE.Color();
  const CYAN = new THREE.Color(0x4feaff);
  const AMBER = new THREE.Color(0xffc857);
  const DANGER = new THREE.Color(0xff3f86);
  const WHITE = new THREE.Color(0xffffff);
  const DECAL_BASE = new THREE.Color(0xbff4ff);
  const DECAL_DANGER = new THREE.Color(0xff8aa8);
  let menuBlend = 0;
  let curAspect = 16 / 9;
  let curFov = 72;
  let viewW = 1280;
  let viewH = 720;
  let resScale = 1;
  let basePixelRatio = low ? 0.8 : Math.min(window.devicePixelRatio || 1, 1.75);
  const sizeState = { w: 1280, h: 720 };
  let fpsAccum = 0;
  let fpsFrames = 0;
  let fpsCheck = 0;
  const stats = { fps: 60 };

  function applySize() {
    const pr = Math.max(0.35, basePixelRatio * resScale);
    renderer.setPixelRatio(pr);
    renderer.setSize(sizeState.w, sizeState.h, false);
  }

  function resize(w, h) {
    sizeState.w = w;
    sizeState.h = h;
    viewW = w;
    viewH = h;
    curAspect = w / Math.max(1, h);
    camera.aspect = curAspect;
    updateFov(0);
    applySize();
  }

  function baseFovForAspect() {
    if (curAspect < 0.7) return 78;
    if (curAspect < 1.05) return 75;
    if (curAspect > 2.1) return 66;
    return 72;
  }

  function updateFov(extra) {
    const target = baseFovForAspect() + extra;
    if (Math.abs(target - curFov) > 0.01) {
      curFov = target;
      camera.fov = curFov;
      camera.updateProjectionMatrix();
    }
  }

  function setShardState(i, collected, missed) {
    // Instanced matrices are rewritten every frame; glow point is hidden when gone.
    if (collected || missed) {
      shardGlowPos[i * 3 + 1] = -9999;
      shardGlowGeo.attributes.position.needsUpdate = true;
    }
  }

  function refreshShardGlow() {
    shardGlowGeo.attributes.position.needsUpdate = true;
  }

  function update(dt, time, view) {
    const mode = view.mode;
    const running = mode === 'playing' || mode === 'countdown';
    const attract = mode === 'menu' || mode === 'result' || mode === 'loading';

    // --- adaptive resolution ---
    stats.fps += ((dt > 0.0001 ? 1 / dt : 60) - stats.fps) * 0.06;
    if (dt > 0) {
      fpsAccum += dt;
      fpsFrames++;
    }
    fpsCheck += dt;
    if (fpsCheck > 1.5 && fpsFrames > 8) {
      const avg = fpsFrames / fpsAccum;
      fpsCheck = 0;
      fpsAccum = 0;
      fpsFrames = 0;
      const minScale = low ? 0.56 : 0.72;
      if (avg < 29 && resScale > minScale + 0.001) {
        resScale = Math.max(minScale, resScale - 0.12);
        applySize();
      } else if (avg > 52 && resScale < 0.999) {
        resScale = Math.min(1, resScale + 0.06);
        applySize();
      }
    }

    // --- danger colouring ---
    const danger = clamp(view.danger || 0, 0, 1);
    const gyroFlash = clamp(view.gyroFlash || 0, 0, 1);
    tmpC1.copy(CYAN).lerp(AMBER, clamp(danger * 1.6, 0, 1)).lerp(DANGER, clamp((danger - 0.55) * 2.2, 0, 1));
    if (gyroFlash > 0) tmpC1.lerp(WHITE, gyroFlash * 0.85);
    rimGlowMat.color.copy(tmpC1);
    baseRingMat.color.copy(tmpC1);
    collarGlowMat.color.copy(tmpC1);
    bootRingMat.color.copy(tmpC1);
    veinMat.color.copy(tmpC1);
    deckLight.color.copy(tmpC1).lerp(WHITE, 0.25);
    tmpC2.copy(DECAL_BASE).lerp(DECAL_DANGER, danger).lerp(WHITE, gyroFlash * 0.8);
    decalMat.color.copy(tmpC2);
    decalMat.opacity = 0.74 + gyroFlash * 0.2 + Math.sin(time * 2.1) * 0.03;
    for (let i = 0; i < nodeMats.length; i++) {
      nodeMats[i].color.copy(nodeBaseColors[i]).lerp(DANGER, danger * 0.75).lerp(WHITE, gyroFlash * 0.7);
    }
    for (const m of edgeSpriteMats) {
      m.color.copy(CYAN).lerp(DANGER, danger * 0.8).lerp(WHITE, gyroFlash * 0.5);
    }

    // --- platform pose & camera ---
    const bob = Math.sin(time * 1.25) * 0.045 + Math.sin(time * 0.57 + 1.2) * 0.025;
    platformGroup.position.set(view.px, view.py + bob, -view.dist);
    const fallT = view.fallT || 0;
    const fallE = ease(clamp(fallT, 0, 1));
    let rollVis = view.roll + (view.fallRollExtra || 0);
    let pitchVis = view.pitch + (view.fallPitchExtra || 0);
    platformGroup.rotation.set(pitchVis + Math.sin(time * 0.8) * 0.004, 0, -rollVis);
    platformGroup.updateMatrixWorld();

    // Camera (deck-local): standing on the deck, looking slightly down at the joystick/sky.
    const wantMenu = attract && mode === 'menu' ? 1 : 0;
    menuBlend += (wantMenu - menuBlend) * Math.min(1, dt * 3.5 || 0.1);
    const narrow = curAspect < 0.82;
    const menuX = narrow ? -0.04 : -0.5;
    const menuZ = narrow ? 0.12 : 0.26;
    const menuYaw = narrow ? 0.0 : 0.125;
    camera.position.set(
      lerp(BASE_EYE.x, menuX, menuBlend),
      BASE_EYE.y - fallE * 1.15 + Math.sin(time * 0.9) * 0.012 + (view.camLift || 0) * 0.1,
      lerp(BASE_EYE.z, menuZ, menuBlend) + fallE * 0.75
    );
    const cineUp = view.cineUp || 0;
    const pitchDown = lerp(BASE_LOOK, -0.135, menuBlend) + (view.camLookUp || 0);
    camera.rotation.set(
      pitchDown - fallE * 0.5 + Math.sin(time * 0.7) * 0.004,
      lerp(0, menuYaw, menuBlend),
      fallE * 0.95 + Math.sin(time * 0.6) * 0.003
    );
    // Shake & danger rumble.
    const shake = clamp(view.shake || 0, 0, 1.5);
    const rumble = danger > 0.25 ? (danger - 0.25) * 0.02 * Math.sin(time * 53) : 0;
    if (shake > 0.001 || rumble !== 0) {
      camera.position.x += Math.sin(time * 61) * 0.055 * shake + rumble * 0.6;
      camera.position.y += Math.cos(time * 47) * 0.045 * shake + rumble;
      camera.rotation.z += Math.sin(time * 43) * 0.022 * shake + rumble * 0.7;
    }
    const fovExtra = clamp((view.speed || 0) / 34, 0, 1.2) * (running || mode === 'finishing' ? 2.6 : 0) + gyroFlash * 2.5;
    updateFov(fovExtra);
    camera.updateMatrixWorld();
    camera.getWorldPosition(tmpV);

    // --- joystick stick pose ---
    const targetJX = view.stickX || 0;
    const targetJY = view.stickY || 0;
    const jx = view.menuStickX !== undefined && menuBlend > 0.01 ? lerp(targetJX, view.menuStickX, menuBlend) : targetJX;
    const jy = view.menuStickY !== undefined && menuBlend > 0.01 ? lerp(targetJY, view.menuStickY, menuBlend) : targetJY;
    const MAX_STICK_VIS = 0.46;
    pivot.rotation.x += (-jy * MAX_STICK_VIS - pivot.rotation.x) * Math.min(1, dt * 14 || 0.2);
    pivot.rotation.z += (-jx * MAX_STICK_VIS - pivot.rotation.z) * Math.min(1, dt * 14 || 0.2);
    // Hovering halo rings.
    orbitA.rotation.z = time * (0.9 + gyroFlash * 4.0);
    orbitA.rotation.y = Math.sin(time * 0.8) * 0.4;
    orbitB.rotation.z = -time * 1.25;
    orbitB.rotation.x = 0.55 + Math.sin(time * 0.6 + 1.1) * 0.25;
    ballCore.scale.setScalar(1 + Math.sin(time * 3.4) * 0.08 + gyroFlash * 0.5);
    const ballGlow = 0.5 + gyroFlash * 0.45 + danger * 0.12 + Math.sin(time * 2.6) * 0.05;
    ballHaloMat.opacity = clamp(ballGlow, 0, 1);
    ballHaloMat.color.copy(tmpC1);
    ballHalo.scale.setScalar(0.76 + gyroFlash * 0.35 + Math.sin(time * 2.4) * 0.03);
    coreMat.color.copy(tmpC1);
    coreMatSoft.color.copy(tmpC1);
    ballCore.scale.setScalar(1 + gyroFlash * 0.45);

    // Underside animation.
    underRingA.rotation.z = time * 0.5;
    underRingB.rotation.z = -time * 0.36;
    underLens.rotation.y = time * 0.4;
    const pulse = 0.72 + Math.sin(time * 2.3) * 0.12 + gyroFlash * 0.3;
    underGlowMat.opacity = clamp(pulse, 0, 1);
    underHaloMat.opacity = 0.3 + Math.sin(time * 1.9) * 0.05 + gyroFlash * 0.25;

    // --- scenery motion ---
    const camZ = -view.dist;
    cloudLayers.forEach((layer) => {
      layer.tex.offset.x = (layer.tex.offset.x + layer.speed * dt) % 1;
      layer.tex.offset.y = (layer.tex.offset.y + layer.speed * 0.6 * dt) % 1;
      layer.mesh.position.set(tmpV.x * 0.4, layer.y, camZ - layer.size * 0.22);
    });
    spire.rotation.y = Math.sin(time * 0.22) * 0.12;
    spireCrystal.scale.setScalar(1 + Math.sin(time * 1.3) * 0.015 + (view.finishFlare || 0) * 0.08);
    spireRingA.rotation.z = time * 0.35;
    spireRingB.rotation.z = -time * 0.26;
    spireHaloMat.opacity = 0.68 + Math.sin(time * 1.8) * 0.1 + (view.finishFlare || 0) * 0.25 + (!running ? 0.1 : 0);
    spireHalo.scale.setScalar(108 + Math.sin(time * 1.4) * 8 + (view.finishFlare || 0) * 30);
    finishStrip.material.opacity = 0.4 + Math.sin(time * 3) * 0.15;
    pillarMat.opacity = 0.45 + Math.sin(time * 2.2) * 0.12;

    // --- shards ---
    const flags = view.shardFlags;
    const shardDist = view.dist;
    for (const layer of shardLayers) {
      for (let k = 0; k < layer.list.length; k++) {
        const s = layer.list[k];
        const idx = s.id;
        const state = flags ? flags[idx] : 0;
        if (state !== 0) {
          dummy.scale.setScalar(0);
          dummy.position.set(0, -9999, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          layer.mesh.setMatrixAt(k, dummy.matrix);
          continue;
        }
        const dz = s.s - shardDist;
        const near = dz > -18 && dz < 190;
        const bobY = near ? Math.sin(time * 2.2 + s.id * 0.73) * 0.2 : 0;
        const spin = near ? time * 1.45 + s.id : s.id;
        dummy.position.set(s.x, s.y + bobY, -s.s);
        dummy.rotation.set(0, spin, Math.sin(s.id * 1.3 + (near ? time * 0.9 : 0)) * 0.22);
        const sc = near ? 1 + Math.sin(time * 3.1 + s.id) * 0.07 : 1;
        dummy.scale.set(0.62 * sc, 1.16 * sc, 0.62 * sc);
        dummy.updateMatrix();
        layer.mesh.setMatrixAt(k, dummy.matrix);
        if (near) {
          shardGlowPos[idx * 3] = s.x;
          shardGlowPos[idx * 3 + 1] = s.y + bobY;
          shardGlowPos[idx * 3 + 2] = -s.s;
        }
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
    // Hide picked/missed glows; restore active ones near the player.
    if (flags) {
      for (let i = 0; i < shardGlowCount; i++) {
        const s = SHARDS[i];
        if (flags[i] !== 0) {
          shardGlowPos[i * 3 + 1] = -9999;
        } else if (Math.abs(s.s - shardDist) < 220 && shardGlowPos[i * 3 + 2] > 0) {
          // (only matters on first frame / after restart)
          shardGlowPos[i * 3] = s.x;
          shardGlowPos[i * 3 + 1] = s.y;
          shardGlowPos[i * 3 + 2] = -s.s;
        }
      }
      shardGlowGeo.attributes.position.needsUpdate = true;
    }
    shardGlowMat.opacity = 0.8 + Math.sin(time * 3.6) * 0.12;

    // --- storm mines ---
    const mineFlags = view.mineFlags;
    for (const item of mines) {
      const hit = mineFlags ? mineFlags[item.m.id] === 1 : false;
      item.group.visible = !hit;
      if (hit) continue;
      const dz = item.m.s - shardDist;
      if (dz < -28 || dz > 230) continue;
      const t = time * 0.8 + item.seed;
      item.core.rotation.y = time * 0.9 + item.seed;
      item.core.rotation.x = Math.sin(t * 0.7) * 0.4 + 0.3;
      item.ring.rotation.x = Math.PI / 2 + Math.sin(t) * 0.55;
      item.ring.rotation.y = time * 0.7;
      item.ring2.rotation.z = time * 1.1 + item.seed;
      item.ring2.rotation.x = 1.1 + Math.cos(t * 0.8) * 0.5;
      const p = 1 + Math.sin(time * 4 + item.seed) * 0.07;
      item.core.scale.set(p, 1.25 * p, p);
      item.halo.material.opacity = 0.42 + Math.sin(time * 4.4 + item.seed) * 0.14;
    }

    // --- speed streaks & motes (camera-local volume, world-oriented) ---
    localGroup.position.copy(tmpV);
    const sp = view.speed || 0;
    const activeSpeed = mode === 'playing' || mode === 'finishing' || mode === 'falling';
    if (dt > 0) {
      const move = activeSpeed ? sp * dt : 0;
      for (let i = 0; i < streakCount; i++) {
        const st = streakState[i];
        st.z += move;
        if (st.z > 2.4) {
          st.z -= 56;
          st.x = (Math.random() * 2 - 1) * 17;
          st.y = -7 + Math.random() * 19;
        }
        const len = Math.min(4.2, (0.35 + sp * 0.075) * st.len);
        const o = i * 6;
        streakArr[o] = st.x; streakArr[o + 1] = st.y; streakArr[o + 2] = st.z;
        streakArr[o + 3] = st.x; streakArr[o + 4] = st.y; streakArr[o + 5] = st.z - len;
      }
      streakGeo.attributes.position.needsUpdate = true;
      if (moteGeo) {
        const mp = moteGeo.attributes.position.array;
        for (let i = 0; i < mp.length; i += 3) {
          mp[i + 2] += move * 0.55;
          mp[i + 1] += Math.sin(time * 0.6 + i) * 0.03 * dt;
          if (mp[i + 2] > 3) {
            mp[i + 2] -= 28;
            mp[i] = (Math.random() * 2 - 1) * 16;
            mp[i + 1] = -5 + Math.random() * 14;
          }
        }
        moteGeo.attributes.position.needsUpdate = true;
      }
    }
    streakMat.opacity = activeSpeed ? clamp((sp / 34) * 0.26, 0, 0.3) * (low ? 0.7 : 1) : 0;

    // --- gust wind lines ---
    const gustStrength = clamp(view.gustStrength || 0, 0, 1);
    windMat.opacity = gustStrength * 0.8;
    if (gustStrength > 0.01) {
      const wx = view.gustWx || 0;
      const wy = view.gustWy || 0;
      const vx = wx * 0.72;
      const vy = wy * 0.72;
      const speedZ = activeSpeed ? sp * 0.35 : 0;
      for (let i = 0; i < windCount; i++) {
        const st = windState[i];
        if (dt > 0) {
          st.x += vx * dt;
          st.y += vy * dt;
          st.z += speedZ * dt;
          if (st.x > 12.5) st.x -= 25;
          else if (st.x < -12.5) st.x += 25;
          if (st.y > 8.5) st.y -= 13.5;
          else if (st.y < -5.2) st.y += 13.5;
          if (st.z > 0.5) st.z -= 16.5;
        }
        const o = i * 6;
        const len = 0.045 + gustStrength * 0.05;
        windArr[o] = st.x; windArr[o + 1] = st.y; windArr[o + 2] = st.z;
        windArr[o + 3] = st.x - vx * len; windArr[o + 4] = st.y - vy * len; windArr[o + 5] = st.z - speedZ * len;
      }
      windGeo.attributes.position.needsUpdate = true;
    }

    // --- bursts ---
    if (dt > 0) {
      let anyBurst = false;
      for (let i = 0; i < BURST_MAX; i++) {
        const l = burstLife[i];
        if (l <= 0) continue;
        anyBurst = true;
        burstLife[i] = l - dt;
        if (burstLife[i] <= 0) {
          burstPos[i * 3 + 1] = -9999;
          continue;
        }
        const drag = Math.max(0, 1 - 2.2 * dt);
        burstVel[i * 3] *= drag;
        burstVel[i * 3 + 1] = burstVel[i * 3 + 1] * drag - 2.5 * dt;
        burstVel[i * 3 + 2] = burstVel[i * 3 + 2] * drag + 1.5 * dt;
        burstPos[i * 3] += burstVel[i * 3] * dt;
        burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * dt;
        burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
      }
      if (anyBurst) burstGeo.attributes.position.needsUpdate = true;
    }

    // --- gyro shockwave ---
    if (shockT < 1) {
      shockT += dt * 1.45;
      const t = Math.min(1, shockT);
      shockRing.visible = true;
      shockRing.scale.setScalar(0.5 + t * 4.2);
      shockMat.opacity = (1 - t) * 0.85;
      if (t >= 1) shockRing.visible = false;
    }

    // --- floating buoy bob ---
    buoys.position.y = Math.sin(time * 1.1) * 0.3;
  }

  function spawnBurstWorld(kind, x, y, s, count, power) {
    spawnBurst(kind, x, y, s, count, power);
  }

  function gyroPulse() {
    shockT = 0;
  }

  function resetFx() {
    for (let i = 0; i < BURST_MAX; i++) {
      burstLife[i] = 0;
      burstPos[i * 3 + 1] = -9999;
    }
    burstGeo.attributes.position.needsUpdate = true;
    shockT = 1;
    shockRing.visible = false;
  }

  function render() {
    renderer.render(scene, camera);
  }

  function getInfo() {
    return {
      renderer: probe.name,
      lowQuality: low,
      resScale,
      pixelRatio: renderer.getPixelRatio(),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      fps: Math.round(stats.fps),
    };
  }

  function setResScale(v) {
    resScale = clamp(v, 0.35, 1);
    applySize();
  }

  return {
    scene, camera, renderer, platformGroup, spire,
    resize, update, render, getInfo, setResScale,
    burst: spawnBurstWorld, gyroPulse, resetFx,
    refreshShardGlow,
  };
}
