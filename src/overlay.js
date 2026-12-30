import * as THREE from 'three';

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function arcText(ctx, text, cx, cy, radius, startAngle, spacing, flip = false) {
  let angle = startAngle;
  for (const ch of text) {
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.rotate(angle + (flip ? -Math.PI / 2 : Math.PI / 2));
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    angle += spacing;
  }
}

function makeDialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  const cx = 512;
  const cy = 512;

  // Deep navy glass plate.
  const bg = ctx.createRadialGradient(cx, cy, 80, cx, cy, 512);
  bg.addColorStop(0, '#0c1a36');
  bg.addColorStop(0.45, '#071024');
  bg.addColorStop(0.85, '#030711');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 512, 0, Math.PI * 2);
  ctx.fill();

  // Concentric etched rings.
  ctx.lineWidth = 2;
  for (const [r, a] of [
    [492, 0.35], [438, 0.5], [372, 0.22], [306, 0.35], [212, 0.2],
  ]) {
    ctx.strokeStyle = `rgba(110, 225, 255, ${a})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Tick marks around the gimbal.
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2 - Math.PI / 2;
    const major = i % 6 === 0;
    const r0 = major ? 388 : 408;
    const r1 = 434;
    ctx.strokeStyle = major ? 'rgba(150,245,255,0.95)' : 'rgba(95,190,235,0.5)';
    ctx.lineWidth = major ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Accent arcs.
  ctx.lineCap = 'round';
  ctx.shadowBlur = 26;
  ctx.shadowColor = '#35eaff';
  ctx.strokeStyle = '#54edff';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(cx, cy, 468, Math.PI * 1.12, Math.PI * 1.44);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 468, Math.PI * 1.56, Math.PI * 1.88);
  ctx.stroke();
  ctx.shadowColor = '#ff4fd4';
  ctx.strokeStyle = '#ff62da';
  ctx.beginPath();
  ctx.arc(cx, cy, 468, Math.PI * 0.12, Math.PI * 0.4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 468, Math.PI * 0.6, Math.PI * 0.88);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Arc lettering along the top and bottom of the plate.
  ctx.fillStyle = '#d8f8ff';
  ctx.font = '700 44px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  arcText(ctx, 'GLASS JOYSTICK', cx, cy, 346, -Math.PI / 2 - 6 * 0.082, 0.082);

  ctx.fillStyle = 'rgba(130, 235, 255, 0.85)';
  ctx.font = '600 27px Orbitron, sans-serif';
  const bottom = 'GJ-01 · GIMBAL LINK · PRISM RUN';
  const spacing = 0.047;
  const total = [...bottom].length * spacing;
  // On the bottom arc characters are drawn upright to the viewer, running right to left.
  arcText(ctx, bottom, cx, cy, 358, Math.PI / 2 + total / 2 - spacing, -spacing, true);

  // Side axis labels.
  ctx.save();
  ctx.translate(cx - 315, cy);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = 'rgba(255, 120, 220, 0.9)';
  ctx.font = '600 24px Orbitron, sans-serif';
  ctx.fillText('ROLL AXIS', 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(cx + 315, cy);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = 'rgba(90, 235, 255, 0.9)';
  ctx.font = '600 24px Orbitron, sans-serif';
  ctx.fillText('PITCH AXIS', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createOverlay(envMap) {
  const scene = new THREE.Scene();
  scene.environment = envMap;
  scene.environmentIntensity = 1.25;

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);
  camera.position.set(0, 0.85, 6.35);

  const hemi = new THREE.HemisphereLight(0xaeeaff, 0x1b0b3d, 1.05);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xd4f7ff, 2.8);
  key.position.set(-3.5, 5, 4.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xff6ad9, 1.4);
  fill.position.set(4, 1.5, 2.5);
  scene.add(fill);
  const rimCyan = new THREE.PointLight(0x3fe8ff, 34, 14, 2);
  rimCyan.position.set(-2.5, 0.4, 2.6);
  scene.add(rimCyan);
  const rimPink = new THREE.PointLight(0xff45cf, 30, 14, 2);
  rimPink.position.set(2.7, 0.2, 2.2);
  scene.add(rimPink);

  const rig = new THREE.Group();
  scene.add(rig);
  const glowTex = makeGlowTexture();

  // ---------- Console plate ----------
  const consoleMat = new THREE.MeshStandardMaterial({
    color: 0x0a1226, metalness: 0.88, roughness: 0.24, envMapIntensity: 1.6,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x101a33, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.8,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.56, 2.82, 0.24, 64), consoleMat);
  base.position.set(0, -3.36, 0.15);
  rig.add(base);

  const baseSkirt = new THREE.Mesh(new THREE.CylinderGeometry(2.86, 3.08, 0.5, 64), consoleMat);
  baseSkirt.position.set(0, -3.72, 0.15);
  rig.add(baseSkirt);

  // Cyan rim light around the plate.
  const rimMat = new THREE.MeshBasicMaterial({ color: 0x3fe9ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.028, 8, 96), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, -3.235, 0.15);
  rig.add(rim);

  const rimOuterMat = new THREE.MeshBasicMaterial({ color: 0xff4fd2, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.018, 6, 96, Math.PI * 1.42), rimOuterMat);
  rimOuter.rotation.x = Math.PI / 2;
  rimOuter.rotation.z = 0.5;
  rimOuter.position.set(0, -3.225, 0.15);
  rig.add(rimOuter);

  // Printed gimbal dial.
  const dial = new THREE.Mesh(
    new THREE.CircleGeometry(2.36, 72),
    new THREE.MeshBasicMaterial({ map: makeDialTexture(), transparent: true, toneMapped: false, depthWrite: false })
  );
  dial.rotation.x = -Math.PI / 2;
  dial.position.set(0, -3.232, 0.15);
  dial.renderOrder = 1;
  rig.add(dial);

  // ---------- Gimbal pedestal ----------
  const pedestalProfile = [
    new THREE.Vector2(1.42, 0.0),
    new THREE.Vector2(1.34, 0.06),
    new THREE.Vector2(1.06, 0.16),
    new THREE.Vector2(0.72, 0.28),
    new THREE.Vector2(0.58, 0.42),
    new THREE.Vector2(0.6, 0.55),
    new THREE.Vector2(0.5, 0.62),
    new THREE.Vector2(0.56, 0.7),
    new THREE.Vector2(0.44, 0.76),
  ];
  const pedestal = new THREE.Mesh(new THREE.LatheGeometry(pedestalProfile, 48), darkMat);
  pedestal.position.set(0, -3.26, 0);
  rig.add(pedestal);

  const gimbalRingMat = new THREE.MeshStandardMaterial({
    color: 0x2a3b63, metalness: 1, roughness: 0.16, envMapIntensity: 2.2,
    emissive: 0x1bd8ff, emissiveIntensity: 0.4,
  });
  const gimbalRing = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.075, 12, 64), gimbalRingMat);
  gimbalRing.rotation.x = Math.PI / 2;
  gimbalRing.position.set(0, -2.53, 0);
  rig.add(gimbalRing);

  const gimbalGlowMat = new THREE.MeshBasicMaterial({ color: 0x4df2ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const gimbalGlow = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.015, 6, 64), gimbalGlowMat);
  gimbalGlow.rotation.x = Math.PI / 2;
  gimbalGlow.position.set(0, -2.56, 0);
  rig.add(gimbalGlow);

  // U-joint axle pins.
  const pinGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.36, 16);
  for (const sx of [-1, 1]) {
    const pin = new THREE.Mesh(pinGeo, gimbalRingMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(sx * 0.64, -2.52, 0);
    rig.add(pin);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), darkMat);
    cap.position.set(sx * 1.32, -2.52, 0);
    rig.add(cap);
  }

  // Orbiting holo-arcs around the pedestal.
  const arcMats = [];
  const arcColors = [0x4df2ff, 0xff55d6, 0xffc857];
  const arcs = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: arcColors[i], transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    arcMats.push(mat);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(1.02 + i * 0.16, 0.012, 6, 48, Math.PI * (0.42 + i * 0.1)), mat);
    arc.rotation.x = Math.PI / 2;
    arc.position.set(0, -3.06 + i * 0.035, 0.1);
    arc.userData.speed = 0.5 - i * 0.22;
    arcs.push(arc);
    rig.add(arc);
  }

  // ---------- Crystal joystick ----------
  const PIVOT_Y = -2.44;
  const pivot = new THREE.Group();
  pivot.position.set(0, PIVOT_Y, 0);
  rig.add(pivot);

  // Collar at the base of the stick.
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.26, 24), darkMat);
  collar.position.y = -0.02;
  pivot.add(collar);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 32), gimbalRingMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 0.11;
  pivot.add(collarRing);

  const glassProfile = [
    new THREE.Vector2(0.03, 0.08),
    new THREE.Vector2(0.19, 0.1),
    new THREE.Vector2(0.17, 0.2),
    new THREE.Vector2(0.115, 0.36),
    new THREE.Vector2(0.11, 0.62),
    new THREE.Vector2(0.17, 0.84),
    new THREE.Vector2(0.33, 1.06),
    new THREE.Vector2(0.46, 1.3),
    new THREE.Vector2(0.44, 1.5),
    new THREE.Vector2(0.3, 1.74),
    new THREE.Vector2(0.14, 1.94),
    new THREE.Vector2(0.02, 2.04),
  ];
  const glassGeo = new THREE.LatheGeometry(glassProfile, 8, Math.PI / 8);
  // Faceted crystal glass. A Phong + env-map shell keeps the faceted
  // reflections while staying light enough for software-rendered browsers.
  const glassMat = new THREE.MeshPhongMaterial({
    color: 0x7fdcff,
    specular: 0xffffff,
    shininess: 240,
    reflectivity: 0.95,
    refractionRatio: 0.82,
    combine: THREE.AddOperation,
    envMap,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
    flatShading: true,
  });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.renderOrder = 4;
  pivot.add(glass);

  // Facet edge glints.
  const edgeGeo = new THREE.EdgesGeometry(glassGeo, 30);
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0xb9f6ff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const edges = new THREE.LineSegments(edgeGeo, edgeMat);
  edges.renderOrder = 5;
  pivot.add(edges);

  // Inner light core.
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x4cf3ff, toneMapped: false });
  const coreMatSoft = new THREE.MeshBasicMaterial({
    color: 0x4cf3ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const coreLine = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.78, 8), coreMatSoft);
  coreLine.position.y = 1.0;
  pivot.add(coreLine);

  const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.185, 1), coreMat);
  coreOrb.position.y = 1.36;
  pivot.add(coreOrb);

  const coreRingMat = new THREE.MeshBasicMaterial({
    color: 0x4cf3ff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const coreRingA = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.012, 6, 48), coreRingMat);
  coreRingA.rotation.x = Math.PI / 2;
  coreRingA.position.y = 1.34;
  pivot.add(coreRingA);
  const coreRingB = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.01, 6, 48), coreRingMat);
  coreRingB.rotation.x = Math.PI / 2 + 0.35;
  coreRingB.rotation.y = 0.3;
  coreRingB.position.y = 1.38;
  pivot.add(coreRingB);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0x54efff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 1.36, 0.15);
  halo.scale.set(2.1, 2.1, 1);
  pivot.add(halo);

  const baseHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0x4be7ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const baseHalo = new THREE.Sprite(baseHaloMat);
  baseHalo.position.set(0, -2.62, -0.3);
  baseHalo.scale.set(3.6, 3.6, 1);
  rig.add(baseHalo);

  // Palette constants for dynamic tinting.
  const colCyan = new THREE.Color(0x4cf3ff);
  const colPink = new THREE.Color(0xff4fd6);
  const colGold = new THREE.Color(0xffc24a);
  const colBase = new THREE.Color(0x1b7dff);
  const tmpColor = new THREE.Color();

  const state = {
    layout: 'menu',
    aspect: 16 / 9,
    rigX: 1.9,
    lookX: 0.35,
    camZ: 5.85,
    camY: 0.95,
    lookY: -0.98,
    idleRotX: 0,
    idleRotZ: 0,
    scale: 1,
  };

  function setLayout(layout) {
    state.layout = layout;
  }

  function resize(aspect) {
    state.aspect = aspect;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function update(dt, time, joyX = 0, joyY = 0, boost = 0, flash = 0, active = false) {
    const wide = state.aspect > 1.05;
    const menu = state.layout === 'menu' && wide;
    const targetRigX = menu ? 1.92 : 0;
    const targetLookX = menu ? 0.38 : 0;
    // Title screen: close-up hero shot. In flight: pull back so the glass
    // stick and console sit in the lower part of the cockpit view and the
    // reticle / gates stay clear above them.
    const targetZ = menu ? 5.85 : 8.9;
    const targetY = menu ? 0.95 : 1.32;
    const targetLookY = menu ? -0.98 : 0.0;
    const narrowScale = state.aspect < 1 ? Math.max(0.44, Math.min(0.95, state.aspect * 1.08)) : 1;
    const targetScale = narrowScale * (menu ? 1.04 : 1);

    const k = 1 - Math.exp(-dt * 3.6);
    state.rigX += (targetRigX - state.rigX) * k;
    state.lookX += (targetLookX - state.lookX) * k;
    state.camZ += (targetZ - state.camZ) * k;
    state.camY += (targetY - state.camY) * k;
    state.lookY += (targetLookY - state.lookY) * k;
    state.scale += (targetScale - state.scale) * k;

    rig.position.set(state.rigX, 0, 0);
    rig.scale.setScalar(state.scale);
    // Keep the console anchored near the bottom on narrow screens.
    rig.position.y = state.aspect < 1 ? -0.55 * (1 - state.aspect) : 0;

    camera.position.set(state.lookX * 0.55, state.camY + Math.sin(time * 0.8) * 0.025, state.camZ);
    camera.lookAt(state.lookX, state.lookY, 0);

    // Stick tilt: push right => top leans right, push up => top leans away from the pilot.
    const idleX = Math.sin(time * 0.7) * 0.012;
    const idleY = Math.cos(time * 0.55) * 0.01;
    const targetRotZ = -(joyX + idleX) * 0.62;
    const targetRotX = -(joyY + idleY) * 0.52;
    const ks = 1 - Math.exp(-dt * 12);
    pivot.rotation.z += (targetRotZ - pivot.rotation.z) * ks;
    pivot.rotation.x += (targetRotX - pivot.rotation.x) * ks;

    // Core palette shifts with boost, flashes white-gold on events.
    tmpColor.copy(colCyan).lerp(colPink, boost);
    if (flash > 0) tmpColor.lerp(colGold, Math.min(1, flash));
    if (active) tmpColor.lerp(colCyan, 0.15);
    coreMat.color.copy(tmpColor);
    coreMatSoft.color.copy(tmpColor);
    coreRingMat.color.copy(tmpColor);
    haloMat.color.copy(tmpColor);
    baseHaloMat.color.copy(tmpColor);
    haloMat.opacity = 0.34 + boost * 0.22 + Math.sin(time * 5.2) * 0.03 + flash * 0.25;
    baseHaloMat.opacity = 0.2 + boost * 0.16 + Math.sin(time * 3.1) * 0.025;

    gimbalGlowMat.color.copy(tmpColor);
    gimbalGlowMat.opacity = 0.7 + Math.sin(time * 3.4) * 0.15 + boost * 0.2;
    gimbalRingMat.emissive.copy(tmpColor);
    gimbalRingMat.emissiveIntensity = 0.35 + boost * 0.8 + Math.sin(time * 3.4) * 0.1;
    rimMat.opacity = 0.72 + Math.sin(time * 2.2) * 0.12 + boost * 0.2;

    glassMat.color.copy(tmpColor).lerp(colBase, 0.55).lerp(colPink, boost * 0.25);
    glassMat.opacity = 0.42 + boost * 0.08 + flash * 0.12;
    edgeMat.opacity = 0.3 + boost * 0.25 + flash * 0.3;

    coreOrb.rotation.y = time * 1.6;
    coreOrb.rotation.x = time * 0.9;
    coreRingA.rotation.z = time * 0.6;
    coreRingB.rotation.z = -time * 0.8;
    const ringS = 1 + boost * 0.16 + Math.sin(time * 4.0) * 0.03;
    coreRingA.scale.setScalar(ringS);
    coreRingB.scale.setScalar(ringS);

    for (let i = 0; i < arcs.length; i++) {
      arcs[i].rotation.z = time * arcs[i].userData.speed + i * 2.1;
      arcMats[i].opacity = 0.42 + 0.22 * Math.sin(time * 1.7 + i * 1.9) + boost * (i === 0 ? 0.3 : 0.08);
    }
  }

  return { scene, camera, setLayout, resize, update, rig, pivot, state };
}
