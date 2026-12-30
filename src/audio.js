// All sound is synthesised with WebAudio — no external assets.
// Tuned for the sky-balance game: a soft levitation hum, rushing wind that
// rises with gusts, and glassy chimes for shards, gyro lock and the Spire.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engine = null;
    this.muted = false;
    this.ready = false;
  }

  init() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      master.connect(comp).connect(ctx.destination);
      this.master = master;

      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;

      this._buildAmbience();
      this.ready = true;
    } catch (err) {
      console.warn('Audio unavailable', err);
    }
  }

  _buildAmbience() {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.0;
    out.connect(this.master);

    // Levitation hum: warm triangle + sine sub.
    const hum = ctx.createOscillator();
    hum.type = 'triangle';
    hum.frequency.value = 58;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.16;
    const humLp = ctx.createBiquadFilter();
    humLp.type = 'lowpass';
    humLp.frequency.value = 220;
    hum.connect(humLp).connect(humGain).connect(out);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 41;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.24;
    sub.connect(subGain).connect(out);

    // Crystalline shimmer (very quiet high partial).
    const shine = ctx.createOscillator();
    shine.type = 'sine';
    shine.frequency.value = 880;
    const shineGain = ctx.createGain();
    shineGain.gain.value = 0.008;
    shine.connect(shineGain).connect(out);

    // Wind rush.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 0.55;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    wind.connect(windFilter).connect(windGain).connect(out);

    // Gust howl (narrow, rises only during gusts).
    const howl = ctx.createBufferSource();
    howl.buffer = this.noise;
    howl.loop = true;
    const howlFilter = ctx.createBiquadFilter();
    howlFilter.type = 'bandpass';
    howlFilter.frequency.value = 1100;
    howlFilter.Q.value = 2.4;
    const howlGain = ctx.createGain();
    howlGain.gain.value = 0.0;
    howl.connect(howlFilter).connect(howlGain).connect(out);

    hum.start();
    sub.start();
    shine.start();
    wind.start();
    howl.start();

    this.engine = { out, hum, humLp, humGain, sub, subGain, shine, shineGain, wind, windFilter, windGain, howlFilter, howlGain };
  }

  // speed 0..40, wind 0..1 (gust intensity), tilt 0..1 (tilt / fall limit), active bool
  update({ speed = 0, wind = 0, tilt = 0, active = false, time = 0 }) {
    if (!this.ready || !this.engine) return;
    const e = this.engine;
    const t = this.ctx.currentTime;
    const target = active ? 0.42 : 0.0;
    e.out.gain.setTargetAtTime(target, t, 0.16);
    const wobble = Math.sin(time * 2.3) * 1.4;
    e.hum.frequency.setTargetAtTime(54 + speed * 0.42 + wind * 14 + wobble, t, 0.09);
    e.sub.frequency.setTargetAtTime(39 + speed * 0.12, t, 0.12);
    e.humLp.frequency.setTargetAtTime(200 + speed * 4 + wind * 260, t, 0.1);
    e.humGain.gain.setTargetAtTime(0.13 + tilt * 0.05, t, 0.12);
    e.shine.frequency.setTargetAtTime(780 + speed * 5.5 + tilt * 120 + Math.sin(time * 1.7) * 12, t, 0.1);
    e.shineGain.gain.setTargetAtTime(active ? 0.006 + wind * 0.01 : 0.0, t, 0.15);
    e.windGain.gain.setTargetAtTime(active ? 0.02 + (speed / 34) * 0.075 + wind * 0.11 : 0.0, t, 0.12);
    e.windFilter.frequency.setTargetAtTime(430 + speed * 8 + wind * 500, t, 0.12);
    e.howlGain.gain.setTargetAtTime(active ? wind * 0.16 : 0.0, t, 0.16);
    e.howlFilter.frequency.setTargetAtTime(820 + wind * 900 + Math.sin(time * 5.1) * 90, t, 0.1);
  }

  _tone({ freq = 440, freqEnd = null, dur = 0.25, type = 'sine', vol = 0.12, delay = 0, curve = 'exp', attack = 0.012 }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) {
      if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      else osc.frequency.linearRampToValueAtTime(freqEnd, t0 + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  _noise({ dur = 0.3, vol = 0.12, freq = 800, freqEnd = null, q = 0.8, delay = 0, type = 'bandpass' }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  click() {
    this._tone({ freq: 720, freqEnd: 1080, dur: 0.09, type: 'triangle', vol: 0.08 });
  }

  gimbalTick() {
    this._tone({ freq: 1450, dur: 0.035, type: 'triangle', vol: 0.02 });
  }

  countdownTick(final = false) {
    if (final) {
      this._tone({ freq: 880, dur: 0.42, type: 'triangle', vol: 0.12 });
      this._tone({ freq: 1318.5, dur: 0.5, type: 'sine', vol: 0.07, delay: 0.04 });
    } else {
      this._tone({ freq: 440, dur: 0.15, type: 'triangle', vol: 0.11 });
      this._tone({ freq: 660, dur: 0.1, type: 'sine', vol: 0.04, delay: 0.02 });
    }
  }

  // Glassy pickup chime; chain 1..5 raises the pitch.
  shard(chain = 1) {
    const step = Math.max(0, Math.min(4, chain - 1));
    const base = 740 * Math.pow(2, step * 2 / 12);
    this._tone({ freq: base, dur: 0.18, type: 'sine', vol: 0.11 });
    this._tone({ freq: base * 1.5, dur: 0.26, type: 'sine', vol: 0.08, delay: 0.055 });
    this._tone({ freq: base * 2.02, dur: 0.2, type: 'triangle', vol: 0.032, delay: 0.055 });
  }

  goldShard(chain = 1) {
    const step = Math.max(0, Math.min(4, chain - 1));
    const base = 880 * Math.pow(2, step * 2 / 12);
    [1, 1.25, 1.5, 2].forEach((m, i) => {
      this._tone({ freq: base * m, dur: 0.32, type: 'triangle', vol: 0.1, delay: i * 0.05 });
      this._tone({ freq: base * m * 2, dur: 0.22, type: 'sine', vol: 0.035, delay: i * 0.05 });
    });
  }

  gustWarn() {
    this._noise({ dur: 0.65, vol: 0.11, freq: 300, freqEnd: 1500, q: 1.6 });
    this._tone({ freq: 392, freqEnd: 523.25, dur: 0.32, type: 'triangle', vol: 0.06 });
    this._tone({ freq: 392, freqEnd: 523.25, dur: 0.32, type: 'triangle', vol: 0.05, delay: 0.2 });
  }

  gustHit() {
    this._noise({ dur: 0.85, vol: 0.2, freq: 1700, freqEnd: 260, q: 0.9 });
    this._tone({ freq: 110, freqEnd: 64, dur: 0.6, type: 'sawtooth', vol: 0.07 });
  }

  gyroReady() {
    this._tone({ freq: 987.8, dur: 0.16, type: 'sine', vol: 0.055 });
    this._tone({ freq: 1318.5, dur: 0.28, type: 'sine', vol: 0.06, delay: 0.07 });
  }

  gyro() {
    this._noise({ dur: 0.55, vol: 0.14, freq: 2400, freqEnd: 420, q: 1.6 });
    [523.25, 783.99, 1046.5, 1568].forEach((f, i) => {
      this._tone({ freq: f, dur: 0.36, type: 'triangle', vol: 0.09, delay: i * 0.038 });
    });
    this._tone({ freq: 65.4, freqEnd: 98, dur: 0.5, type: 'sine', vol: 0.2 });
  }

  mine() {
    this._noise({ dur: 0.45, vol: 0.32, freq: 1900, freqEnd: 110, q: 0.5, type: 'lowpass' });
    this._tone({ freq: 190, freqEnd: 48, dur: 0.48, type: 'sawtooth', vol: 0.18 });
    this._tone({ freq: 96, freqEnd: 32, dur: 0.55, type: 'sine', vol: 0.28 });
  }

  chainLost() {
    this._tone({ freq: 330, freqEnd: 220, dur: 0.22, type: 'triangle', vol: 0.05 });
  }

  sector() {
    [392, 523.25, 659.25].forEach((f, i) => {
      this._tone({ freq: f, dur: 0.5, type: 'triangle', vol: 0.08, delay: i * 0.09 });
    });
    this._noise({ dur: 0.8, vol: 0.07, freq: 500, freqEnd: 2400, q: 1.0 });
  }

  fall() {
    this._noise({ dur: 1.1, vol: 0.26, freq: 1200, freqEnd: 80, q: 0.5, type: 'lowpass' });
    this._tone({ freq: 420, freqEnd: 90, dur: 1.0, type: 'sawtooth', vol: 0.1 });
    this._tone({ freq: 220, freqEnd: 55, dur: 1.1, type: 'sine', vol: 0.16, delay: 0.05 });
  }

  win() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    seq.forEach((f, i) => {
      this._tone({ freq: f, dur: 0.72, type: 'triangle', vol: 0.12, delay: i * 0.1 });
      this._tone({ freq: f / 2, dur: 0.8, type: 'sine', vol: 0.08, delay: i * 0.1 });
    });
    this._noise({ dur: 1.5, vol: 0.12, freq: 400, freqEnd: 5200, q: 0.9 });
  }

  lose() {
    const seq = [392, 311.1, 246.9, 164.8];
    seq.forEach((f, i) => {
      this._tone({ freq: f, freqEnd: f * 0.86, dur: 0.55, type: 'sawtooth', vol: 0.07, delay: i * 0.14 });
    });
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }
}
