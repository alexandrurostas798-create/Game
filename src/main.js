import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import './style.css';

import {
  SHARDS, MINES, GUSTS, SECTORS, FINISH_DIST, MAX_X, MIN_Y, MAX_Y,
  SHARD_POINTS, CHAIN_WINDOW, CHAIN_MAX, GOLD_COUNT, speedAt, sectorIndexAt,
} from './track.js';
import { createWorld } from './world.js';
import { createHud } from './hud.js';
import { SoundEngine } from './audio.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth01 = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

// ---------------- Gameplay tuning ----------------
const GAME = {
  STICK_MAX: 40,       // equilibrium tilt (deg) at full stick deflection (past the fall limit)
  K: 11,               // angular restoring stiffness (1/s^2)
  DAMP: 4.6,           // angular damping
  FALL_TILT: 28,       // tilt beyond this starts the fall timer
  FALL_TIME: 0.95,     // seconds over the limit before you tumble off
  DANGER_TILT: 19,
  GYRO_TIME: 1.15,
  GYRO_COOLDOWN: 7.0,
  GYRO_K: 30,
  GYRO_DAMP: 9,
  GYRO_WIND_SCALE: 0.12,
  LATERAL_GAIN: 15.5,  // m/s per radian of roll
  VERTICAL_GAIN: 13,   // m/s per radian of pitch
  SHARD_RADIUS: 2.1,
  MINE_RADIUS: 1.95,
  MINE_KICK_ROLL: 1.2,
  MINE_KICK_PITCH: 0.9,
  POISE_TILT: 9,
  POISE_RATE: 12,
  FINISH_BONUS: 1500,
  COUNT_STEP: 0.9,
  GUST_WARN_DIST: 50,
  GUST_RAMP_IN: 0.32,
  GUST_RAMP_OUT: 0.38,
};

const BEST_KEY = 'gj_prism_balance_best_v1';
const MUTE_KEY = 'gj_prism_balance_muted_v1';

const $ = (id) => document.getElementById(id);

// ---------------- Boot ----------------
const canvas = $('scene');
const world = createWorld(canvas);
const audio = new SoundEngine();
const hud = createHud({
  onStart: () => startRun(),
  onPause: () => togglePause(),
  onMute: () => toggleMute(),
  onResume: () => togglePause(),
  onRestart: () => startRun(),
  onMenu: () => goMenu(),
  onGyro: () => activateGyro(),
});

function readBest() {
  try {
    const v = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
    return Number.isFinite(v) ? v : 0;
  } catch (e) {
    return 0;
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch (e) { /* storage may be blocked */ }
}

let best = readBest();
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* ignore */ }
audio.muted = muted;
hud.setMuted(muted);
hud.setBest(best);

// ---------------- State ----------------
const state = {
  mode: 'menu',
  time: 0,
  runTime: 0,
  finishTime: 0,
  countT: 0,
  countLast: 0,
  goT: 0,
  dist: 0, px: 0, py: 0,
  roll: 0, pitch: 0, rollVel: 0, pitchVel: 0,
  speed: 0,
  windX: 0, windY: 0, gustEnv: 0,
  gyroTimer: 0, gyroCooldown: 0, gyroFlash: 0,
  tiltDeg: 0, danger: 0, fallTimer: 0, fallFrac: 0,
  fallT: 0, fallDir: 1,
  finishT: 0, finishFlare: 0, camLookUp: 0,
  shake: 0,
  chain: 0, chainTimer: 0, bestChain: 0,
  shardCount: 0, goldCount: 0, shardPts: 0, poisePts: 0, poiseTime: 0,
  hitCount: 0,
  score: 0,
  finishBonus: 0,
  shardFlags: new Uint8Array(SHARDS.length),
  mineFlags: new Uint8Array(MINES.length),
  gustWarned: new Uint8Array(GUSTS.length),
  gustStarted: new Uint8Array(GUSTS.length),
  activeGust: null,
  warnGust: null,
  sectorIndex: 0,
  edgeWarnCd: 0,
  pausedFrom: 'playing',
  result: null,
  best,
  muted,
};

const input = {
  pointerActive: false,
  pointerId: null,
  pointerType: 'mouse',
  originX: 0,
  originY: 0,
  dragScreenX: 0,
  dragScreenY: 0,
  vecX: 0, vecY: 0,
  keys: new Set(),
  keyX: 0, keyY: 0,
  x: 0, y: 0,
  hintHidden: false,
};

const auto = { enabled: false };

function resetPointer() {
  input.pointerActive = false;
  input.pointerId = null;
  input.vecX = 0;
  input.vecY = 0;
  hud.hideDragRing();
}

function resetRunState() {
  state.runTime = 0;
  state.finishTime = 0;
  state.countT = 0;
  state.countLast = 0;
  state.goT = 0;
  state.dist = 0; state.px = 0; state.py = 0;
  state.roll = 0; state.pitch = 0; state.rollVel = 0; state.pitchVel = 0;
  state.speed = 0;
  state.windX = 0; state.windY = 0; state.gustEnv = 0;
  state.gyroTimer = 0; state.gyroCooldown = 0; state.gyroFlash = 0;
  state.tiltDeg = 0; state.danger = 0; state.fallTimer = 0; state.fallFrac = 0;
  state.fallT = 0; state.fallDir = 1;
  state.finishT = 0; state.finishFlare = 0; state.camLookUp = 0;
  state.shake = 0;
  state.chain = 0; state.chainTimer = 0; state.bestChain = 0;
  state.shardCount = 0; state.goldCount = 0; state.shardPts = 0; state.poisePts = 0; state.poiseTime = 0;
  state.hitCount = 0;
  state.score = 0; state.finishBonus = 0;
  state.shardFlags.fill(0);
  state.mineFlags.fill(0);
  state.gustWarned.fill(0);
  state.gustStarted.fill(0);
  state.activeGust = null;
  state.warnGust = null;
  state.sectorIndex = 0;
  state.edgeWarnCd = 0;
  state.result = null;
  input.keys.clear();
  input.keyX = 0; input.keyY = 0;
  input.x = 0; input.y = 0;
  resetPointer();
  world.resetFx();
}

