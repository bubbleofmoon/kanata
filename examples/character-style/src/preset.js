import daylight from '../presets/daylight.json' with { type: 'json' };
import sunset from '../presets/sunset.json' with { type: 'json' };
import moon from '../presets/moon.json' with { type: 'json' };

export const presets = Object.freeze({
  daylight: Object.freeze(daylight),
  sunset: Object.freeze(sunset),
  moon: Object.freeze(moon)
});

const colors = ['shadow', 'sun', 'edge', 'ink', 'skinShade', 'hairShine'];
const limits = {
  threshold: [-0.65, 0.8], softness: [0.004, 0.5], depth: [0, 1], saturation: [0, 2],
  highlight: [0, 2], outline: [0, 4], rim: [0, 2], exposure: [0.1, 2]
};

// Only accept data fields. A template cannot supply shader code, URLs or file paths.
export function readPreset(input) {
  if (typeof input === 'string' && Object.hasOwn(presets, input)) input = presets[input];
  if (!input || input.version !== 1) throw new Error('需要版本 1 的人物风格模板。');
  const result = { version: 1 };
  for (const key of ['id', 'name']) {
    if (typeof input[key] !== 'string' || !input[key].trim() || input[key].length > 60)
      throw new Error('模板缺少有效的 ' + key);
    result[key] = input[key].trim();
  }
  for (const key of colors) {
    if (typeof input[key] !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(input[key]))
      throw new Error('无效的模板颜色 ' + key);
    result[key] = input[key];
  }
  for (const [key, [lo, hi]] of Object.entries(limits)) {
    const n = input[key];
    if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(key + ' 应在 ' + lo + ' 到 ' + hi + ' 之间');
    result[key] = n;
  }
  return Object.freeze(result);
}
