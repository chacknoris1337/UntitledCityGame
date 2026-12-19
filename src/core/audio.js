import { clamp, rand } from './utils.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.birdTimer = 6;
    this.engineNodes = null;
    this.ready = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.startAmbient();
    this.buildEngine();
    this.ready = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  noise(dur, opts = {}) {
    if (!this.ctx) return;
    const { type = 'lowpass', freq = 1200, q = 0.8, gain = 0.4, attack = 0.003, delay = 0, sweep = 0 } = opts;
    const now = this.now + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = rand(0.85, 1.15);
    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(freq, now);
    if (sweep) filt.frequency.exponentialRampToValueAtTime(Math.max(60, freq * sweep), now + dur);
    filt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  tone(freq, dur, type = 'sine', gain = 0.3, slide = null, delay = 0) {
    if (!this.ctx) return;
    const now = this.now + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  startAmbient() {
    // wind bed
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 420;
    filt.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.value = 0.05;
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start();

    // slow gust modulation
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filt.frequency);
    lfo.start();

    const lfo2 = this.ctx.createOscillator();
    lfo2.frequency.value = 0.11;
    const lfo2Gain = this.ctx.createGain();
    lfo2Gain.gain.value = 0.018;
    lfo2.connect(lfo2Gain);
    lfo2Gain.connect(g.gain);
    lfo2.start();
  }

  buildEngine() {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 42;
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 21;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 320;
    filt.Q.value = 4;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    osc.connect(filt);
    osc2.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    osc.start();
    osc2.start();
    this.engineNodes = { osc, osc2, filt, g };
  }

  update(dt, state = {}) {
    if (!this.ready) return;
    const { driving = false, rpm = 0, throttle = 0 } = state;
    if (this.engineNodes) {
      const { osc, osc2, filt, g } = this.engineNodes;
      const targetGain = driving ? 0.05 + throttle * 0.055 : 0;
      g.gain.setTargetAtTime(targetGain, this.now, 0.12);
      const f = 38 + rpm * 95;
      osc.frequency.setTargetAtTime(f, this.now, 0.08);
      osc2.frequency.setTargetAtTime(f * 0.5, this.now, 0.08);
      filt.frequency.setTargetAtTime(260 + rpm * 900, this.now, 0.1);
    }
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = rand(5, 16);
      if (!driving && this.ctx && !this.muted) {
        const base = rand(2200, 3600);
        for (let i = 0; i < 2 + Math.floor(rand(0, 2)); i++) {
          this.tone(base + rand(-300, 300), 0.09, 'sine', 0.035, base * rand(0.8, 1.3), i * 0.11 + rand(0, 0.05));
        }
      }
    }
  }

  /* --------------------------------------------------------------- actions */

  gunshot(kind = 'revolver') {
    if (!this.ctx) return;
    if (kind === 'shotgun') {
      this.noise(0.3, { type: 'lowpass', freq: 2200, gain: 0.85, sweep: 0.25 });
      this.tone(70, 0.32, 'sine', 0.8, 32);
      this.noise(0.9, { type: 'lowpass', freq: 500, gain: 0.22, attack: 0.02 });
      this.tone(150, 0.12, 'triangle', 0.22, 60, 0.02);
    } else {
      this.noise(0.22, { type: 'bandpass', freq: 1400, q: 0.7, gain: 0.7, sweep: 0.4 });
      this.tone(95, 0.24, 'sine', 0.6, 40);
      this.noise(0.55, { type: 'lowpass', freq: 700, gain: 0.16, attack: 0.01 });
    }
  }

  dryFire() {
    this.tone(1900, 0.03, 'square', 0.09, 900);
    this.noise(0.04, { type: 'highpass', freq: 2500, gain: 0.1 });
  }

  reload() {
    this.noise(0.05, { type: 'bandpass', freq: 1800, gain: 0.14 });
    if (this.ctx) {
      this.noise(0.04, { type: 'bandpass', freq: 2600, gain: 0.12, delay: 0.35 });
      this.tone(680, 0.04, 'square', 0.05, 400, 0.72);
      this.noise(0.05, { type: 'bandpass', freq: 1400, gain: 0.12, delay: 1.2 });
    }
  }

  swing() {
    this.noise(0.26, { type: 'bandpass', freq: 500, q: 1.3, gain: 0.22, sweep: 3.2, attack: 0.04 });
  }

  meleeHit() {
    this.tone(110, 0.16, 'sine', 0.5, 55);
    this.noise(0.12, { type: 'lowpass', freq: 900, gain: 0.35 });
  }

  fleshHit() {
    this.noise(0.12, { type: 'lowpass', freq: 500, gain: 0.3 });
    this.tone(150, 0.1, 'sine', 0.3, 70);
  }

  impact() {
    this.noise(0.06, { type: 'highpass', freq: 1200, gain: 0.16 });
  }

  footstep(heavy = false) {
    this.noise(0.08, { type: 'lowpass', freq: heavy ? 450 : 340, gain: heavy ? 0.16 : 0.1, attack: 0.005 });
    this.tone(heavy ? 90 : 120, 0.06, 'sine', heavy ? 0.16 : 0.08, 60);
  }

  hurt() {
    this.tone(120, 0.22, 'sawtooth', 0.18, 60);
    this.noise(0.2, { type: 'lowpass', freq: 600, gain: 0.25 });
  }

  pickup() {
    this.tone(760, 0.1, 'sine', 0.14);
    this.tone(1140, 0.16, 'sine', 0.12, 1140, 0.09);
  }

  cashPickup() {
    this.tone(980, 0.07, 'triangle', 0.1);
    this.tone(1320, 0.09, 'triangle', 0.1, 1320, 0.06);
    this.tone(1760, 0.16, 'triangle', 0.08, 1760, 0.12);
  }

  crash() {
    this.noise(0.4, { type: 'lowpass', freq: 1600, gain: 0.55, sweep: 0.2 });
    this.tone(60, 0.35, 'sine', 0.5, 30);
    this.noise(0.25, { type: 'bandpass', freq: 2400, gain: 0.2, delay: 0.03 });
  }

  doorOpen() {
    this.noise(0.18, { type: 'bandpass', freq: 900, gain: 0.16, sweep: 0.6 });
    this.tone(180, 0.1, 'square', 0.06, 120);
  }

  click() {
    this.tone(1200, 0.03, 'square', 0.05, 800);
  }

  deny() {
    this.tone(200, 0.12, 'square', 0.09, 140);
  }

  objective() {
    this.tone(523, 0.12, 'triangle', 0.11);
    this.tone(659, 0.12, 'triangle', 0.11, 659, 0.1);
    this.tone(784, 0.26, 'triangle', 0.1, 784, 0.2);
  }
}