// ---------------- Flow ----------------
function startRun() {
  audio.init();
  audio.click();
  resetRunState();
  state.mode = 'countdown';
  state.countT = GAME.COUNT_STEP * 3;
  state.countLast = 4;
  hud.setMode('countdown');
  hud.hideBanner();
  audio.setMuted(state.muted);
  state.time = state.time || 0;
}

function startPlaying() {
  state.mode = 'playing';
  state.goT = 0.85;
  state.runTime = 0;
  hud.setMode('playing');
  hud.showGo('TILT INTO THE CURRENT');
  audio.countdownTick(true);
  state.shake = Math.max(state.shake, 0.1);
}

function goMenu() {
  if (state.mode === 'paused') {
    // resume clock state before resetting
  }
  audio.init();
  audio.click();
  resetRunState();
  state.mode = 'menu';
  hud.setMode('menu');
  hud.setBest(state.best);
  audio.update({ speed: 0, wind: 0, tilt: 0, active: false, time: state.time });
}

function togglePause() {
  if (state.mode === 'paused') {
    state.mode = state.pausedFrom || 'playing';
    hud.setMode(state.mode);
    input.keys.clear();
    input.keyX = 0; input.keyY = 0;
    input.x = 0; input.y = 0;
    resetPointer();
    lastFrame = performance.now();
    audio.click();
    return;
  }
  if (state.mode !== 'playing' && state.mode !== 'countdown') return;
  state.pausedFrom = state.mode;
  state.mode = 'paused';
  resetPointer();
  input.keys.clear();
  input.keyX = 0; input.keyY = 0;
  input.x = 0; input.y = 0;
  hud.setMode('paused');
  hud.setBest(state.best);
  audio.click();
  audio.update({ speed: 0, wind: 0, tilt: 0, active: false, time: state.time });
}

function toggleMute() {
  state.muted = !state.muted;
  audio.init();
  audio.setMuted(state.muted);
  hud.setMuted(state.muted);
  try { localStorage.setItem(MUTE_KEY, state.muted ? '1' : '0'); } catch (e) { /* ignore */ }
  audio.click();
}

function activateGyro() {
  if (state.mode !== 'playing') return;
  if (state.gyroTimer > 0 || state.gyroCooldown > 0) return;
  state.gyroTimer = GAME.GYRO_TIME;
  state.gyroFlash = 1;
  state.shake = Math.max(state.shake, 0.3);
  audio.gyro();
  world.gyroPulse();
  world.burst('gyro', state.px, state.py + 0.4, state.dist, 16, 0.9);
}

function triggerFall() {
  if (state.mode !== 'playing') return;
  state.mode = 'falling';
  state.fallT = 0;
  state.fallDir = state.roll >= 0 ? 1 : -1;
  state.gyroTimer = 0;
  state.shake = 1;
  resetPointer();
  hud.setMode('falling');
  hud.toast('OVER THE LIMIT', 'danger', 'THE PLATFORM TIPS');
  audio.fall();
}

function triggerFinish() {
  if (state.mode !== 'playing') return;
  state.mode = 'finishing';
  state.finishT = 0;
  state.finishTime = state.runTime;
  state.finishBonus = GAME.FINISH_BONUS;
  state.gyroTimer = 0;
  state.shake = Math.max(state.shake, 0.2);
  resetPointer();
  hud.setMode('finishing');
  hud.hideBanner();
  hud.sectorFlash('PRISM SPIRE', 'HORIZON REACHED', 'HOLD YOUR BALANCE');
  world.burst('win', 0, 18, FINISH_DIST + 46, 70, 2.8);
  world.burst('win', 0, 32, FINISH_DIST + 58, 46, 2.2);
  audio.win();
}

function endRun(win) {
  const distanceScore = Math.floor(Math.min(state.dist, FINISH_DIST));
  const score = distanceScore + state.shardPts + Math.floor(state.poisePts) + (win ? state.finishBonus : 0);
  const isBest = score > state.best;
  if (isBest) {
    state.best = score;
    writeBest(score);
  }
  let subtitle;
  if (win) {
    if (state.shardCount === SHARDS.length) subtitle = 'Every shard, every gust, total mastery of the glass.';
    else if (state.goldCount === GOLD_COUNT) subtitle = `Flawless balance — and you caught all ${GOLD_COUNT} radiant shards.`;
    else if (state.hitCount === 0) subtitle = 'You reached the Spire without touching a single storm mine.';
    else subtitle = 'You rode the prism current all the way to the Spire.';
  } else {
    const pct = Math.round((state.dist / FINISH_DIST) * 100);
    const where = `${Math.floor(state.dist)} m — ${pct}% of the way to the Spire`;
    subtitle = `The storm tipped your platform at ${where}. Keep the bubble inside the ring.`;
  }
  state.result = {
    win,
    score,
    isBest,
    best: state.best,
    distance: Math.min(state.dist, FINISH_DIST),
    shards: state.shardCount,
    gold: state.goldCount,
    bestChain: state.bestChain || 1,
    poisePts: Math.floor(state.poisePts),
    shardPts: state.shardPts,
    finishBonus: win ? state.finishBonus : 0,
    time: win ? state.finishTime : state.runTime,
    hits: state.hitCount,
    subtitle,
  };
  state.mode = 'result';
  hud.setMode('result');
  hud.setBest(state.best, isBest);
  hud.showResult(state.result);
  audio.update({ speed: 0, wind: 0, tilt: 0, active: false, time: state.time });
}

