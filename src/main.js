import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import './style.css';

import * as THREE from 'three';
import {
  GATES, GATE_RADIUS, FINISH_S, START_TIME, GATE_TIME_BONUS, PERFECT_RADIUS,
} from './track.js';
import { createWorld } from './world.js';
import { SoundEngine } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothK = (rate, dt) => 1 - Math.exp(-rate * dt);

const GAME = {
  XB: 10.6,
  YMIN: -4.2,
  YMAX: 5.7,
  BASE_SPEED: 73,
  BOOST_SPEED: 33,
  BOOST_DRAIN: 21,
  BOOST_REGEN: 3.4,
  LATERAL_X: 15.5,
  LATERAL_Y: 11.8,
  START_BOOST: 60,
  SHIELD_HIT: 24,
  COUNTDOWN_TOTAL: 2.7,
  COUNTDOWN_STEP: 0.9,
};

const dom = {
  canvas: $('scene'),
  loading: $('loading'),
  hud: $('hud'),
  menu: $('menu'),
  pause: $('pause'),
  result: $('result'),
  countdown: $('countdown'),
  countdownNum: $('countdownNum'),
  countdownSub: $('countdownSub'),
  toast: $('toast'),
  damage: $('damage'),
  boostTint: $('boostTint'),
  timerVal: $('timerVal'),
  timerFill: $('timerFill'),
  timerWrap: document.querySelector('.hud-timer'),
  scoreVal: $('scoreVal'),
  comboVal: $('comboVal'),
  shieldVal: $('shieldVal'),
  shieldFill: $('shieldFill'),
  boostVal: $('boostVal'),
  boostFill: $('boostFill'),
  speedVal: $('speedVal'),
  gateVal: $('gateVal'),
  shardVal: $('shardVal'),
  sectorText: $('sectorText'),
  progressFill: $('progressFill'),
  progressShip: $('progressShip'),
  gateMarker: $('gateMarker'),
  gmLabel: $('gmLabel'),
  gmDist: $('gmDist'),
  boundaryWarn: $('boundaryWarn'),
  boostHint: $('boostHint'),
  bestScore: $('bestScore'),
  startBtn: $('startBtn'),
  resumeBtn: $('resumeBtn'),
  pauseRestartBtn: $('pauseRestartBtn'),
  pauseMenuBtn: $('pauseMenuBtn'),
  retryBtn: $('retryBtn'),
  resultMenuBtn: $('resultMenuBtn'),
  pauseBtn: $('pauseBtn'),
  boostBtn: $('boostBtn'),
  muteBtn: $('muteBtn'),
  pauseScore: $('pauseScore'),
  pauseGates: $('pauseGates'),
  pauseTime: $('pauseTime'),
  resultEyebrow: $('resultEyebrow'),
  resultTitle: $('resultTitle'),
  resultSub: $('resultSub'),
  resultScore: $('resultScore'),
  resultGates: $('resultGates'),
  resultShards: $('resultShards'),
  resultTime: $('resultTime'),
  resultShield: $('resultShield'),
  resultBest: $('resultBest'),
};

const state = {
  mode: 'menu',
  pausedFrom: 'playing',
  resultShown: false,
  resultDelay: 0,
  result: null,
  time: 0,
  worldTime: 0,
  menuS: 10,
  locked: false,
  // flight
  s: 0,
  px: 0,
  py: 0,
  vx: 0,
  vy: 0,
  speed: 24,
  joyX: 0,
  joyY: 0,
  targetX: 0,
  targetY: 0,
  mouseAcc: { x: 0, y: 0 },
  drag: { active: false, id: -1, startX: 0, startY: 0, x: 0, y: 0, touch: false },
  // systems
  boosting: false,
  boostAmt: 0,
  boostEnergy: GAME.START_BOOST,
  shield: 100,
  timeLeft: START_TIME,
  maxTimeSeen: START_TIME,
  elapsed: 0,
  score: 0,
  combo: 0,
  bestCombo: 0,
  gatesPassed: 0,
  gatesMissed: 0,
  orbs: 0,
  nextGate: 0,
  shake: 0,
  flash: 0,
  damageFlash: 0,
  boundaryWarn: 0,
  coreBonus: 0,
  // countdown / overlays
  countdown: 0,
  countdownStage: 3,
  goTimer: 0,
  toastTime: 0,
  // input
  keys: new Set(),
  touchBoost: false,
  muted: false,
  best: 0,
  fpsSamples: 0,
  fpsAccum: 0,
  dpr: 1,
};

const audio = new SoundEngine();
const tmpVec = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
let world = null;
let renderer = null;
let lastFrame = performance.now();

