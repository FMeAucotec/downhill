export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;
    this.noiseBuffer = null;

    this.windGain = null;
    this.windFilter = null;
    this.tireGain = null;
    this.tireFilter = null;
    this.driftGain = null;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.initialized = true;

      // Create reusable 2-second white/pink noise buffer
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
      }

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.65;
      this.master.connect(this.ctx.destination);

      // Continuous wind rush loop
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 0.7;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      windSrc.start();

      // Continuous snow/gravel tire rumble loop
      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = this.noiseBuffer;
      tireSrc.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'lowpass';
      this.tireFilter.frequency.value = 450;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0.0;
      tireSrc.connect(this.tireFilter);
      this.tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.master);
      tireSrc.start();

      // Drift / brake friction hiss loop
      const driftSrc = this.ctx.createBufferSource();
      driftSrc.buffer = this.noiseBuffer;
      driftSrc.loop = true;
      const driftFilter = this.ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1450;
      driftFilter.Q.value = 1.4;
      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0.0;
      driftSrc.connect(driftFilter);
      driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.master);
      driftSrc.start();
    } catch {
      this.initialized = false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.65, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  updateContinuous({ speedKmh, grounded, surface, drifting, braking, boosting }) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const normSpeed = Math.min(1.4, Math.max(0, speedKmh / 115));

    const windVol = Math.min(0.42, normSpeed * normSpeed * 0.28 + (boosting ? 0.12 : 0));
    this.windGain.gain.setTargetAtTime(windVol, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(240 + normSpeed * 780 + (boosting ? 260 : 0), now, 0.08);

    const tireVol = grounded ? Math.min(0.32, normSpeed * 0.24) : 0;
    const surfFreq = surface === 'rock' ? 920 : surface === 'dirt' ? 680 : surface === 'ice' ? 1200 : 420;
    this.tireGain.gain.setTargetAtTime(tireVol, now, 0.05);
    this.tireFilter.frequency.setTargetAtTime(surfFreq + normSpeed * 320, now, 0.06);

    const skid = grounded && (drifting || braking) ? Math.min(0.28, normSpeed * 0.25) : 0;
    this.driftGain.gain.setTargetAtTime(skid, now, 0.04);
  }

  _noiseBurst(duration, freq, q, vol, type = 'bandpass') {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.85 + Math.random() * 0.4;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now, Math.random() * 0.8, duration);
  }

  _tone(startFreq, endFreq, duration, vol, type = 'triangle') {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration);
  }

  playWoodSmash(intensity = 1) {
    const v = Math.min(1.2, intensity);
    this._tone(165, 42, 0.19, 0.42 * v, 'sawtooth');
    this._noiseBurst(0.24, 1150, 0.9, 0.45 * v, 'bandpass');
    setTimeout(() => this._noiseBurst(0.16, 2300, 1.4, 0.25 * v, 'highpass'), 35);
  }

  playIceShatter() {
    this._noiseBurst(0.32, 3600, 1.2, 0.42, 'highpass');
    this._tone(1950, 880, 0.18, 0.18, 'sine');
    setTimeout(() => this._tone(2650, 1320, 0.15, 0.14, 'sine'), 40);
  }

  playBloodHit(heavy = false) {
    const v = heavy ? 1.0 : 0.65;
    this._tone(130, 34, 0.25, 0.48 * v, 'sawtooth');
    this._noiseBurst(0.22, 720, 1.1, 0.44 * v, 'lowpass');
    this._noiseBurst(0.14, 2400, 1.8, 0.22 * v, 'bandpass');
  }

  playExplosion() {
    this._tone(95, 24, 0.55, 0.65, 'sawtooth');
    this._noiseBurst(0.65, 340, 0.6, 0.6, 'lowpass');
    this._noiseBurst(0.38, 1650, 1.0, 0.3, 'bandpass');
  }

  playJump() {
    this._tone(140, 290, 0.14, 0.18, 'sine');
  }

  playLand(force = 1) {
    const v = Math.min(1.0, 0.3 + force * 0.7);
    this._tone(110, 36, 0.18, 0.36 * v, 'triangle');
    this._noiseBurst(0.16, 380, 0.8, 0.28 * v, 'lowpass');
  }

  playCheckpoint() {
    this._tone(523.25, 659.25, 0.14, 0.18, 'triangle');
    setTimeout(() => this._tone(659.25, 1046.5, 0.22, 0.2, 'triangle'), 95);
  }
}