// ---------------- Simulation ----------------
function onSectorChange(index) {
  const sec = SECTORS[index];
  hud.sectorFlash(`SECTOR 0${sec.id}`, sec.name, 'HOLD THE GLASS STEADY');
  hud.toast(`SECTOR 0${sec.id} // ${sec.name}`, 'info', index === 2 ? 'STORM-FORCE GUSTS INBOUND' : 'WINDS ARE PICKING UP');
  audio.sector();
}

function updateGusts(dt) {
  if (state.activeGust) {
    const ag = state.activeGust;
    ag.t += dt;
    if (ag.t >= ag.g.dur) state.activeGust = null;
  }
  if (!state.activeGust) {
    for (const g of GUSTS) {
      if (!state.gustStarted[g.id] && state.dist >= g.s) {
        state.gustStarted[g.id] = 1;
        state.activeGust = { g, t: 0 };
        audio.gustHit();
        state.shake = Math.max(state.shake, 0.42);
        break;
      }
    }
  }
  let nextWarn = null;
  let bestD = Infinity;
  for (const g of GUSTS) {
    if (state.gustStarted[g.id]) continue;
    const d = g.s - state.dist;
    if (d > 0 && d <= GAME.GUST_WARN_DIST && d < bestD) {
      bestD = d;
      nextWarn = g;
    }
  }
  state.warnGust = nextWarn;
  if (nextWarn && !state.gustWarned[nextWarn.id]) {
    state.gustWarned[nextWarn.id] = 1;
    audio.gustWarn();
    state.shake = Math.max(state.shake, 0.12);
  }
}

function collectShard(sh) {
  state.shardFlags[sh.id] = 1;
  state.chain = Math.min(CHAIN_MAX, state.chain + 1);
  state.chainTimer = CHAIN_WINDOW;
  state.bestChain = Math.max(state.bestChain, state.chain);
  const base = SHARD_POINTS * (sh.gold ? 2 : 1);
  const pts = base * state.chain;
  state.shardPts += pts;
  state.shardCount++;
  if (sh.gold) state.goldCount++;
  audio[sh.gold ? 'goldShard' : 'shard'](state.chain);
  world.burst(sh.gold ? 'gold' : 'shard', sh.x, sh.y, sh.s, sh.gold ? 24 : 13, sh.gold ? 1.3 : 1);
  hud.pickup(`+${pts}`, `${sh.gold ? 'RADIANT ×2 · ' : 'LIGHT SHARD · '}CHAIN ×${state.chain}`, sh.gold);
  state.shake = Math.max(state.shake, 0.1);
}

function hitMine(m) {
  state.mineFlags[m.id] = 1;
  state.hitCount++;
  const dx = m.x - state.px;
  const dy = m.y - state.py;
  const sx = Math.abs(dx) > 0.3 ? Math.sign(dx) : (Math.random() < 0.5 ? -1 : 1);
  const sy = Math.abs(dy) > 0.3 ? Math.sign(dy) : (Math.random() < 0.5 ? -1 : 1);
  state.rollVel += -sx * GAME.MINE_KICK_ROLL;
  state.pitchVel += -sy * GAME.MINE_KICK_PITCH;
  state.chain = 0;
  state.chainTimer = 0;
  state.shake = 1;
  audio.mine();
  world.burst('mine', m.x, m.y, m.s, 28, 1.35);
  hud.toast('STORM MINE', 'danger', 'KICKED OFF BALANCE · CHAIN LOST');
}