// ============================================================
// Persistence
// ============================================================
function loadBest() {
  try {
    return parseInt(localStorage.getItem('glass-joystick-best') || '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(v) {
  try {
    localStorage.setItem('glass-joystick-best', String(Math.round(v)));
  } catch {
    /* storage can be unavailable in private modes; scoring still works */
  }
}

function loadMuted() {
  try {
    return localStorage.getItem('glass-joystick-muted') === '1';
  } catch {
    return false;
  }
}

function storeMuted(v) {
  try {
    localStorage.setItem('glass-joystick-muted', v ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function formatScore(n) {
  return Math.round(n).toLocaleString('en-US');
}

function formatTime(t) {
  const v = Math.max(0, t);
  const m = Math.floor(v / 60);
  const s = v - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// ============================================================
// HUD helpers
// ============================================================
function setText(el, value) {
  if (el && el.textContent !== value) el.textContent = value;
}

function showToast(text, sub = '', cls = '', duration = 1.15) {
  dom.toast.textContent = text;
  dom.toast.dataset.sub = sub;
  dom.toast.className = `toast show ${cls}`.trim();
  state.toastTime = duration;
}

function hideToast() {
  state.toastTime = 0;
  dom.toast.className = 'toast';
}

function setCountdownView(text, sub, isGo) {
  dom.countdownNum.textContent = text;
  dom.countdownSub.textContent = sub;
  dom.countdown.classList.toggle('go', isGo);
  dom.countdownNum.style.animation = 'none';
  // restart the pop animation
  void dom.countdownNum.offsetWidth;
  dom.countdownNum.style.animation = '';
  dom.countdown.classList.remove('is-hidden');
}

function hideCountdown() {
  dom.countdown.classList.add('is-hidden');
}

function setPlayingChrome(active) {
  dom.pauseBtn.classList.toggle('is-hidden', !active);
  if (document.body.classList.contains('touch')) {
    dom.boostBtn.classList.toggle('is-hidden', !active);
  }
}

function refreshBestLabel() {
  state.best = loadBest();
  dom.bestScore.textContent = state.best > 0 ? formatScore(state.best) : 'NO RECORD';
}

function updateHUD() {
  const timePct = clamp(state.timeLeft / Math.max(1, state.maxTimeSeen), 0, 1) * 100;
  setText(dom.timerVal, formatTime(state.timeLeft));
  dom.timerFill.style.width = `${timePct}%`;
  dom.timerWrap.classList.toggle('low', state.timeLeft <= 10 && (state.mode === 'playing' || state.mode === 'countdown'));

  setText(dom.scoreVal, String(Math.round(state.score)).padStart(6, '0'));
  setText(dom.comboVal, `×${Math.max(1, state.combo)}`);
  setText(dom.shieldVal, String(Math.round(state.shield)));
  setText(dom.boostVal, String(Math.round(state.boostEnergy)));
  dom.shieldFill.style.width = `${clamp(state.shield, 0, 100)}%`;
  dom.shieldFill.classList.toggle('low', state.shield <= 35);
  dom.boostFill.style.width = `${clamp(state.boostEnergy, 0, 100)}%`;
  setText(dom.speedVal, String(Math.round(state.speed)).padStart(3, '0'));
  setText(dom.gateVal, `${state.gatesPassed}/${GATES.length}`);
  setText(dom.shardVal, String(state.orbs));

  const progress = clamp(state.s / FINISH_S, 0, 1) * 100;
  dom.progressFill.style.width = `${progress}%`;
  dom.progressShip.style.left = `${progress}%`;

  // Sector label follows progress.
  let sector = 'APPROACH VECTOR';
  if (state.s > FINISH_S * 0.86) sector = 'PRISM CORE';
  else if (state.s > FINISH_S * 0.64) sector = 'INNER SANCTUM';
  else if (state.s > FINISH_S * 0.4) sector = 'GLASS NAVE';
  else if (state.s > FINISH_S * 0.16) sector = 'OUTER CHORUS';
  setText(dom.sectorText, sector);

  dom.hud.classList.toggle('boosting', state.boosting && state.mode === 'playing');
  dom.boundaryWarn.classList.toggle('show', state.boundaryWarn > 0 && state.mode === 'playing');
  const canHintBoost =
    state.mode === 'playing' &&
    !state.boosting &&
    state.boostEnergy >= 96 &&
    state.elapsed > 1.2 &&
    state.nextGate > 0;
  dom.boostHint.classList.toggle('show', canHintBoost);

  dom.damage.classList.toggle('show', state.damageFlash > 0.25 || (state.shield <= 26 && (state.mode === 'playing' || state.mode === 'countdown')));
  dom.boostTint.style.opacity = String((state.mode === 'playing' ? state.boostAmt : 0) * 0.85);
}

function updateMarker() {
  // Keep the centre clear while the countdown / GO banner is on screen.
  const active = state.mode === 'playing' && state.goTimer <= 0.28;
  if (!active) {
    dom.gateMarker.classList.remove('visible');
    return;
  }
  let targetPos;
  let label;
  let dist;
  let color;
  if (state.nextGate < GATES.length) {
    const g = world.gates[state.nextGate];
    targetPos = g.worldPos;
    label = `GATE ${String(state.nextGate + 1).padStart(2, '0')}`;
    dist = Math.max(0, Math.round(g.s - state.s));
    color = '#ffc857';
  } else {
    targetPos = world.finishPos;
    label = 'PRISM CORE';
    dist = Math.max(0, Math.round(FINISH_S - state.s));
    color = '#ff9be8';
  }

  const cam = world.camera;
  tmpVec.copy(targetPos).project(cam);
  cam.getWorldDirection(tmpDir);
  const inFront = tmpDir.dot(targetPos.clone().sub(cam.position)) > 0.5;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!inFront || tmpVec.z > 1 || Math.abs(tmpVec.x) > 1.25 || Math.abs(tmpVec.y) > 1.25) {
    dom.gateMarker.classList.remove('visible');
    return;
  }
  const x = clamp((tmpVec.x * 0.5 + 0.5) * w, 64, w - 64);
  const y = clamp((-tmpVec.y * 0.5 + 0.5) * h, 166, h - 172);
  dom.gateMarker.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  dom.gateMarker.style.setProperty('--mc', color);
  setText(dom.gmLabel, label);
  setText(dom.gmDist, `${dist} m`);
  dom.gateMarker.classList.add('visible');
}

// ============================================================
// State transitions
// ============================================================
function resetRunState() {
  state.s = 0;
  state.px = 0;
  state.py = 0;
  state.vx = 0;
  state.vy = 0;
  state.speed = 24;
  state.joyX = 0;
  state.joyY = 0;
  state.targetX = 0;
  state.targetY = 0;
  state.mouseAcc.x = 0;
  state.mouseAcc.y = 0;
  state.drag.active = false;
  state.drag.x = 0;
  state.drag.y = 0;
  state.boosting = false;
  state.boostAmt = 0;
  state.boostEnergy = GAME.START_BOOST;
  state.shield = 100;
  state.timeLeft = START_TIME;
  state.maxTimeSeen = START_TIME;
  state.elapsed = 0;
  state.score = 0;
  state.combo = 0;
  state.bestCombo = 0;
  state.gatesPassed = 0;
  state.gatesMissed = 0;
  state.orbs = 0;
  state.nextGate = 0;
  state.shake = 0;
  state.flash = 0;
  state.damageFlash = 0;
  state.boundaryWarn = 0;
  state.coreBonus = 0;
  state.countdown = GAME.COUNTDOWN_TOTAL;
  state.countdownStage = 3;
  state.goTimer = 0;
  state.resultShown = false;
  state.resultDelay = 0;
  state.result = null;
  state.touchBoost = false;
  state.keys.clear();
  hideToast();
  dom.damage.classList.remove('show');
  dom.boostTint.style.opacity = '0';
  dom.comboVal.classList.remove('bump');
  dom.gateMarker.classList.remove('visible');
  dom.pauseBtn.classList.remove('boost-active');
}

function lockPointer() {
  if (document.body.classList.contains('touch')) return;
  if (document.pointerLockElement === dom.canvas) return;
  try {
    const result = dom.canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* Drag steering is the fallback when pointer lock is unavailable. */
  }
}

function blurActive() {
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
}

function startRun() {
  audio.init();
  audio.click();
  blurActive();
  dom.menu.classList.add('is-hidden');
  dom.pause.classList.add('is-hidden');
  dom.result.classList.add('is-hidden');
  dom.hud.classList.remove('is-hidden');
  resetRunState();
  world.resetRun();
  world.overlay.setLayout('play');
  state.mode = 'countdown';
  state.countdown = GAME.COUNTDOWN_TOTAL;
  state.countdownStage = 3;
  setCountdownView('3', 'CALIBRATING GIMBAL', false);
  document.body.classList.add('playing');
  document.body.classList.remove('boosting', 'muted-result');
  setPlayingChrome(true);
  audio.countdownTick(false);
  lockPointer();
  lastFrame = performance.now();
}

function pauseGame() {
  if (state.mode !== 'playing' && state.mode !== 'countdown') return;
  state.pausedFrom = state.mode;
  state.mode = 'paused';
  state.boosting = false;
  state.touchBoost = false;
  state.drag.active = false;
  state.drag.x = 0;
  state.drag.y = 0;
  state.keys.clear();
  document.body.classList.remove('playing', 'boosting', 'locked');
  hideCountdown();
  dom.gateMarker.classList.remove('visible');
  dom.toast.classList.remove('show');
  setText(dom.pauseScore, formatScore(state.score));
  setText(dom.pauseGates, `${state.gatesPassed}/${GATES.length}`);
  setText(dom.pauseTime, formatTime(state.timeLeft));
  dom.pause.classList.remove('is-hidden');
  setPlayingChrome(false);
  if (document.pointerLockElement === dom.canvas) {
    try {
      document.exitPointerLock();
    } catch {
      /* ignore */
    }
  }
  audio.click();
}

function resumeGame() {
  if (state.mode !== 'paused') return;
  audio.init();
  audio.click();
  blurActive();
  dom.pause.classList.add('is-hidden');
  state.mode = state.pausedFrom || 'playing';
  document.body.classList.add('playing');
  if (state.mode === 'countdown') {
    setCountdownView(String(state.countdownStage), state.countdownStage === 3 ? 'CALIBRATING GIMBAL' : state.countdownStage === 2 ? 'ALIGNING PRISM GATES' : 'FULL THROTTLE', false);
  }
  setPlayingChrome(true);
  lockPointer();
  lastFrame = performance.now();
}

function goMenu() {
  state.mode = 'menu';
  state.locked = false;
  state.boosting = false;
  state.touchBoost = false;
  state.keys.clear();
  state.drag.active = false;
  state.drag.x = 0;
  state.drag.y = 0;
  state.mouseAcc.x = 0;
  state.mouseAcc.y = 0;
  state.targetX = 0;
  state.targetY = 0;
  state.joyX = 0;
  state.joyY = 0;
  state.flash = 0;
  state.menuS = 10;
  document.body.classList.remove('playing', 'boosting', 'locked', 'result-open');
  if (document.pointerLockElement === dom.canvas) {
    try {
      document.exitPointerLock();
    } catch {
      /* ignore */
    }
  }
  dom.pause.classList.add('is-hidden');
  dom.result.classList.add('is-hidden');
  dom.hud.classList.add('is-hidden');
  dom.menu.classList.remove('is-hidden');
  dom.gateMarker.classList.remove('visible');
  dom.damage.classList.remove('show');
  dom.boostTint.style.opacity = '0';
  hideCountdown();
  hideToast();
  setPlayingChrome(false);
  world.resetRun();
  world.overlay.setLayout('menu');
  refreshBestLabel();
  lastFrame = performance.now();
}

function snapshotResult(win, reason) {
  return {
    win,
    reason,
    score: Math.round(state.score),
    gatesPassed: state.gatesPassed,
    gatesMissed: state.gatesMissed,
    orbs: state.orbs,
    timeLeft: state.timeLeft,
    shield: state.shield,
    combo: state.bestCombo,
    coreBonus: state.coreBonus,
    newBest: false,
    best: state.best,
  };
}

function endRun(reason) {
  if (state.mode === 'result') return;
  const win = reason === 'win';
  state.mode = 'result';
  state.boosting = false;
  state.touchBoost = false;
  state.keys.clear();
  state.drag.active = false;
  state.drag.x = 0;
  state.drag.y = 0;
  document.body.classList.remove('playing', 'boosting', 'locked');
  dom.gateMarker.classList.remove('visible');
  dom.boostHint.classList.remove('show');
  dom.boundaryWarn.classList.remove('show');
  hideCountdown();
  setPlayingChrome(false);

  if (win) {
    state.coreBonus = Math.round(Math.max(0, state.timeLeft) * 60 + Math.max(0, state.shield) * 20);
    state.score += state.coreBonus;
    world.spawnCoreBurst();
    audio.win();
    state.flash = 1;
  } else {
    audio.lose();
    state.flash = 0.7;
    if (reason === 'shattered') {
      state.damageFlash = 1;
      state.shake = 1.3;
    }
  }

  const result = snapshotResult(win, reason);
  const previousBest = loadBest();
  if (result.score > previousBest) {
    result.newBest = result.score > 0;
    result.best = result.score;
    saveBest(result.score);
    refreshBestLabel();
  } else {
    result.best = previousBest;
  }
  state.result = result;
  state.resultDelay = win ? 0.95 : 0.6;
  state.resultShown = false;
  state.shake = Math.max(state.shake, win ? 0.25 : state.shake);

  if (document.pointerLockElement === dom.canvas) {
    try {
      document.exitPointerLock();
    } catch {
      /* ignore */
    }
  }
}

function showResultModal() {
  const r = state.result;
  if (!r) return;
  state.resultShown = true;
  const eyebrow = r.win ? 'CORE REACHED' : r.reason === 'shattered' ? 'SHIELD BREACH' : 'TIME CRYSTAL SPENT';
  dom.resultEyebrow.innerHTML = `<span class="eyebrow-line"></span>${eyebrow}<span class="eyebrow-line"></span>`;
  if (r.win) {
    dom.resultTitle.innerHTML = 'PRISM <span>CORE</span>';
    dom.resultSub.textContent =
      r.gatesMissed === 0
        ? 'A flawless line through the glass cathedral. Every gate answered — the Prism Core is awake.'
        : 'You threaded the glass cathedral and woke the Prism Core. Cleaner lines will push your score higher.';
  } else if (r.reason === 'shattered') {
    dom.resultTitle.innerHTML = 'SHIELD <span>SHATTERED</span>';
    dom.resultSub.textContent = 'The obsidian spikes tore through your prism shield. Watch the crimson clusters and keep a cleaner line.';
  } else {
    dom.resultTitle.innerHTML = 'TIME <span>EXPIRED</span>';
    dom.resultSub.textContent = 'The time crystal burned out before you reached the core. Thread every gate to buy more seconds.';
  }
  dom.resultTitle.classList.toggle('fail', !r.win);
  setText(dom.resultScore, formatScore(r.score));
  setText(dom.resultGates, `${r.gatesPassed}/${GATES.length}`);
  setText(dom.resultShards, String(r.orbs));
  setText(dom.resultTime, `${Math.max(0, r.timeLeft).toFixed(1)}s`);
  setText(dom.resultShield, `${Math.round(Math.max(0, r.shield))}%`);
  dom.resultBest.classList.toggle('show', r.newBest);
  setText(dom.resultBest, r.newBest ? 'NEW BEST' : '');
  dom.resultScore.classList.remove('result-score-anim');
  dom.result.classList.remove('is-hidden');
  hideToast();
  audio.click();
}

// ============================================================
// Gameplay helpers
// ============================================================
function interpolatePlayer(prevS, prevPx, prevPy, s) {
  const span = state.s - prevS;
  const t = span > 0.0001 ? clamp((s - prevS) / span, 0, 1) : 1;
  return {
    x: prevPx + (state.px - prevPx) * t,
    y: prevPy + (state.py - prevPy) * t,
  };
}

function handleGates(prevS, prevPx, prevPy) {
  while (state.nextGate < GATES.length && state.s >= GATES[state.nextGate].s) {
    const index = state.nextGate;
    const gate = GATES[index];
    const at = interpolatePlayer(prevS, prevPx, prevPy, gate.s);
    const dist = Math.hypot(at.x - gate.x, at.y - gate.y);
    const passed = dist <= GATE_RADIUS - 0.2;
    const perfect = passed && dist <= PERFECT_RADIUS;
    if (passed) {
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const points = 600 + Math.min(state.combo - 1, 7) * 150 + (perfect ? 300 : 0);
      state.score += points;
      state.gatesPassed += 1;
      const bonus = GATE_TIME_BONUS + (perfect ? 0.3 : 0);
      state.timeLeft = Math.min(80, state.timeLeft + bonus);
      state.maxTimeSeen = Math.max(state.maxTimeSeen, state.timeLeft, START_TIME);
      state.flash = 1;
      state.shake = Math.max(state.shake, perfect ? 0.16 : 0.06);
      audio.gate(perfect);
      showToast(
        perfect ? 'PERFECT GATE' : 'GATE CLEAR',
        `+${points} PTS · +${bonus.toFixed(1)}s · CHAIN ×${state.combo + 1}`,
        perfect ? 'perfect' : '',
        1.25
      );
      dom.comboVal.classList.remove('bump');
      void dom.comboVal.offsetWidth;
      dom.comboVal.classList.add('bump');
      world.markGate(index, true, perfect);
    } else {
      state.combo = 0;
      state.gatesMissed += 1;
      state.flash = 0.35;
      audio.miss();
      showToast('GATE MISSED', 'NO TIME BONUS · CHAIN RESET', 'bad', 1.1);
      world.markGate(index, false, false);
    }
    state.nextGate += 1;
    world.highlightNext(state.nextGate);
  }
}

function handleOrbs(prevS, prevPx, prevPy) {
  const orbs = world.orbs;
  for (let i = 0; i < orbs.length; i++) {
    const orb = orbs[i];
    if (orb.taken) continue;
    if (orb.s > state.s) break; // sorted by s
    if (orb.s < prevS) continue;
    const at = interpolatePlayer(prevS, prevPx, prevPy, orb.s);
    if (Math.hypot(at.x - orb.x, at.y - orb.y) <= 2.5) {
      const points = 150 + Math.min(state.combo, 8) * 20;
      state.score += points;
      state.orbs += 1;
      state.boostEnergy = Math.min(100, state.boostEnergy + 14);
      state.flash = Math.max(state.flash, 0.35);
      world.collectOrb(i);
      audio.orb();
      showToast(`+${points} LIGHT SHARD`, 'BOOST CELL +14', 'orb', 0.7);
    }
  }
}

function handleObstacles(prevS, prevPx, prevPy) {
  const obstacles = world.obstacles;
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    if (!ob.alive) continue;
    if (ob.s > state.s) break; // sorted by s
    if (ob.s < prevS) continue;
    const at = interpolatePlayer(prevS, prevPx, prevPy, ob.s);
    const dx = at.x - ob.x;
    const dy = at.y - ob.y;
    if (Math.hypot(dx, dy) <= ob.radius) {
      world.hitObstacle(i);
      state.shield = Math.max(0, state.shield - GAME.SHIELD_HIT);
      state.combo = 0;
      state.boostEnergy = Math.max(0, state.boostEnergy - 12);
      state.damageFlash = 1;
      state.shake = 1.15;
      state.flash = 0.8;
      state.speed = Math.max(40, state.speed * 0.66);
      const sx = Math.abs(dx) > 0.05 ? Math.sign(dx) : (state.px >= ob.x ? 1 : -1);
      const sy = Math.abs(dy) > 0.05 ? Math.sign(dy) : (state.py >= ob.y ? 1 : -1);
      state.vx += sx * 10;
      state.vy += sy * 7;
      state.px += sx * 0.4;
      state.py += sy * 0.3;
      audio.hit();
      showToast('OBSIDIAN IMPACT', `SHIELD −${GAME.SHIELD_HIT} · CHAIN LOST`, 'bad', 1.25);
      if (state.shield <= 0) {
        endRun('shattered');
        return;
      }
    }
  }
}

function computeInput(dt) {
  const keys = state.keys;
  const keyX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const keyY = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);

  if (state.locked) {
    const decay = Math.exp(-dt * 1.05);
    state.mouseAcc.x *= decay;
    state.mouseAcc.y *= decay;
    state.targetX = clamp(state.mouseAcc.x + keyX, -1, 1);
    state.targetY = clamp(state.mouseAcc.y + keyY, -1, 1);
  } else {
    state.targetX = clamp(state.drag.x + keyX, -1, 1);
    state.targetY = clamp(state.drag.y + keyY, -1, 1);
  }

  const k = smoothK(8.5, dt);
  state.joyX += (state.targetX - state.joyX) * k;
  state.joyY += (state.targetY - state.joyY) * k;
}

function updateCountdown(dt) {
  state.countdown -= dt;
  const stage = Math.ceil(state.countdown / GAME.COUNTDOWN_STEP);
  if (stage !== state.countdownStage && stage >= 1 && stage <= 3) {
    state.countdownStage = stage;
    const subs = { 3: 'CALIBRATING GIMBAL', 2: 'ALIGNING PRISM GATES', 1: 'FULL THROTTLE' };
    setCountdownView(String(stage), subs[stage], false);
    audio.countdownTick(false);
  }
  state.speed += (21 - state.speed) * smoothK(1.6, dt);
  state.s += state.speed * dt;
  state.px += (0 - state.px) * smoothK(4, dt);
  state.py += (0 - state.py) * smoothK(4, dt);
  state.joyX += (state.targetX - state.joyX) * smoothK(8.5, dt);
  state.joyY += (state.targetY - state.joyY) * smoothK(8.5, dt);
  state.flash = Math.max(0, state.flash - dt * 2);
  state.shake = Math.max(0, state.shake - dt * 2.4);
  state.damageFlash = Math.max(0, state.damageFlash - dt * 2.4);

  if (state.countdown <= 0) {
    state.mode = 'playing';
    state.countdown = 0;
    state.countdownStage = 0;
    state.goTimer = 0.85;
    setCountdownView('GO!', 'THREAD THE GATES', true);
    audio.countdownTick(true);
    state.flash = 0.6;
  }
}

function updatePlaying(dt) {
  state.elapsed += dt;
  const prevS = state.s;
  const prevPx = state.px;
  const prevPy = state.py;

  // Boost cell.
  const wantBoost = (state.keys.has('Space') || state.touchBoost) && state.boostEnergy > 0.5;
  if (wantBoost && !state.boosting) {
    audio.boostWhoosh();
    dom.boostHint.classList.remove('show');
  }
  state.boosting = wantBoost;
  if (state.boosting) {
    state.boostEnergy = Math.max(0, state.boostEnergy - GAME.BOOST_DRAIN * dt);
    if (state.boostEnergy <= 0.01) {
      state.boostEnergy = 0;
      state.boosting = false;
    }
  } else {
    state.boostEnergy = Math.min(100, state.boostEnergy + GAME.BOOST_REGEN * dt);
  }
  state.boostAmt += ((state.boosting ? 1 : 0) - state.boostAmt) * smoothK(5.5, dt);

  // Forward motion.
  const speedTarget = GAME.BASE_SPEED + GAME.BOOST_SPEED * state.boostAmt;
  state.speed += (speedTarget - state.speed) * smoothK(2.1, dt);
  state.s += state.speed * dt;

  // Lateral / vertical flight.
  const kLateral = smoothK(6.5, dt);
  state.vx += (state.joyX * GAME.LATERAL_X - state.vx) * kLateral;
  state.vy += (state.joyY * GAME.LATERAL_Y - state.vy) * kLateral;
  state.px += state.vx * dt;
  state.py += state.vy * dt;

  let atEdge = false;
  if (state.px < -GAME.XB) { state.px = -GAME.XB; state.vx = Math.max(0, state.vx) * 0.15; atEdge = true; }
  if (state.px > GAME.XB) { state.px = GAME.XB; state.vx = Math.min(0, state.vx) * 0.15; atEdge = true; }
  if (state.py < GAME.YMIN) { state.py = GAME.YMIN; state.vy = Math.max(0, state.vy) * 0.15; atEdge = true; }
  if (state.py > GAME.YMAX) { state.py = GAME.YMAX; state.vy = Math.min(0, state.vy) * 0.15; atEdge = true; }
  const nearEdge = atEdge || Math.abs(state.px) > GAME.XB - 0.35 || state.py > GAME.YMAX - 0.35 || state.py < GAME.YMIN + 0.35;
  state.boundaryWarn = nearEdge ? 0.22 : Math.max(0, state.boundaryWarn - dt);

  // Collisions.
  handleGates(prevS, prevPx, prevPy);
  if (state.mode !== 'playing') return;
  handleOrbs(prevS, prevPx, prevPy);
  handleObstacles(prevS, prevPx, prevPy);
  if (state.mode !== 'playing') return;

  // Finish line takes priority over timer expiry on the same frame.
  if (prevS < FINISH_S && state.s >= FINISH_S) {
    state.s = FINISH_S;
    state.flash = 1;
    endRun('win');
    return;
  }

  // Time crystal.
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endRun('time');
    return;
  }

  // Decays.
  state.flash = Math.max(0, state.flash - dt * 2.4);
  state.shake = Math.max(0, state.shake - dt * 2.2);
  state.damageFlash = Math.max(0, state.damageFlash - dt * 2.1);

  if (state.goTimer > 0) {
    state.goTimer -= dt;
    if (state.goTimer <= 0) hideCountdown();
  }
}

function updateResultMode(dt) {
  state.speed += (0 - state.speed) * smoothK(2.4, dt);
  state.boostAmt += (0 - state.boostAmt) * smoothK(4, dt);
  state.shake = Math.max(0, state.shake - dt * 2.0);
  state.flash = Math.max(0, state.flash - dt * 1.8);
  state.damageFlash = Math.max(0, state.damageFlash - dt * 1.9);
  state.joyX += (0 - state.joyX) * smoothK(6, dt);
  state.joyY += (0 - state.joyY) * smoothK(6, dt);
  if (!state.resultShown) {
    state.resultDelay -= dt;
    if (state.resultDelay <= 0) showResultModal();
  }
}

// ============================================================
// Main loop
// ============================================================
function tick(now) {
  requestAnimationFrame(tick);
  let dtRaw = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!Number.isFinite(dtRaw) || dtRaw <= 0) dtRaw = 1 / 60;
  // Keep game time close to real time even on slow software renderers.
  dtRaw = Math.min(dtRaw, 0.3);
  const dt = Math.min(dtRaw, 0.25);
  state.time += dtRaw;

  if (state.mode !== 'paused') state.worldTime += dt;

  if (state.mode === 'menu') {
    state.menuS += dt * 6.2;
    if (state.menuS > 152) state.menuS = 8;
    state.s = state.menuS;
    state.px = Math.sin(state.worldTime * 0.21) * 2.3;
    state.py = Math.cos(state.worldTime * 0.17) * 1.15;
    state.joyX += (0 - state.joyX) * smoothK(5, dt);
    state.joyY += (0 - state.joyY) * smoothK(5, dt);
    state.flash = 0;
    if (state.toastTime > 0) state.toastTime -= dt;
    world.overlay.update(dtRaw, state.worldTime, state.joyX, state.joyY, 0, 0, false);
    world.updateCamera(state.s, state.px, state.py, 0, 0, state.joyX, state.joyY, 0, 0, state.worldTime, 70);
    world.updateAmbient(dt, state.worldTime, state.s, 6.2, 0);
    dom.damage.classList.remove('show');
    dom.boostTint.style.opacity = '0';
  } else if (state.mode === 'countdown') {
    computeInput(dt);
    updateCountdown(dt);
    if (state.mode === 'countdown' || state.mode === 'playing') {
      state.boosting = false;
      state.boostAmt += (0 - state.boostAmt) * smoothK(5, dt);
      world.updateCamera(state.s, state.px, state.py, state.vx, state.vy, state.joyX, state.joyY, state.boostAmt, state.shake, state.worldTime, 72);
      world.overlay.update(dtRaw, state.worldTime, state.joyX, state.joyY, 0, state.flash, true);
      world.updateAmbient(dt, state.worldTime, state.s, state.speed, 0);
      updateHUD();
      updateMarker();
      audio.update({ speed: state.speed, boost: 0, active: true, joyX: state.joyX, time: state.worldTime });
    }
  } else if (state.mode === 'playing') {
    computeInput(dt);
    updatePlaying(dt);
    // updatePlaying can end the run; handle either outcome below.
    if (state.mode === 'playing') {
      world.updateCamera(state.s, state.px, state.py, state.vx, state.vy, state.joyX, state.joyY, state.boostAmt, state.shake, state.worldTime, 72);
      world.overlay.update(dtRaw, state.worldTime, state.joyX, state.joyY, state.boostAmt, state.flash, true);
      world.updateAmbient(dt, state.worldTime, state.s, state.speed, state.boostAmt);
      updateHUD();
      updateMarker();
      if (state.toastTime > 0) {
        state.toastTime -= dtRaw;
        if (state.toastTime <= 0) dom.toast.classList.remove('show');
      }
      audio.update({ speed: state.speed, boost: state.boostAmt, active: true, joyX: state.joyX, time: state.worldTime });
    } else {
      renderResultFrame(dt, dtRaw);
    }
  } else if (state.mode === 'result') {
    updateResultMode(dt);
    renderResultFrame(dt, dtRaw);
  } else if (state.mode === 'paused') {
    audio.update({ speed: 0, boost: 0, active: false, joyX: 0, time: state.worldTime });
  }

  world.render();
  // Adaptive pixel ratio: if software rendering struggles, ease the resolution down once.
  adaptQuality(dtRaw);
}

function renderResultFrame(dt, dtRaw) {
  world.updateCamera(state.s, state.px, state.py, state.vx, state.vy, state.joyX, state.joyY, state.boostAmt, state.shake, state.worldTime, 72);
  world.overlay.update(dtRaw, state.worldTime, state.joyX, state.joyY, state.boostAmt, state.flash, false);
  world.updateAmbient(dt, state.worldTime, state.s, state.speed, state.boostAmt);
  updateHUD();
  updateMarker();
  audio.update({ speed: 0, boost: 0, active: false, joyX: 0, time: state.worldTime });
}

function adaptQuality(dtRaw) {
  state.fpsAccum += dtRaw;
  state.fpsSamples += 1;
  if (state.fpsSamples >= 36) {
    const avg = state.fpsAccum / state.fpsSamples;
    state.fpsSamples = 0;
    state.fpsAccum = 0;
    const floor = state.software ? 0.68 : 0.8;
    if (avg > 0.042 && state.dpr > floor) {
      state.dpr = Math.max(floor, state.dpr - 0.18);
      resize();
    }
  }
}

// ============================================================
// Input
// ============================================================
function toggleMute() {
  state.muted = !state.muted;
  audio.init();
  audio.setMuted(state.muted);
  storeMuted(state.muted);
  document.body.classList.toggle('muted', state.muted);
}

function togglePause() {
  if (state.mode === 'playing' || state.mode === 'countdown') pauseGame();
  else if (state.mode === 'paused') resumeGame();
}

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight',
]);

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA';

  if (e.code === 'KeyM' && !e.repeat) {
    toggleMute();
    return;
  }

  if (e.code === 'Escape') {
    if (state.mode === 'paused') { e.preventDefault(); resumeGame(); }
    else if (state.mode === 'playing' || state.mode === 'countdown') { pauseGame(); }
    return;
  }

  if (e.code === 'KeyP' && !e.repeat) {
    togglePause();
    return;
  }

  if (e.code === 'Enter' && !e.repeat && !typing) {
    if (state.mode === 'menu') { e.preventDefault(); startRun(); return; }
    if (state.mode === 'paused') { e.preventDefault(); resumeGame(); return; }
    if (state.mode === 'result' && state.resultShown) { e.preventDefault(); startRun(); return; }
  }

  if (GAME_KEYS.has(e.code) && (state.mode === 'playing' || state.mode === 'countdown')) {
    e.preventDefault();
    state.keys.add(e.code);
  }
});

