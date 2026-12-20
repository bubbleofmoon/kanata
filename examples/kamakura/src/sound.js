import { Ambience } from '../../sakura/src/sound.js';
import { frame, duration } from './tour.js';
import { route } from './geo.js';
import { service } from './motion.js';

export class Seaside extends Ambience {
  create(context = new AudioContext()) {
    super.create(context);
    const c = this.ctx,
      buffer = c.createBuffer(1, c.sampleRate * 7, c.sampleRate);
    const wave = buffer.getChannelData(0);
    let seed = 71933;
    for (let i = 0; i < wave.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      wave[i] = seed / 2147483648 - 1;
    }
    const source = c.createBufferSource(),
      lo = c.createBiquadFilter();
    source.buffer = buffer;
    source.loop = true;
    lo.type = 'lowpass';
    lo.frequency.value = 1100;
    this.surf = c.createGain();
    this.surf.gain.value = 0;
    source.connect(lo);
    lo.connect(this.surf);
    this.surf.connect(this.out);
    source.start();
  }
  update(t, p, paused, offset) {
    if (!this.enabled) return;
    const state = service(t);
    const near = Math.max(0.05, 1 - Math.abs(p.z) / 92);
    this.surf.gain.setTargetAtTime(
      near * (0.056 + 0.042 * Math.sin(t * 0.96)),
      offset ?? this.ctx.currentTime,
      0.16
    );
    this.tick(
      t,
      { ...state, a: state.phase, x: state.x - 14.7, speed: 8, bell: state.bell },
      p,
      paused,
      offset
    );
  }
}
export async function soundtrack() {
  const rate = 44100,
    ctx = new OfflineAudioContext(1, Math.ceil(rate * duration), rate);
  const sound = new Seaside();
  sound.create(ctx);
  sound.enabled = true;
  sound.master.gain.setValueAtTime(0, 0);
  sound.master.gain.linearRampToValueAtTime(1.69, 0.59);
  sound.master.gain.setValueAtTime(1.69, duration - 1.3);
  sound.master.gain.linearRampToValueAtTime(0, duration - 0.056);
  for (let i = 0; i < duration * 30; i++) {
    const f = frame(i / 30);
    sound.update(f.time, route(f.m), false, i / 30);
  }
  const audio = await ctx.startRendering();
  const bytes = new Uint8Array(audio.getChannelData(0).buffer);
  let raw = '';
  for (let j = 0; j < bytes.length; j += 24576)
    raw += btoa(String.fromCharCode(...bytes.subarray(j, j + 24576)));
  return raw;
}