function stepSim(dt) {
  state.time += dt;
  state.runTime += dt;

  // Gyro timers.
  if (state.gyroTimer > 0) {
    state.gyroTimer -= dt;
    if (state.gyroTimer <= 0) {
      state.gyroTimer = 0;
      state.gyroCooldown = GAME.GYRO_COOLDOWN;
    }
  } else if (state.gyroCooldown > 0) {
    state.gyroCooldown = Math.max(0, state.gyroCooldown - dt);
    if (state.gyroCooldown === 0) {
      audio.gyroReady();
      hud.gyroReadyFlash();
    }
  }

  // Sector transitions.
  const secIdx = sectorIndexAt(state.dist);
  if (secIdx !== state.sectorIndex) {
    state.sectorIndex = secIdx;
    onSectorChange(secIdx);
  }

  updateGusts(dt);

  const gyroOn = state.gyroTimer > 0;
  const windScale = gyroOn ? GAME.GYRO_WIND_SCALE : 1;

  // Wind = active gust envelope + deterministic turbulence.
  let env = 0;
  let gwx = 0;
  let gwy = 0;
  if (state.activeGust) {
    const ag = state.activeGust;
    const g = ag.g;
    env = smooth01(Math.min(1, ag.t / GAME.GUST_RAMP_IN)) * smooth01(Math.min(1, (g.dur - ag.t) / GAME.GUST_RAMP_OUT));
    gwx = g.wx;
    gwy = g.wy;
  }
  state.gustEnv = env;
  const turbAmp = SECTORS[state.sectorIndex].turbulence;
  const tx = (Math.sin(state.time * 5.3) * 0.55 + Math.sin(state.time * 8.9 + 1.2) * 0.3 + Math.sin(state.time * 13.7 + 0.4) * 0.15) * turbAmp;
  const ty = (Math.sin(state.time * 4.7 + 2.1) * 0.5 + Math.sin(state.time * 9.3 + 0.3) * 0.3 + Math.sin(state.time * 14.9 + 1.7) * 0.15) * turbAmp;
  state.windX = (gwx * env + tx) * windScale;
  state.windY = (gwy * env + ty) * windScale;

  // Forward speed eases toward the sector pace.
  const targetSpeed = speedAt(state.dist);
  state.speed += (targetSpeed - state.speed) * (1 - Math.exp(-2.2 * dt));

  // Angular dynamics: spring toward (stick + wind) equilibrium.
  const eqRoll = (input.x * GAME.STICK_MAX + state.windX) * DEG2RAD;
  const eqPitch = (-input.y * GAME.STICK_MAX + state.windY) * DEG2RAD;
  let aRoll = GAME.K * (eqRoll - state.roll) - GAME.DAMP * state.rollVel;
  let aPitch = GAME.K * (eqPitch - state.pitch) - GAME.DAMP * state.pitchVel;
  if (gyroOn) {
    aRoll += -GAME.GYRO_K * state.roll - GAME.GYRO_DAMP * state.rollVel;
    aPitch += -GAME.GYRO_K * state.pitch - GAME.GYRO_DAMP * state.pitchVel;
  }
  state.rollVel = clamp(state.rollVel + aRoll * dt, -7, 7);
  state.pitchVel = clamp(state.pitchVel + aPitch * dt, -7, 7);
  state.roll += state.rollVel * dt;
  state.pitch += state.pitchVel * dt;

  // Glide: roll steers sideways, pitch changes altitude.
  state.dist += state.speed * dt;
  state.px += Math.sin(state.roll) * GAME.LATERAL_GAIN * dt;
  state.py += Math.sin(state.pitch) * GAME.VERTICAL_GAIN * dt;

  // Soft corridor edges (invisible wind walls).
  if (state.px > MAX_X) state.px += (MAX_X - state.px) * Math.min(1, 4.5 * dt);
  else if (state.px < -MAX_X) state.px += (-MAX_X - state.px) * Math.min(1, 4.5 * dt);
  if (state.py > MAX_Y) state.py += (MAX_Y - state.py) * Math.min(1, 4.5 * dt);
  else if (state.py < MIN_Y) state.py += (MIN_Y - state.py) * Math.min(1, 4.5 * dt);
  state.edgeWarnCd = Math.max(0, state.edgeWarnCd - dt);
  if (state.edgeWarnCd === 0 && (Math.abs(state.px) > MAX_X - 1.6 || state.py > MAX_Y - 1.2 || state.py < MIN_Y + 1.2)) {
    state.edgeWarnCd = 5;
    hud.toast('EDGE OF THE CURRENT', 'warn', 'STEER BACK TO THE LANE');
  }

  // Tilt / fall tracking.
  const tiltRad = Math.hypot(state.roll, state.pitch);
  state.tiltDeg = tiltRad * RAD2DEG;
  state.danger = clamp((state.tiltDeg - 11) / (GAME.FALL_TILT - 11), 0, 1);
  if (state.tiltDeg > GAME.FALL_TILT) state.fallTimer += dt;
  else state.fallTimer = Math.max(0, state.fallTimer - dt * 2.4);
  state.fallFrac = clamp(state.fallTimer / GAME.FALL_TIME, 0, 1);

  // Chain timeout.
  if (state.chain > 0) {
    state.chainTimer -= dt;
    if (state.chainTimer <= 0) {
      state.chain = 0;
      state.chainTimer = 0;
      audio.chainLost();
    }
  }

  // Poise bonus for keeping the platform calm.
  if (state.tiltDeg < GAME.POISE_TILT) {
    state.poiseTime += dt;
    state.poisePts += GAME.POISE_RATE * dt;
  }

  // Shard & mine interactions. Tested across a generous window along s so a
  // fast frame can never tunnel past a pickup or a mine between two steps.
  for (const sh of SHARDS) {
    if (state.shardFlags[sh.id] !== 0) continue;
    const d = sh.s - state.dist;
    if (d < -2.4) {
      state.shardFlags[sh.id] = 2;
    } else if (d <= 0.9 && Math.hypot(sh.x - state.px, sh.y - state.py) < GAME.SHARD_RADIUS) {
      collectShard(sh);
    }
  }
  for (const m of MINES) {
    if (state.mineFlags[m.id] !== 0) continue;
    const d = m.s - state.dist;
    if (d < -2.4) {
      state.mineFlags[m.id] = 2;
    } else if (d <= 0.9 && Math.hypot(m.x - state.px, m.y - state.py) < GAME.MINE_RADIUS) {
      hitMine(m);
    }
  }

  state.score = Math.floor(state.dist) + state.shardPts + Math.floor(state.poisePts);

  // End conditions.
  if (state.fallFrac >= 1) {
    triggerFall();
    return;
  }
  if (state.dist >= FINISH_DIST) {
    triggerFinish();
  }
}