window.addEventListener('keyup', (e) => {
  state.keys.delete(e.code);
});

window.addEventListener('blur', () => {
  state.keys.clear();
  state.touchBoost = false;
  state.drag.active = false;
  state.drag.x = 0;
  state.drag.y = 0;
  if (state.mode === 'playing' || state.mode === 'countdown') pauseGame();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state.mode === 'playing' || state.mode === 'countdown')) pauseGame();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === dom.canvas;
  const wasLocked = state.locked;
  state.locked = locked;
  document.body.classList.toggle('locked', locked);
  if (locked) {
    state.drag.active = false;
    state.drag.x = 0;
    state.drag.y = 0;
    state.mouseAcc.x = 0;
    state.mouseAcc.y = 0;
  } else if (wasLocked && (state.mode === 'playing' || state.mode === 'countdown')) {
    pauseGame();
  }
});

document.addEventListener('pointerlockerror', () => {
  state.locked = false;
  document.body.classList.remove('locked');
});

document.addEventListener('mousemove', (e) => {
  if (!state.locked) return;
  if (state.mode !== 'playing' && state.mode !== 'countdown') return;
  const dx = clamp(e.movementX || 0, -100, 100);
  const dy = clamp(e.movementY || 0, -100, 100);
  state.mouseAcc.x = clamp(state.mouseAcc.x + dx * 0.0032, -1, 1);
  state.mouseAcc.y = clamp(state.mouseAcc.y - dy * 0.0032, -1, 1);
});

