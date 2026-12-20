import { length, clamp, mix } from './geo.js';

// [start, simulation time at cut, season, [metres, bearing, pitch, zoom, flight], end].
// The same chainage sampler is used in cinematic playback and keyboard mode.
export const shots = [
  [0, 10.75, 0, [55.7, 175, -0.081, 1, 0], [68.3, 178, -0.063, 1.18, 0]],
  [5.6, 17, 1, [0, 175, -0.09, 1, 1], [0, 175, -0.09, 1, 0]],
  [10.6, 22, 1, [0, 175, -0.073, 1, 0], [32, 173, -0.101, 1.14, 0]],
  [20.2, 31.6, 0, [32, 195, -0.102, 1, 0], [43.5, 263, -0.19, 1.15, 0]],
  [24, 35.4, 0, [44.6, 333, 0.038, 1, 0], [55.4, 357, 0.084, 1.05, 0]],
  [29, 40.4, 1, [55.4, 173, -0.09, 1, 0], [76.6, 181, -0.066, 1.31, 0]],
  [36.8, 48.2, 0, [76.6, 143, -0.062, 1, 0], [86, 182, -0.046, 1.06, 0]],
  [42.4, 53.8, 0, [86, 182, -0.046, 1.06, 0], [length, 231, -0.033, 1.02, 0]],
  [47.4, 69, 0, [length, 228, -0.031, 1, 0], [length, 142, -0.047, 1.012, 0]],
  [55.6, 78.5, 0, [86.7, 178, -0.044, 1.175, 0], [80, 178, -0.049, 1, 0]],
];
export const duration = 60;
export function frame(seconds) {
  const i = Math.max(
    0,
    shots.findLastIndex(([t]) => t <= seconds)
  );
  const [start, clock, spring, from, to] = shots[i],
    end = shots[i + 1]?.[0] ?? duration;
  const u = clamp((seconds - start) / (end - start)),
    ease = u * u * (3 - 2 * u);
  const [m, bearing, pitch, zoom, flight] = from.map((x, k) =>
    mix(x, to[k], k === 0 ? 0.68 * u + 0.32 * ease : ease)
  );
  return { m, bearing, pitch, zoom, flight, spring, time: clock + seconds - start };
}