function stepCountdown(dt) {
  state.time += dt;
  state.countT -= dt;
  state.shake = Math.max(0, state.shake - state.shake * 4 * dt);
  const n = Math.max(1, Math.ceil(state.countT / GAME.COUNT_STEP));
  if (n !== state.countLast && state.countT > 0) {
    state.countLast = n;
    const sub = n === 3 ? 'STEADY THE PLATFORM' : n === 2 ? 'GRIP THE GLASS JOYSTICK' : 'EYES ON THE SPIRE';
    hud.countdown(String(n), sub);
    audio.countdownTick(false);
  }
  if (state.countT <= 0) startPlaying();
}

function stepFalling(dt) {
  state.time += dt;
  state.fallT = Math.min(1, state.fallT + dt / 1.15);
  state.speed *= Math.exp(-3.5 * dt);
  state.dist += state.speed * dt * 0.45;
  if (state.fallT >= 1) endRun(false);
  else updateHudFrame();
}

function stepFinishing(dt) {
  state.time += dt;
  state.finishT += dt;
  state.speed *= Math.exp(-1.9 * dt);
  state.dist += state.speed * dt;
  // Auto-level the platform while gliding to a stop at the Spire.
  const aRoll = 16 * (0 - state.roll) - 7 * state.rollVel;
  const aPitch = 16 * (0 - state.pitch) - 7 * state.pitchVel;
  state.rollVel += aRoll * dt;
  state.pitchVel += aPitch * dt;
  state.roll += state.rollVel * dt;
  state.pitch += state.pitchVel * dt;
  state.px += (0 - state.px) * Math.min(1, 1.2 * dt);
  state.py += (0 - state.py) * Math.min(1, 1.2 * dt);
  state.tiltDeg = Math.hypot(state.roll, state.pitch) * RAD2DEG;
  state.danger *= Math.exp(-3 * dt);
  state.fallFrac = 0;
  state.finishFlare = Math.min(1, state.finishT / 1.1);
  const cineTarget = Math.min(1, state.finishT / 1.1) * 0.27;
  state.camLookUp += (cineTarget - state.camLookUp) * Math.min(1, 3 * dt);
  if (state.finishT >= 1.95) endRun(true);
  else updateHudFrame();
}

function substepPlaying(dt) {
  let remaining = dt;
  let guard = 0;
  while (remaining > 1e-5 && guard++ < 12) {
    const h = Math.min(1 / 60, remaining);
    stepSim(h);
    remaining -= h;
    if (state.mode !== 'playing') break;
  }
}

// ---------------- Autopilot (debug / verification) ----------------
function applyAutopilot() {
  if (state.mode !== 'playing') return;
  // Follow the line of upcoming shards with a look-ahead "carrot" so the turn
  // into a slalom starts early, the way a careful human flies the course.
  const ahead = [];
  for (const sh of SHARDS) {
    if (state.shardFlags[sh.id] !== 0) continue;
    if (sh.s > state.dist - 1.5) ahead.push(sh);
    if (ahead.length >= 5) break;
  }
  const look = Math.max(13, state.speed * 0.6);
  const sL = state.dist + look;
  let tx = 0;
  let ty = 0;
  if (ahead.length > 0 && sL <= ahead[0].s) {
    // Between the deck's current position and the first shard ahead.
    const t = clamp((sL - state.dist) / Math.max(2, ahead[0].s - state.dist), 0, 1);
    tx = state.px + (ahead[0].x - state.px) * t;
    ty = state.py + (ahead[0].y - state.py) * t;
  } else if (ahead.length > 0) {
    // Interpolate along the polyline of upcoming shards.
    let a = ahead[0];
    let b = ahead[0];
    for (let i = 0; i < ahead.length - 1 && ahead[i].s <= sL; i++) {
      a = ahead[i];
      b = ahead[i + 1];
    }
    const t = a === b ? 0 : clamp((sL - a.s) / Math.max(1, b.s - a.s), 0, 1);
    tx = a.x + (b.x - a.x) * t;
    ty = a.y + (b.y - a.y) * t;
  }
  // Sidestep any storm mine sitting on the carrot line.
  for (const m of MINES) {
    if (state.mineFlags[m.id] !== 0) continue;
    const dm = m.s - state.dist;
    if (dm < 4 || dm > look + 16) continue;
    const t = clamp((m.s - state.dist) / look, 0, 1.4);
    const lx = state.px + (tx - state.px) * t;
    const ly = state.py + (ty - state.py) * t;
    const dx = lx - m.x;
    const dy = ly - m.y;
    const dl = Math.hypot(dx, dy);
    if (dl < 3.0) {
      const nx = dl > 0.05 ? dx / dl : 0;
      const ny = dl > 0.05 ? dy / dl : (m.y > 0 ? -1 : 1);
      tx = clamp(tx + nx * (3.2 - dl), -6.9, 6.9);
      ty = clamp(ty + ny * (3.2 - dl), -3.4, 4.8);
    }
  }
  const T = Math.max(0.3, look / Math.max(18, state.speed));
  const wantVx = clamp((tx - state.px) / T, -5.6, 5.6);
  const wantVy = clamp((ty - state.py) / T, -4.2, 4.2);
  const wantRoll = clamp(Math.asin(clamp(wantVx / GAME.LATERAL_GAIN, -0.6, 0.6)), -0.26, 0.26);
  const wantPitch = clamp(Math.asin(clamp(wantVy / GAME.VERTICAL_GAIN, -0.6, 0.6)), -0.21, 0.21);
  // PD command on the total equilibrium angle (clamped inside the fall limit),
  // then compensate for the wind. This keeps the autopilot's tilt statistics
  // well inside the 28° safe envelope.
  const SAFE_EQ = 22;
  const rDeg = state.roll * RAD2DEG;
  const pDeg = state.pitch * RAD2DEG;
  const rvDeg = state.rollVel * RAD2DEG;
  const pvDeg = state.pitchVel * RAD2DEG;
  const wRollDeg = wantRoll * RAD2DEG;
  const wPitchDeg = wantPitch * RAD2DEG;
  const eqRollDeg = clamp(wRollDeg + (wRollDeg - rDeg) * 0.9 - rvDeg * 0.2, -SAFE_EQ, SAFE_EQ);
  const eqPitchDeg = clamp(wPitchDeg + (wPitchDeg - pDeg) * 0.9 - pvDeg * 0.2, -SAFE_EQ, SAFE_EQ);
  input.x = clamp((eqRollDeg - state.windX) / GAME.STICK_MAX, -1, 1);
  input.y = clamp(-(eqPitchDeg - state.windY) / GAME.STICK_MAX, -1, 1);
  // Respect the same unit-circle limit as a touch/mouse drag, so a successful
  // autopilot run proves the course is clearable with the most limited input.
  const mag = Math.hypot(input.x, input.y);
  if (mag > 1) {
    input.x /= mag;
    input.y /= mag;
  }
  if (state.tiltDeg > 23 && state.fallTimer > 0.04 && state.gyroCooldown === 0 && state.gyroTimer === 0) {
    activateGyro();
  }
}