// Drag steering (used on touch screens and whenever pointer lock is unavailable).
dom.canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'playing' && state.mode !== 'countdown') return;
  if (state.locked && e.pointerType === 'mouse') return;
  if (e.button !== undefined && e.pointerType === 'mouse' && e.button !== 0) return;
  state.drag.active = true;
  state.drag.id = e.pointerId;
  state.drag.startX = e.clientX;
  state.drag.startY = e.clientY;
  state.drag.x = 0;
  state.drag.y = 0;
  state.drag.touch = e.pointerType !== 'mouse';
  try {
    dom.canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  e.preventDefault();
});

dom.canvas.addEventListener('pointermove', (e) => {
  if (!state.drag.active || e.pointerId !== state.drag.id) return;
  if (state.drag.touch) {
    const radius = Math.max(46, Math.min(window.innerWidth, window.innerHeight) * 0.2);
    state.drag.x = clamp((e.clientX - state.drag.startX) / radius, -1, 1);
    state.drag.y = clamp(-(e.clientY - state.drag.startY) / radius, -1, 1);
  } else {
    state.drag.x = clamp((e.clientX - state.drag.startX) / (window.innerWidth * 0.2), -1, 1);
    state.drag.y = clamp(-(e.clientY - state.drag.startY) / (window.innerHeight * 0.26), -1, 1);
  }
});

