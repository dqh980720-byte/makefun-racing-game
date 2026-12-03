// Synthesised sound: no audio files, everything is built with the Web Audio
// API — an engine hum that follows speed, tyre squeal in a drift, a chime
// for a lap, a fanfare for the finish, and beeps for the start lights.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.muted = false;
    this.started = false;
  }

  /** Create the context on the first user gesture; browsers demand that. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineOsc.connect(filter);
      this.engineOsc2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
      this.engineOsc2.start();

      // Tyre squeal: looped noise through a band-pass filter.
      const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1100;
      band.Q.value = 2.5;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(this.master);
      noise.start();
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }

  /** Call every frame: engine pitch follows speed, squeal follows drifting. */
  update(speed, topSpeed, throttle, drifting, racing) {
    if (!this.ctx || !this.started) return;
    const t = this.ctx.currentTime;
    const ratio = Math.max(0, Math.min(1, speed / topSpeed));
    const rpm = 55 + ratio * 165 + (throttle > 0 ? 12 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.494, t, 0.06);
    const target = racing ? 0.05 + ratio * 0.075 + (throttle > 0 ? 0.02 : 0) : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.09 : 0, t, 0.05);
  }

  beep(freq, when, duration, volume) {
    if (!this.ctx || !this.started) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  countdownBeep(final) {
    this.beep(final ? 880 : 440, 0, final ? 0.5 : 0.18, 0.25);
  }

  lapChime() {
    this.beep(660, 0, 0.16, 0.22);
    this.beep(880, 0.12, 0.22, 0.22);
  }

  boostWhoosh() {
    if (!this.ctx || !this.started) return;
    const t = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.5, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.4);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t);
  }

  finishFanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => this.beep(freq, i * 0.14, 0.32, 0.22));
  }
}