// ---------------- Cinematic / menu stick demo ----------------
function updateInput(dt) {
  if (state.mode !== 'playing') {
    const rate = 1 - Math.exp(-10 * dt);
    input.x += (0 - input.x) * rate;
    input.y += (0 - input.y) * rate;
    return;
  }
  if (auto.enabled) return; // autopilot sets input.x / input.y directly
  let tx = 0;
  let ty = 0;
  let rate = 9.5;
  if (input.pointerActive) {
    tx = input.vecX;
    ty = input.vecY;
    rate = 16;
  } else if (input.keyX !== 0 || input.keyY !== 0) {
    tx = input.keyX;
    ty = input.keyY;
  } else {
    rate = 11;
  }
  const k = 1 - Math.exp(-rate * dt);
  input.x += (tx - input.x) * k;
  input.y += (ty - input.y) * k;
}

function updateHudFrame() {
  const gyroActive = state.gyroTimer > 0;
  const gyroReady = state.gyroCooldown <= 0 && !gyroActive;
  let gustInfo = null;
  if (state.mode === 'playing') {
    if (state.activeGust) {
      const g = state.activeGust.g;
      gustInfo = { phase: 'active', name: g.name, dirText: g.dirText, arrowDeg: g.arrowDeg };
    } else if (state.warnGust) {
      const g = state.warnGust;
      gustInfo = { phase: 'warn', name: g.name, dirText: g.dirText, arrowDeg: g.arrowDeg };
    }
  }
  hud.update({
    dist: state.dist,
    speed: state.speed,
    score: state.score,
    chain: state.chain,
    chainFrac: state.chain > 0 ? state.chainTimer / CHAIN_WINDOW : 0,
    tiltDeg: state.tiltDeg,
    rollDeg: state.roll * RAD2DEG,
    pitchDeg: state.pitch * RAD2DEG,
    danger: state.mode === 'playing' || state.mode === 'falling' ? state.danger : 0,
    fallFrac: state.mode === 'playing' ? state.fallFrac : 0,
    windX: state.mode === 'playing' ? state.windX : 0,
    windY: state.mode === 'playing' ? state.windY : 0,
    sectorIndex: state.sectorIndex,
    gust: gustInfo,
    gyro: {
      active: gyroActive,
      ready: gyroReady,
      cooldown: state.gyroCooldown,
      cooldownFrac: state.gyroCooldown / GAME.GYRO_COOLDOWN,
    },
    gyroFlash: state.gyroFlash,
  });
}

// ---------------- Input events ----------------
function hideHintOnce() {
  if (!input.hintHidden) {
    input.hintHidden = true;
    hud.hideHint();
  }
}

function updateKeyVector() {
  let x = 0;
  let y = 0;
  const k = input.keys;
  if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
  if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
  input.keyX = x;
  input.keyY = y;
}

const GAME_KEYS = new Set([
  'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Space', 'Escape', 'KeyP', 'KeyM', 'KeyR', 'Enter',
]);

window.addEventListener('keydown', (e) => {
  if (!GAME_KEYS.has(e.code)) return;
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  // Don't swallow Enter/Space on focused buttons (let click handlers run), except during play.
  const onButton = e.target && e.target.tagName === 'BUTTON';
  if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
  e.preventDefault();

  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (!e.repeat) togglePause();
    return;
  }
  if (e.code === 'KeyM') {
    if (!e.repeat) toggleMute();
    return;
  }
  if (e.code === 'KeyR') {
    if (!e.repeat && (state.mode === 'playing' || state.mode === 'paused' || state.mode === 'countdown')) startRun();
    return;
  }
  if (e.code === 'Enter') {
    if (e.repeat) return;
    if (state.mode === 'menu' || state.mode === 'result') startRun();
    else if (state.mode === 'paused') togglePause();
    return;
  }
  if (e.code === 'Space') {
    if (!e.repeat && state.mode === 'playing') {
      activateGyro();
      hideHintOnce();
    }
    return;
  }
  // Steering keys.
  input.keys.add(e.code);
  updateKeyVector();
  if (state.mode === 'playing') hideHintOnce();
});

