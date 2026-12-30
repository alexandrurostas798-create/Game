// All sound is synthesised with WebAudio — no external assets.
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

      // Noise buffer used for wind, impacts and whooshes.
      const len = ctx.sampleRate * 1.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;

      this._buildEngine();
      this.ready = true;
    } catch (err) {
      console.warn('Audio unavailable', err);
    }
  }

  _buildEngine() {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.0;
    out.connect(this.master);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    filter.Q.value = 2.2;
    filter.connect(out);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 52;
    const g1 = ctx.createGain();
    g1.gain.value = 0.09;
    osc1.connect(g1).connect(filter);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 78;
    const g2 = ctx.createGain();
    g2.gain.value = 0.12;
    osc2.connect(g2).connect(filter);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 36;
    const g3 = ctx.createGain();
    g3.gain.value = 0.32;
    sub.connect(g3).connect(out);

    // Wind / thrust hiss.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 620;
    windFilter.Q.value = 0.65;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    wind.connect(windFilter).connect(windGain).connect(out);

    const whine = ctx.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = 300;
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0.0;
    whine.connect(whineGain).connect(out);

    osc1.start();
    osc2.start();
    sub.start();
    wind.start();
    whine.start();

    this.engine = { out, filter, osc1, osc2, sub, windFilter, windGain, whine, whineGain };
  }

  update({ speed = 0, boost = 0, active = false, joyX = 0, time = 0 }) {
    if (!this.ready || !this.engine) return;
    const e = this.engine;
    const t = this.ctx.currentTime;
    const targetGain = active ? 0.5 : 0.0;
    e.out.gain.setTargetAtTime(targetGain, t, 0.12);
    const s = speed;
    const wobble = Math.sin(time * 7.3) * 1.2 + joyX * 6;
    e.osc1.frequency.setTargetAtTime(46 + s * 0.32 + boost * 26 + wobble, t, 0.06);
    e.osc2.frequency.setTargetAtTime(72 + s * 0.44 + boost * 34 - wobble, t, 0.06);
    e.sub.frequency.setTargetAtTime(33 + s * 0.08 + boost * 10, t, 0.08);
    e.filter.frequency.setTargetAtTime(230 + s * 6.5 + boost * 1050, t, 0.08);
    e.windGain.gain.setTargetAtTime(active ? 0.02 + s * 0.00075 + boost * 0.15 : 0.0, t, 0.1);
    e.windFilter.frequency.setTargetAtTime(620 + s * 4 + boost * 1400, t, 0.1);
    e.whine.frequency.setTargetAtTime(240 + s * 4.2 + boost * 500, t, 0.05);
    e.whineGain.gain.setTargetAtTime(active ? 0.012 + boost * 0.05 : 0.0, t, 0.1);
  }

  _tone({ freq = 440, freqEnd = null, dur = 0.25, type = 'sine', vol = 0.12, delay = 0, curve = 'exp' }) {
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
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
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

  countdownTick(final = false) {
    this._tone({ freq: final ? 880 : 440, dur: final ? 0.4 : 0.14, type: 'triangle', vol: 0.11 });
    if (final) this._tone({ freq: 1320, dur: 0.45, type: 'sine', vol: 0.06, delay: 0.03 });
  }

  gate(perfect = false) {
    const notes = perfect ? [659.25, 880, 1318.5, 1568] : [523.25, 784, 1046.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, dur: 0.34, type: 'triangle', vol: 0.11, delay: i * 0.055 });
      this._tone({ freq: f * 2, dur: 0.22, type: 'sine', vol: 0.035, delay: i * 0.055 });
    });
    this._noise({ dur: 0.5, vol: 0.1, freq: 320, freqEnd: 3200, q: 1.2 });
  }

  orb() {
    this._tone({ freq: 987.8, dur: 0.16, type: 'sine', vol: 0.11 });
    this._tone({ freq: 1318.5, dur: 0.24, type: 'sine', vol: 0.09, delay: 0.06 });
    this._tone({ freq: 1975.5, dur: 0.2, type: 'triangle', vol: 0.035, delay: 0.06 });
  }

  miss() {
    this._tone({ freq: 240, freqEnd: 130, dur: 0.3, type: 'sawtooth', vol: 0.07 });
    this._tone({ freq: 120, freqEnd: 70, dur: 0.34, type: 'triangle', vol: 0.08, delay: 0.03 });
  }

  hit() {
    this._noise({ dur: 0.42, vol: 0.34, freq: 1900, freqEnd: 120, q: 0.5, type: 'lowpass' });
    this._tone({ freq: 180, freqEnd: 42, dur: 0.45, type: 'sawtooth', vol: 0.2 });
    this._tone({ freq: 92, freqEnd: 30, dur: 0.55, type: 'sine', vol: 0.3 });
  }

  boostWhoosh() {
    this._noise({ dur: 0.4, vol: 0.16, freq: 260, freqEnd: 2600, q: 1.4 });
  }

  win() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    seq.forEach((f, i) => {
      this._tone({ freq: f, dur: 0.65, type: 'triangle', vol: 0.12, delay: i * 0.095 });
      this._tone({ freq: f / 2, dur: 0.7, type: 'sine', vol: 0.08, delay: i * 0.095 });
    });
    this._noise({ dur: 1.4, vol: 0.12, freq: 400, freqEnd: 5200, q: 0.9 });
  }

  lose() {
    const seq = [392, 311.1, 246.9, 164.8];
    seq.forEach((f, i) => {
      this._tone({ freq: f, freqEnd: f * 0.86, dur: 0.55, type: 'sawtooth', vol: 0.09, delay: i * 0.14 });
    });
    this._noise({ dur: 0.7, vol: 0.24, freq: 900, freqEnd: 70, q: 0.5, type: 'lowpass' });
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }
}
