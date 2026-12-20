// Time in seconds, starting view index, [x, z, yaw, pitch]. Each pair
// describes a dolly move in world space. Cuts never replace the 3D renderer.
export const shots = [
  [0, 0, [0.38, 32.08, 0.132, 0.072], [-0.28, 25.52, 0.029, 0.033]],
  [5.5, 1, [-0.48, 26.51, -1.16, 0.056], [0.55, 23.94, -1.594, 0.028]],
  [10, 1, [0.55, 23.94, -1.594, 0.028], [7.33, 23.98, -1.726, -0.168]],
  [14.6, 1, [8.82, 24.17, 1.704, -0.065], [6.91, 23.873, 1.488, -0.061]],
  [18.4, 1, [-6.397, 25.148, 0.692, -0.205], [-6.95, 25.072, 2.608, -0.525]],
  [23.7, 0, [0.369, 20.728, 3.094, 0.098], [-0.214, 26.351, 3.248, 0.062]],
  [28.3, 2, [-4.464, 18.927, 0.36, 0.153], [-7.84, 16.76, 0.153, 0.2]],
  [32.8, 2, [-11.183, 19.268, 0.587, -0.441], [-13.357, 19.279, -0.343, -0.512]],
  [36.7, 4, [-1.176, 7.786, -0.194, 0.098], [-0.221, 6.972, -0.13, 0.062]],
  [43.25, 3, [-13.2, 4.057, -1.325, 0.012], [-14.28, 3.823, -0.986, -0.072]],
  [49.6, 3, [-9.658, 3.866, -0.046, -0.084], [-7.937, 3.364, 0.108, -0.079]],
];
export const duration = 54.3;
export function frame(seconds) {
  const i = shots.findLastIndex((s) => seconds >= s[0]);
  const [start, view, from, to] = shots[Math.max(0, i)],
    end = shots[i + 1]?.[0] ?? duration;
  const t = Math.min(Math.max((seconds - start) / (end - start), 0), 1);
  const u = 0.38 * t + 0.62 * t * t * (3 - 2 * t);
  const [x, z, yaw, pitch] = from.map((x, j) => x + (to[j] - x) * u);
  return { view, x, z, yaw, pitch, time: 6.25 + seconds };
}