window.addEventListener('keyup', (e) => {
  if (!GAME_KEYS.has(e.code)) return;
  input.keys.delete(e.code);
  updateKeyVector();
});

window.addEventListener('blur', () => {
  input.keys.clear();
  updateKeyVector();
  resetPointer();
  if (state.mode === 'playing') togglePause();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'playing') togglePause();
});

// Pointer drag = physical joystick deflection.
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'playing') return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  audio.init();
  input.pointerActive = true;
  input.pointerId = e.pointerId;
  input.pointerType = e.pointerType || 'mouse';
  input.originX = e.clientX;
  input.originY = e.clientY;
  input.vecX = 0;
  input.vecY = 0;
  input.dragScreenX = 0;
  input.dragScreenY = 0;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  hud.showDragRing(e.clientX, e.clientY);
  hideHintOnce();
});

canvas.addEventListener('pointermove', (e) => {
  if (!input.pointerActive || e.pointerId !== input.pointerId) return;
  e.preventDefault();
  const radius = input.pointerType === 'touch' ? 64 : 96;
  let dx = e.clientX - input.originX;
  let dy = e.clientY - input.originY;
  const len = Math.hypot(dx, dy);
  if (len > radius) {
    // Slide the virtual pivot so the stick can be re-steered without lifting.
    const nx = dx / len;
    const ny = dy / len;
    input.originX = e.clientX - nx * radius;
    input.originY = e.clientY - ny * radius;
    dx = nx * radius;
    dy = ny * radius;
  }
  input.vecX = dx / radius;
  input.vecY = -dy / radius; // screen up = stick forward
  input.dragScreenX = dx;
  input.dragScreenY = dy;
  hud.moveDragRing(dx, dy);
});

function releasePointer(e) {
  if (!input.pointerActive) return;
  if (e && e.pointerId !== undefined && e.pointerId !== input.pointerId) return;
  try { canvas.releasePointerCapture(input.pointerId); } catch (err) { /* ignore */ }
  resetPointer();
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);
canvas.addEventListener('lostpointercapture', releasePointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('resize', () => {
  world.resize(window.innerWidth, window.innerHeight);
});

// ---------------- World view ----------------
const view = {
  mode: 'menu', time: 0, dist: 0, px: 0, py: 0, roll: 0, pitch: 0,
  stickX: 0, stickY: 0, menuStickX: 0, menuStickY: 0,
  speed: 0, danger: 0, gyroFlash: 0, shake: 0,
  fallT: 0, fallRollExtra: 0, fallPitchExtra: 0, camLookUp: 0,
  shardFlags: state.shardFlags, mineFlags: state.mineFlags,
  gustStrength: 0, gustWx: 0, gustWy: 0, finishFlare: 0,
};

function updateWorld(dt) {
  const attract = state.mode === 'menu';
  const fallT = state.fallT;
  const fallE = smooth01(fallT);
  view.mode = state.mode;
  view.time = state.time;
  view.dist = state.dist;
  view.px = state.px;
  view.py = state.py;
  view.roll = state.roll;
  view.pitch = state.pitch;
  view.stickX = input.x;
  view.stickY = input.y;
  view.menuStickX = attract ? Math.sin(state.time * 0.85) * 0.42 + Math.sin(state.time * 2.3) * 0.07 : 0;
  view.menuStickY = attract ? Math.cos(state.time * 0.62) * 0.3 + Math.sin(state.time * 1.7) * 0.05 : 0;
  view.speed = state.mode === 'menu' || state.mode === 'countdown' ? 0 : state.speed;
  view.danger = state.mode === 'playing' || state.mode === 'falling' ? state.danger : state.mode === 'result' && state.result && !state.result.win ? 0.85 : 0;
  view.gyroFlash = state.gyroFlash;
  view.shake = state.shake;
  view.fallT = state.mode === 'falling' || (state.mode === 'result' && state.result && !state.result.win) ? fallT : 0;
  const tipDir = state.fallDir || 1;
  view.fallRollExtra = state.mode === 'falling' || (state.mode === 'result' && state.result && !state.result.win) ? tipDir * fallE * 1.35 : 0;
  view.fallPitchExtra = state.mode === 'falling' || (state.mode === 'result' && state.result && !state.result.win) ? -fallE * 0.5 : 0;
  view.camLookUp = state.camLookUp;
  view.finishFlare = state.finishFlare;
  view.shardFlags = state.shardFlags;
  view.mineFlags = state.mineFlags;

  // Wind FX for speed lines / gust streaks.
  let gStrength = 0;
  let gwx = 0;
  let gwy = 0;
  if (state.mode === 'playing' && state.activeGust) {
    gStrength = state.gustEnv;
    gwx = state.activeGust.g.wx;
    gwy = state.activeGust.g.wy;
  } else if (state.mode === 'playing' && state.warnGust) {
    gStrength = 0.16 + 0.07 * Math.sin(state.time * 8);
    gwx = state.warnGust.wx;
    gwy = state.warnGust.wy;
  }
  view.gustStrength = gStrength;
  view.gustWx = gwx;
  view.gustWy = gwy;

  world.update(Math.max(0, dt), state.time, view);
}

// ---------------- Main loop ----------------
let lastFrame = performance.now();
let firstFrame = true;

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = clamp((now - lastFrame) / 1000, 0.0001, 0.1);
  lastFrame = now;

  if (state.mode === 'paused') return;

  updateInput(rawDt);

  if (state.mode === 'countdown') {
    stepCountdown(rawDt);
  } else if (state.mode === 'playing') {
    if (auto.enabled) applyAutopilot();
    substepPlaying(rawDt);
    if (state.mode === 'playing' && state.goT > 0) {
      state.goT -= rawDt;
      if (state.goT <= 0) hud.hideCountdown();
    }
  } else if (state.mode === 'falling') {
    stepFalling(rawDt);
  } else if (state.mode === 'finishing') {
    stepFinishing(rawDt);
  } else if (state.mode === 'menu' || state.mode === 'result') {
    state.time += rawDt;
  }

  // Shake & flash decay (frame level).
  state.shake = Math.max(0, state.shake * Math.exp(-4.4 * rawDt) - 0.01 * rawDt);
  state.gyroFlash = Math.max(0, state.gyroFlash - rawDt * 1.9);

  if (state.mode === 'countdown' || state.mode === 'playing' || state.mode === 'falling' || state.mode === 'finishing') {
    updateHudFrame();
  }

  updateWorld(state.mode === 'paused' ? 0 : rawDt);
  world.render();

  // Ambience.
  let windFx = 0;
  if (state.mode === 'playing') windFx = clamp(state.gustEnv * 0.85 + (state.warnGust ? 0.18 : 0), 0, 1);
  audio.update({
    speed: state.mode === 'playing' || state.mode === 'finishing' || state.mode === 'falling' ? state.speed : 0,
    wind: windFx,
    tilt: clamp(state.tiltDeg / GAME.FALL_TILT, 0, 1.2),
    active: state.mode === 'playing' || state.mode === 'finishing' || state.mode === 'falling',
    time: state.time,
  });

  if (firstFrame) {
    firstFrame = false;
    hud.hideLoading();
  }
}