function endDrag(e) {
  if (!state.drag.active) return;
  if (e && e.pointerId !== undefined && e.pointerId !== state.drag.id) return;
  state.drag.active = false;
  state.drag.x = 0;
  state.drag.y = 0;
}
dom.canvas.addEventListener('pointerup', endDrag);
dom.canvas.addEventListener('pointercancel', endDrag);
dom.canvas.addEventListener('lostpointercapture', endDrag);
dom.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Touch boost button.
dom.boostBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  state.touchBoost = true;
  dom.boostBtn.classList.add('active');
  try { dom.boostBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
});
function releaseTouchBoost(e) {
  if (e) e.preventDefault();
  state.touchBoost = false;
  dom.boostBtn.classList.remove('active');
}
dom.boostBtn.addEventListener('pointerup', releaseTouchBoost);
dom.boostBtn.addEventListener('pointercancel', releaseTouchBoost);
dom.boostBtn.addEventListener('lostpointercapture', releaseTouchBoost);

// Buttons.
dom.startBtn.addEventListener('click', () => startRun());
dom.retryBtn.addEventListener('click', () => startRun());
dom.resumeBtn.addEventListener('click', () => resumeGame());
dom.pauseRestartBtn.addEventListener('click', () => { dom.pause.classList.add('is-hidden'); startRun(); });
dom.pauseMenuBtn.addEventListener('click', () => goMenu());
dom.resultMenuBtn.addEventListener('click', () => goMenu());
dom.pauseBtn.addEventListener('click', () => pauseGame());
dom.muteBtn.addEventListener('click', () => toggleMute());

