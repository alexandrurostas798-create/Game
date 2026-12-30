import { SECTORS, GUSTS, FINISH_DIST, SHARDS } from './track.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const DIAL_MAX_DEG = 36;
const FALL_DEG = 28;
const DANGER_DEG = 19;
const WARN_DEG = 11;

function windDirLabel(wx, wy) {
  const mag = Math.hypot(wx, wy);
  if (mag < 2.2) return 'AIR STILL';
  const h = wx > 2.5 ? 'RIGHT' : wx < -2.5 ? 'LEFT' : '';
  const v = wy > 2.5 ? 'UP' : wy < -2.5 ? 'DOWN' : '';
  if (h && v) return `UP + ${h}` === 'UP + LEFT' ? 'UP + LEFT' : `${v} + ${h}`;
  const only = h || v;
  return only ? `PUSHING ${only}` : 'CROSSWIND';
}

function windPowerLabel(mag) {
  if (mag < 2.5) return 'CALM';
  if (mag < 13) return 'BREEZE';
  if (mag < 26) return 'GUST';
  return 'STORM';
}

export function createHud(handlers) {
  const el = {
    loading: $('loading'),
    hud: $('hud'),
    menu: $('menu'),
    pause: $('pause'),
    result: $('result'),
    countdown: $('countdown'),
    countdownNum: $('countdownNum'),
    countdownSub: $('countdownSub'),
    sectorNum: $('sectorNum'),
    sectorName: $('sectorName'),
    distVal: $('distVal'),
    speedVal: $('speedVal'),
    scoreVal: $('scoreVal'),
    chainVal: $('chainVal'),
    chainFill: $('chainFill'),
    progressFill: $('progressFill'),
    progressDot: $('progressDot'),
    progressGusts: $('progressGusts'),
    progressTrack: $('progressTrack'),
    windBanner: $('windBanner'),
    windTag: $('windTag'),
    windSub: $('windSub'),
    windArrow: $('windBanner').querySelector('.wind-arrow'),
    pickupToast: $('pickupToast'),
    toasts: $('toasts'),
    tiltCanvas: $('tiltDial'),
    tiltVal: $('tiltVal'),
    tiltStatus: $('tiltStatus'),
    windMiniArrow: $('windMiniArrow'),
    windStrength: $('windStrength'),
    windDirText: $('windDirText'),
    fallFill: $('fallFill'),
    fallLabel: $('fallLabel'),
    btnGyro: $('btnGyro'),
    gyroState: $('gyroState'),
    hudHint: $('hudHint'),
    dangerVeil: $('dangerVeil'),
    gyroFlash: $('gyroFlash'),
    dragRing: $('dragRing'),
    dragKnob: $('dragRing').querySelector('.drag-knob'),
    sectorFlash: $('sectorFlash'),
    sfKicker: $('sfKicker'),
    sfTitle: $('sfTitle'),
    sfSub: $('sfSub'),
    btnMute: $('btnMute'),
    btnPause: $('btnPause'),
    startBtn: $('startBtn'),
    menuBest: $('menuBest'),
    resumeBtn: $('resumeBtn'),
    pauseRestart: $('pauseRestart'),
    pauseMenu: $('pauseMenu'),
    pauseBest: $('pauseBest'),
    resultCard: $('resultCard'),
    resultKicker: $('resultKicker'),
    resultTitle: $('resultTitle'),
    resultSub: $('resultSub'),
    resultScore: $('resultScore'),
    resultBest: $('resultBest'),
    resultBreakdown: $('resultBreakdown'),
    statDist: $('statDist'),
    statShards: $('statShards'),
    statChain: $('statChain'),
    statPoise: $('statPoise'),
    statTime: $('statTime'),
    resultAgain: $('resultAgain'),
    resultMenu: $('resultMenu'),
  };

  // ---- Static progress track ticks ----
  SECTORS.forEach((sec, i) => {
    if (i === 0) return;
    const tick = document.createElement('span');
    tick.className = 'track-sector';
    tick.style.left = `${(sec.start / FINISH_DIST) * 100}%`;
    el.progressTrack.appendChild(tick);
  });
  GUSTS.forEach((g) => {
    const tick = document.createElement('span');
    tick.className = 'track-gust';
    tick.style.left = `${(g.s / FINISH_DIST) * 100}%`;
    el.progressGusts.appendChild(tick);
  });

  // ---- Dial context ----
  const dctx = el.tiltCanvas.getContext('2d');
  const caches = {};

  function setText(node, key, value) {
    if (caches[key] !== value) {
      caches[key] = value;
      node.textContent = value;
    }
  }

  function drawDial(rollDeg, pitchDeg, tiltDeg, danger, fallFrac) {
    const ctx = dctx;
    const S = 260;
    const c = S / 2;
    const R = 104;
    const k = R / DIAL_MAX_DEG;
    ctx.clearRect(0, 0, S, S);

    // Glass disc.
    const bg = ctx.createRadialGradient(c, c - 18, 8, c, c, 126);
    bg.addColorStop(0, 'rgba(28, 30, 78, 0.85)');
    bg.addColorStop(0.72, 'rgba(10, 10, 40, 0.82)');
    bg.addColorStop(1, 'rgba(6, 6, 26, 0.9)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(c, c, 126, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(120, 225, 255, 0.34)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(c, c, 125, 0, Math.PI * 2);
    ctx.stroke();

    // Safe zone + fall ring.
    const rDanger = FALL_DEG * k;
    ctx.fillStyle = 'rgba(255, 63, 134, 0.12)';
    ctx.beginPath();
    ctx.arc(c, c, rDanger + 16, 0, Math.PI * 2);
    ctx.arc(c, c, rDanger, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.fillStyle = `rgba(80, 230, 255, ${0.06 + danger * 0.02})`;
    ctx.beginPath();
    ctx.arc(c, c, rDanger, 0, Math.PI * 2);
    ctx.fill();

    // Fall limit ring (red, pulses in danger).
    ctx.strokeStyle = `rgba(255, 86, 150, ${0.65 + danger * 0.35})`;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.arc(c, c, rDanger, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Caution ring.
    ctx.strokeStyle = 'rgba(255, 200, 87, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(c, c, DANGER_DEG * k, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Gentle ring.
    ctx.strokeStyle = 'rgba(120, 236, 255, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(c, c, WARN_DEG * k, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshair.
    ctx.strokeStyle = 'rgba(150, 220, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c - R - 8, c); ctx.lineTo(c + R + 8, c);
    ctx.moveTo(c, c - R - 8); ctx.lineTo(c, c + R + 8);
    ctx.stroke();

    // Rim ticks.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const major = i % 6 === 0;
      ctx.strokeStyle = major ? 'rgba(210, 245, 255, 0.55)' : 'rgba(120, 220, 255, 0.25)';
      ctx.lineWidth = major ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 111, c + Math.sin(a) * 111);
      ctx.lineTo(c + Math.cos(a) * (major ? 120 : 116), c + Math.sin(a) * (major ? 120 : 116));
      ctx.stroke();
    }

    // Platform glyph at the center.
    ctx.save();
    ctx.translate(c, c);
    ctx.strokeStyle = 'rgba(190, 240, 255, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(15, 0); ctx.lineTo(0, 11); ctx.lineTo(-15, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Tilt bubble.
    let bx = (rollDeg / DIAL_MAX_DEG) * R;
    let by = (-pitchDeg / DIAL_MAX_DEG) * R;
    const bl = Math.hypot(bx, by);
    if (bl > R + 4) {
      bx *= (R + 4) / bl;
      by *= (R + 4) / bl;
    }
    const px = c + bx;
    const py = c + by;
    const col = danger > 0.72 ? [255, 78, 140] : danger > 0.35 ? [255, 196, 92] : [92, 240, 255];
    const colStr = (a) => `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${a})`;

    // Trail.
    const tg = ctx.createLinearGradient(c, c, px, py);
    tg.addColorStop(0, colStr(0.05));
    tg.addColorStop(1, colStr(0.65));
    ctx.strokeStyle = tg;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(px, py);
    ctx.stroke();

    // Bubble glow.
    const glowR = 30 + (fallFrac > 0 ? Math.sin(performance.now() * 0.025) * 6 * fallFrac : 0);
    const gg = ctx.createRadialGradient(px, py, 1, px, py, glowR);
    gg.addColorStop(0, colStr(0.8));
    gg.addColorStop(0.45, colStr(0.28));
    gg.addColorStop(1, colStr(0));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(px, py, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colStr(0.95);
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(px, py, 13.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ---- Mode handling ----
  let mode = 'loading';
  function setMode(next) {
    mode = next;
    const show = (node, on) => node.classList.toggle('is-hidden', !on);
    show(el.menu, next === 'menu');
    show(el.hud, next === 'playing' || next === 'countdown' || next === 'paused' || next === 'falling' || next === 'finishing');
    show(el.pause, next === 'paused');
    show(el.result, next === 'result');
    show(el.countdown, next === 'countdown');
    document.body.dataset.mode = next;
    if (next !== 'playing') {
      el.windBanner.classList.remove('is-on', 'is-warn', 'is-active');
      el.windBanner.classList.add('is-off');
    }
    if (next === 'countdown' || next === 'playing') {
      el.hudHint.classList.remove('is-gone');
      if (next === 'countdown') {
        el.pickupToast.classList.remove('pop', 'gold');
        el.toasts.innerHTML = '';
        el.sectorFlash.classList.remove('show');
        el.dangerVeil.style.opacity = '0';
        el.gyroFlash.style.opacity = '0';
      }
    }
  }

  function showGo(sub) {
    el.countdown.classList.remove('is-hidden');
    el.countdownNum.textContent = 'GO';
    el.countdownSub.textContent = sub || '';
    el.countdownNum.classList.add('go');
    el.countdownNum.classList.remove('tick');
    void el.countdownNum.offsetWidth;
    el.countdownNum.classList.add('tick');
  }

  function hideCountdown() {
    el.countdown.classList.add('is-hidden');
    el.countdownNum.classList.remove('go');
  }

  function hideHint() {
    el.hudHint.classList.add('is-gone');
  }

  function gyroReadyFlash() {
    el.btnGyro.classList.remove('just-ready');
    void el.btnGyro.offsetWidth;
    el.btnGyro.classList.add('just-ready');
    setTimeout(() => el.btnGyro.classList.remove('just-ready'), 800);
  }

  function hideLoading() {
    el.loading.classList.add('is-done');
  }

  // ---- Per-frame HUD update ----
  function update(v) {
    // Distance / score / speed.
    setText(el.distVal, 'dist', String(Math.floor(v.dist)).padStart(4, '0'));
    setText(el.speedVal, 'speed', String(Math.round(v.speed)).padStart(2, '0'));
    setText(el.scoreVal, 'score', String(Math.floor(v.score)).padStart(6, '0'));
    setText(el.chainVal, 'chain', `×${Math.max(1, v.chain)}`);
    const chainFrac = v.chain > 0 ? clamp(v.chainFrac, 0, 1) : 0;
    el.chainFill.style.transform = `scaleX(${chainFrac.toFixed(3)})`;
    el.chainVal.classList.toggle('is-hot', v.chain >= 3);
    el.chainFill.classList.toggle('is-hot', v.chain >= 3);

    const pct = clamp(v.dist / FINISH_DIST, 0, 1);
    el.progressFill.style.transform = `scaleX(${pct.toFixed(4)})`;
    el.progressDot.style.left = `${(pct * 100).toFixed(2)}%`;

    const sec = SECTORS[v.sectorIndex] || SECTORS[0];
    setText(el.sectorNum, 'secNum', String(sec.id).padStart(2, '0'));
    setText(el.sectorName, 'secName', sec.name);

    // Tilt dial & status.
    const tiltDeg = v.tiltDeg;
    const danger = v.danger;
    const fallFrac = clamp(v.fallFrac, 0, 1);
    drawDial(v.rollDeg, v.pitchDeg, tiltDeg, danger, fallFrac);
    setText(el.tiltVal, 'tiltVal', `${Math.round(v.tiltDeg)}°`);
    const status = fallFrac > 0.01 ? 'FALLING!' : tiltDeg > FALL_DEG ? 'CRITICAL' : tiltDeg > DANGER_DEG ? 'TIPPING' : tiltDeg > WARN_DEG ? 'LEANING' : 'LEVEL';
    setText(el.tiltStatus, 'tiltStatus', status);
    el.tiltStatus.dataset.level = fallFrac > 0.01 || tiltDeg > FALL_DEG ? 'crit' : tiltDeg > DANGER_DEG ? 'warn' : tiltDeg > WARN_DEG ? 'caution' : 'ok';
    el.fallFill.style.transform = `scaleX(${fallFrac.toFixed(3)})`;
    setText(el.fallLabel, 'fallLabel', fallFrac > 0.01 ? 'OVER THE LIMIT — RECOVER!' : `TILT LIMIT ${FALL_DEG}°`);

    // Wind readouts.
    const wx = v.windX;
    const wy = v.windY;
    const mag = Math.hypot(wx, wy);
    const arrowDeg = mag > 0.4 ? (Math.atan2(-wy, wx) * 180) / Math.PI : 0;
    el.windMiniArrow.style.transform = `rotate(${arrowDeg.toFixed(1)}deg)`;
    el.windMiniArrow.style.opacity = mag > 2 ? '1' : '0.25';
    setText(el.windStrength, 'windStr', `${windPowerLabel(mag)} · ${Math.round(mag)}°`);
    setText(el.windDirText, 'windDir', windDirLabel(wx, wy));
    el.windStrength.dataset.level = mag > 26 ? 'storm' : mag > 13 ? 'gust' : mag > 2.5 ? 'breeze' : 'calm';

    // Wind banner (warn / active gust).
    const g = v.gust;
    if (g && g.phase) {
      el.windBanner.classList.add('is-on');
      el.windBanner.classList.remove('is-off');
      el.windBanner.classList.toggle('is-warn', g.phase === 'warn');
      el.windBanner.classList.toggle('is-active', g.phase === 'active');
      setText(el.windTag, 'windTag', g.phase === 'warn' ? `${g.name} INCOMING` : g.name);
      setText(el.windSub, 'windSub', g.phase === 'warn' ? `${g.dirText} · BRACE THE STICK` : `${g.dirText} · COUNTER-STEER`);
      el.windArrow.style.transform = `rotate(${g.arrowDeg.toFixed(1)}deg)`;
    } else {
      el.windBanner.classList.remove('is-on', 'is-warn', 'is-active');
    }

    // Gyro button.
    const gy = v.gyro;
    el.btnGyro.classList.toggle('is-ready', gy.ready && !gy.active);
    el.btnGyro.classList.toggle('is-active', gy.active);
    el.btnGyro.classList.toggle('is-cooling', !gy.ready && !gy.active);
    if (gy.active) setText(el.gyroState, 'gyroState', 'LOCKED');
    else if (gy.ready) setText(el.gyroState, 'gyroState', 'READY');
    else setText(el.gyroState, 'gyroState', `${Math.max(0, gy.cooldown).toFixed(1)}s`);
    const ringDeg = gy.active ? 360 : gy.ready ? 360 : (1 - clamp(gy.cooldownFrac, 0, 1)) * 360;
    el.btnGyro.style.setProperty('--ring', `${ringDeg.toFixed(0)}deg`);

    // Screen-space danger veil & gyro flash.
    const veil = clamp((danger - 0.35) * 0.9, 0, 0.75) + fallFrac * 0.2;
    el.dangerVeil.style.opacity = veil.toFixed(3);
    el.gyroFlash.style.opacity = clamp(v.gyroFlash || 0, 0, 1).toFixed(3);
  }

  // ---- Transient feedback ----
  function pickup(text, sub, gold) {
    el.pickupToast.classList.remove('pop', 'gold');
    el.pickupToast.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
    if (gold) el.pickupToast.classList.add('gold');
    // Force reflow to restart the animation.
    void el.pickupToast.offsetWidth;
    el.pickupToast.classList.add('pop');
  }

  function toast(text, tone = 'info', sub = '') {
    const node = document.createElement('div');
    node.className = `toast toast-${tone}`;
    node.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
    el.toasts.appendChild(node);
    while (el.toasts.children.length > 3) el.toasts.firstChild.remove();
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 320);
    }, 1900);
  }

  function sectorFlash(kicker, title, sub = '') {
    el.sfKicker.textContent = kicker;
    el.sfTitle.textContent = title;
    el.sfSub.textContent = sub;
    el.sectorFlash.classList.remove('show');
    void el.sectorFlash.offsetWidth;
    el.sectorFlash.classList.add('show');
  }

  function countdown(num, sub, go = false) {
    el.countdownNum.textContent = num;
    el.countdownSub.textContent = sub || '';
    el.countdownNum.classList.toggle('go', go);
    el.countdownNum.classList.remove('tick');
    void el.countdownNum.offsetWidth;
    el.countdownNum.classList.add('tick');
  }

  // Drag origin indicator.
  function showDragRing(x, y) {
    el.dragRing.style.left = `${x}px`;
    el.dragRing.style.top = `${y}px`;
    el.dragKnob.style.transform = 'translate(-50%, -50%)';
    el.dragRing.classList.add('is-visible');
  }
  function moveDragRing(dx, dy) {
    el.dragKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
  }
  function hideDragRing() {
    el.dragRing.classList.remove('is-visible');
  }

  function setMuted(muted) {
    el.btnMute.classList.toggle('is-muted', muted);
    el.btnMute.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  function setBest(best, isNew = false) {
    el.menuBest.textContent = best > 0 ? String(best).padStart(6, '0') : 'NO RECORD';
    el.pauseBest.textContent = best > 0 ? String(best).padStart(6, '0') : '—';
    el.menuBest.classList.toggle('is-new', isNew);
  }

  function fmtTime(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    return `${m}:${r.toFixed(1).padStart(4, '0')}`;
  }

  function showResult(d) {
    el.resultCard.classList.toggle('win', !!d.win);
    el.resultCard.classList.toggle('lose', !d.win);
    el.resultCard.classList.toggle('is-best', !!d.isBest);
    el.resultKicker.textContent = d.win ? 'PRISM SPIRE // REACHED' : 'PLATFORM LOST // SIGNAL ENDED';
    el.resultTitle.textContent = d.win ? 'HORIZON REACHED' : 'LOST BALANCE';
    el.resultSub.textContent = d.subtitle;
    el.statDist.textContent = `${Math.floor(d.distance)} m${d.win ? '' : ` / ${FINISH_DIST} m`}`;
    el.statShards.textContent = `${d.shards} / ${SHARDS.length}${d.gold ? ` · ${d.gold} gold` : ''}`;
    el.statChain.textContent = `×${Math.max(1, d.bestChain)}`;
    el.statPoise.textContent = `+${Math.floor(d.poisePts)}`;
    el.statTime.textContent = fmtTime(d.time);
    el.resultBest.textContent = d.isBest ? 'NEW BEST!' : `BEST ${String(d.best).padStart(6, '0')}`;
    el.resultBreakdown.textContent = `DIST ${Math.floor(d.distance)} · SHARDS ${Math.floor(d.shardPts)} · POISE ${Math.floor(d.poisePts)}${d.finishBonus ? ` · SPIRE +${d.finishBonus}` : ''}`;
    // Score count-up.
    const target = Math.floor(d.score);
    const t0 = performance.now();
    const dur = 850;
    if (el._scoreRaf) cancelAnimationFrame(el._scoreRaf);
    const tick = (now) => {
      const k = clamp((now - t0) / dur, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      el.resultScore.textContent = String(Math.round(target * e)).padStart(6, '0');
      if (k < 1) el._scoreRaf = requestAnimationFrame(tick);
    };
    el._scoreRaf = requestAnimationFrame(tick);
  }

  function bind(id, fn, evt = 'click') {
    const node = typeof id === 'string' ? $(id) : id;
    if (!node) return;
    node.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn(e);
    });
  }

  bind(el.startBtn, () => handlers.onStart());
  bind(el.btnPause, () => handlers.onPause());
  bind(el.btnMute, () => handlers.onMute());
  bind(el.resumeBtn, () => handlers.onResume());
  bind(el.pauseRestart, () => handlers.onRestart());
  bind(el.pauseMenu, () => handlers.onMenu());
  bind(el.resultAgain, () => handlers.onRestart());
  bind(el.resultMenu, () => handlers.onMenu());
  bind(el.btnGyro, () => handlers.onGyro(), 'pointerdown');

  // Keyboard hint lines inside the menu are static; mobile shows touch wording via CSS.

  return {
    el,
    setMode,
    showGo,
    hideCountdown,
    hideHint,
    gyroReadyFlash,
    hideLoading,
    update,
    pickup,
    toast,
    sectorFlash,
    countdown,
    showDragRing,
    moveDragRing,
    hideDragRing,
    setMuted,
    setBest,
    showResult,
    getMode: () => mode,
    hideBanner: () => el.windBanner.classList.remove('is-on', 'is-warn', 'is-active'),
  };
}