// ---------------- Init ----------------
world.resize(window.innerWidth, window.innerHeight);
hud.setMode('menu');
hud.hideLoading();
state.mode = 'menu';
requestAnimationFrame(frame);

// ---------------- Debug / test hooks ----------------
window.__GJ__ = {
  state,
  input,
  world,
  track: { SHARDS, MINES, GUSTS, SECTORS, FINISH_DIST, GOLD_COUNT },
  game: GAME,
  start: startRun,
  menu: goMenu,
  pause: togglePause,
  gyro: activateGyro,
  info: () => world.getInfo(),
  setAuto(on) { auto.enabled = !!on; },
  skipCountdown() {
    if (state.mode === 'countdown') state.countT = 0.001;
  },
  teleport(dist, px = 0, py = 0) {
    state.dist = clamp(dist, 0, FINISH_DIST - 1);
    state.px = px;
    state.py = py;
    state.sectorIndex = sectorIndexAt(state.dist);
    // Fast-forward gust bookkeeping so skipped gusts don't fire all at once.
    for (const g of GUSTS) {
      if (g.s < state.dist - 4) { state.gustStarted[g.id] = 1; state.gustWarned[g.id] = 1; }
    }
    state.activeGust = null;
    state.warnGust = null;
  },
  simulate(seconds, opts = {}) {
    // Fast-forward the simulation deterministically (no rendering).
    resetRunState();
    state.mode = 'playing';
    state.dist = opts.dist || 0;
    state.px = opts.px || 0;
    state.py = opts.py || 0;
    auto.enabled = opts.auto !== undefined ? !!opts.auto : auto.enabled;
    state.speed = opts.speed !== undefined ? opts.speed : speedAt(state.dist);
    const steps = Math.round(seconds * 60);
    const trace = [];
    for (let i = 0; i < steps; i++) {
      if (state.mode === 'playing') {
        if (auto.enabled) applyAutopilot();
        stepSim(1 / 60);
      } else if (state.mode === 'falling') {
        stepFalling(1 / 60);
      } else if (state.mode === 'finishing') {
        stepFinishing(1 / 60);
      } else break;
      if (opts.trace && state.dist >= (opts.traceFrom || 0) && state.dist <= (opts.traceTo || 1e9) && i % (opts.traceEvery || 6) === 0) {
        trace.push({
          d: +state.dist.toFixed(0), px: +state.px.toFixed(1), py: +state.py.toFixed(1),
          r: +(state.roll * RAD2DEG).toFixed(1), p: +(state.pitch * RAD2DEG).toFixed(1),
          ix: +input.x.toFixed(2), iy: +input.y.toFixed(2),
          wx: +state.windX.toFixed(1), wy: +state.windY.toFixed(1),
          tilt: +state.tiltDeg.toFixed(1), g: state.activeGust ? state.activeGust.g.id : -1,
        });
      }
    }
    if (state.mode === 'result') {
      hud.setMode('result');
      hud.showResult(state.result);
    }
    return {
      mode: state.mode,
      dist: +state.dist.toFixed(1),
      px: +state.px.toFixed(2),
      py: +state.py.toFixed(2),
      score: state.score,
      shards: state.shardCount,
      hits: state.hitCount,
      chain: state.chain,
      bestChain: state.bestChain,
      tiltDeg: +state.tiltDeg.toFixed(1),
      result: state.result,
      trace,
    };
  },
};