// ============================================================
// Resize
// ============================================================
function resize() {
  const w = Math.max(320, window.innerWidth);
  const h = Math.max(320, window.innerHeight);
  const maxDpr = state.software ? 0.85 : w < 800 ? 1.5 : 1.6;
  const dpr = Math.min(state.dpr || window.devicePixelRatio || 1, maxDpr);
  if (world) world.resize(w, h, dpr);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

// ============================================================
// Boot
// ============================================================
async function boot() {
  try {
    await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2000))]);
  } catch {
    /* fall back to system fonts */
  }

  try {
    renderer = new THREE.WebGLRenderer({
      canvas: dom.canvas,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    console.error('WebGL initialization failed', err);
    dom.loading.innerHTML = '<span style="max-width:420px;text-align:center;line-height:2">WEBGL COULD NOT START<br/>ENABLE HARDWARE ACCELERATION OR TRY ANOTHER BROWSER</span>';
    return;
  }

  renderer.setClearColor(0x07031c, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  // Detect CPU rasterisers (SwiftShader / llvmpipe) and start at a lighter
  // internal resolution. Gameplay timing is frame-rate independent.
  let gpuName = '';
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  } catch {
    /* ignore */
  }
  state.software = /swiftshader|llvmpipe|software|softpipe|basic render/i.test(gpuName);
  state.dpr = state.software ? 0.85 : Math.min(window.devicePixelRatio || 1, 1.6);

  // Touch capability detection for UI + boost button.
  const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window);
  if (isTouch) document.body.classList.add('touch');

  state.muted = loadMuted();
  audio.muted = state.muted;
  document.body.classList.toggle('muted', state.muted);
  refreshBestLabel();

  world = createWorld(renderer);
  resize();
  window.__GJ__ = { state, world, renderer, audio };

  // Initialize title-screen attract state.
  world.resetRun();
  world.overlay.setLayout('menu');
  state.mode = 'menu';
  state.s = 10;
  state.menuS = 10;
  state.px = 0;
  state.py = 0;
  world.updateCamera(state.s, 0, 0, 0, 0, 0, 0, 0, 0, 0, 70);
  world.updateAmbient(0.016, 0, state.s, 6.2, 0);

  lastFrame = performance.now();
  requestAnimationFrame((t) => {
    lastFrame = t;
    tick(t);
    requestAnimationFrame(() => dom.loading.classList.add('done'));
  });
}

boot();
