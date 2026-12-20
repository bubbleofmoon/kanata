import { railZ, smooth } from './geo.js';
export const span = 30;
export function service(t) {
  const lap = Math.floor(t / span),
    phase = t - lap * span;
  const direction = lap % 2 === 0 ? 1 : -1;
  const x = direction * (phase - 13.4) * 9.6;
  const gate = smooth(phase, 5.17, 8.91) - smooth(phase, 16.34, 19.92);
  return {
    phase,
    x,
    direction,
    gate,
    bell: phase > 3.84 && phase < 16.6,
    flash: phase > 3.84 && phase < 19.93,
  };
}
export function carriagePose(x) {
  // Place a rigid carriage on the chord through its two bogies, not on a
  // single fixed tangent for the entire train.
  const half = 4.461;
  let dx = half;
  for (let i = 0; i < 3; i++) dx = Math.sqrt(half * half - ((railZ(x + dx) - railZ(x - dx)) * 0.5) ** 2);
  const lo = railZ(x - dx),
    hi = railZ(x + dx);
  return { x, z: (lo + hi) * 0.5, yaw: -Math.atan2(hi - lo, 2 * dx) };
}
