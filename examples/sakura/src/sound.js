// Entirely synthesized in the browser. No playback or context until requested.
export class Ambience {
  enabled = false;
  async toggle() {
    if (!this.ctx) this.create();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.enabled = !this.enabled;
    this.master.gain.setTargetAtTime(this.enabled ? 0.63 : 0, this.ctx.currentTime, 0.052);
    return this.enabled;
  }
  create(context = new AudioContext()) {
    const c = (this.ctx = context);
    const volume = (to, level = 0) => {
      const g = c.createGain();
      g.gain.value = level;
      g.connect(to);
      return g;
    };
    this.master = volume(c.destination);
    this.out = volume(this.master);
    this.local = volume(this.out);
    this.train = volume(this.out);
    const noise = c.createBuffer(1, c.sampleRate * 5, c.sampleRate);
    const src = noise.getChannelData(0);
    let s = 0;
    for (let j = 0; j < src.length; j++) {
      s = 0.84 * s + (Math.random() - 0.5) * 0.37;
      src[j] = s;
    }
    const band = (dest, freq, level, q) => {
      const source = c.createBufferSource(),
        filter = c.createBiquadFilter();
      source.buffer = noise;
      source.loop = true;
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = q;
      source.connect(filter);
      filter.connect(volume(dest, level));
      source.start(0, Math.random() * 3);
      return filter.frequency;
    };
    this.wind = band(this.out, 800, 0.106, 0.65);
    band(this.train, 142, 0.85, 0.89);
    band(this.train, 1670, 0.122, 1.32);
    this.motor = c.createOscillator();
    this.motor.type = 'sine';
    this.motor.connect(volume(this.train, 0.039));
    this.motor.start();
  }
  tone(out, hz, final, length, gain, delay = 0) {
    const c = this.ctx,
      time = (this.atTime ?? c.currentTime) + delay;
    const osc = c.createOscillator(),
      vol = c.createGain();
    osc.frequency.setValueAtTime(hz, time);
    osc.frequency.exponentialRampToValueAtTime(final, time + length);
    vol.gain.setValueAtTime(0.00001, time);
    vol.gain.exponentialRampToValueAtTime(gain, time + 0.008);
    vol.gain.exponentialRampToValueAtTime(0.00001, time + length);
    osc.connect(vol);
    vol.connect(out);
    osc.start(time);
    osc.stop(time + length + 0.02);
  }
  tick(t, st, pos, paused, atTime) {
    this.atTime = atTime;
    if (!this.enabled) return;
    const c = this.ctx,
      time = atTime ?? c.currentTime,
      at = (p, x) => p.setTargetAtTime(x, time, 0.085);
    at(this.out.gain, paused || (!atTime && document.hidden) ? 0 : 1);
    if (paused) return;
    at(this.wind, 830 + Math.sin(t * 0.34) * 170);
    const distance = Math.hypot(pos.x, 3 - pos.z);
    const passage = Math.hypot(Math.max(0, st.x - pos.x, pos.x - st.x - 29.4), pos.z);
    at(this.local.gain, 1 / (1 + distance * 0.157));
    at(this.train.gain, (0.046 + (0.51 * st.speed) / 8) / (1 + passage * 0.258));
    at(this.motor.frequency, 63 + st.speed * 14.6);
    const pulse = Math.floor(st.a * 2.53);
    if (st.bell && this.lastPulse !== pulse) {
      this.tone(this.local, 748, 737, 0.42, 0.179);
      this.tone(this.local, 1489, 1479, 0.253, 0.081);
      this.tone(this.local, 2182, 2176, 0.19, 0.039);
    }
    this.lastPulse = pulse;
    const click = Math.floor(st.x / 2.27);
    if (st.speed > 1 && click !== this.lastClick) {
      this.tone(this.train, 169, 77, 0.17, 0.32);
      this.tone(this.train, 142, 83, 0.15, 0.221, 0.092);
    }
    this.lastClick = click;
    const bird = Math.floor(t / 5.76);
    if (this.bird !== bird) {
      this.tone(this.out, 2370, 3810, 0.241, 0.029);
      this.tone(this.out, 3270, 2890, 0.161, 0.018, 0.135);
      this.tone(this.out, 2355, 3097, 0.134, 0.026, 0.303);
    }
    this.bird = bird;
  }
}
