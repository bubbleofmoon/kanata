import { Tailor, sin, cos, PI, smooth } from './mesh.js';
import { portrait } from './portrait.js';
import { hair } from './hair.js';
import { uniform } from './uniform.js';
import { details } from './details.js';

export function shio() {
  const g = new Tailor();
  g.bone('Hips', null, 0, 94);
  g.bone('Spine', 'Hips', 0, 106);
  g.bone('Chest', 'Spine', 0, 124);
  g.bone('Neck', 'Chest', 0, 144);
  g.bone('Head', 'Neck', 0, 153);
  g.bone('Cascade', 'Head', 0, 153, -8);
  g.bone('HairMid', 'Cascade', 0, 128, -14);
  g.bone('Pendant', 'Chest', 0, 139, 10);
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'L' : 'R';
    g.bone('Eye' + side, 'Head', s * 4.05, 158.7, 8.96);
    g.bone('Lock' + side, 'Head', s * 10, 154, 4.0);
    g.bone('Hair' + side, 'Cascade', s * 9, 128, -14);
    g.bone('Charm' + side, 'Head', s * 9.7, 155.7, 2);
    g.bone('Cape' + side, 'Chest', s * 16, 140, -5);
    g.bone('Hem' + side, 'Hips', s * 12, 96, -8);
    g.bone('Ribbon' + side, 'Hips', s * 15, 108, 1);
    g.bone('UpperArm' + side, 'Chest', s * 17.4, 141.2, 0);
    g.bone('Forearm' + side, 'UpperArm' + side, s * 18.3, 111.3, 0);
    g.bone('Hand' + side, 'Forearm' + side, s * 18.3, 86.4, 0.9);
    g.bone('UpperLeg' + side, 'Hips', s * 7.65, 93.8, 0);
    g.bone('Shin' + side, 'UpperLeg' + side, s * 7.8, 54, 1.72);
    g.bone('Foot' + side, 'Shin' + side, s * 7.9, 9.5, 0.2);
  }
  const m = {
    skin: g.surface('07 Skin · warm', 'skin', { cast: false }),
    cloth: g.surface('08 Twill · midnight', 'fabric', { roughness: 0.86 }),
    trim: g.surface('09 Enamel · piping', 'fabric', { two: true, outlines: false }),
    light: g.surface('10 Silk · glacier', 'fabric'),
    pleat: g.surface('11 Coat · tails', 'fabric', { two: true, outlines: false }),
    metal: g.surface('12 Metal · old gold', 'metal', {
      roughness: 0.37,
      metalness: 0.36,
      two: true,
      outlines: false,
    }),
    leather: g.surface('13 Boots · dark marine', 'leather', { roughness: 0.53 }),
    jewel: g.surface('14 Gem · luminous', 'keep', { flat: true, two: true, outlines: false, cast: false }),
    accent: g.surface('15 Lace · edge', 'keep', { flat: true, two: true, outlines: false, cast: false }),
  };
  portrait(g, m);
  hair(g, m);
  uniform(g, m);
  details(g, m);
  const root = g.build();
  const n = g.nodes;
  // Level the two boot soles in the relaxed stance. All six loops share this stance.
  n.Hips.position.y -= 0.00374;
  n.FootL.position.y += 0.00088;
  n.FootR.position.y -= 0.00084;
  const actions = ['海风', '招手', '望远'];
  const shapeParts = [...g.parts.values()].filter((mesh) => mesh.morphTargetDictionary);
  let expression = 'soft';
  function pose(dt, t, i = 0) {
    const a = sin((PI * t) / 2),
      b = sin((PI * t) / 4);
    const phase = t % 4;
    const v = smooth(0.08, 0.99, phase) * (1 - smooth(2.93, 3.94, phase));
    const wave = i === 1 ? v : 0,
      scan = i === 2 ? v : 0;
    const pulse = (t + 0.83) % 4;
    const blink = smooth(0.0, 0.097, pulse) * (1 - smooth(0.125, 0.229, pulse));
    const smile =
      expression === 'soft'
        ? 0.225 + 0.09 * a + 0.6 * wave
        : expression === 'happy'
          ? 1
          : expression === 'rest'
            ? 0.25
            : expression === 'wink'
              ? 0.91
              : 0;
    const capacity = expression === 'soft' ? 1 : 0;
    const weights = {
      Smile: smile,
      SoftBrow: capacity,
      BlinkLeft: expression === 'rest' ? 1 : blink,
      BlinkRight: expression === 'rest' || expression === 'wink' ? 1 : blink,
    };
    for (const obj of shapeParts)
      for (const [name, j] of Object.entries(obj.morphTargetDictionary)) obj.morphTargetInfluences[j] = weights[name];
    n.Hips.rotation.set(0.001, 0.134, -0.039);
    n.Spine.rotation.set(-0.017 + 0.009 * a, -0.024 + 0.026 * b, 0.035);
    n.Chest.rotation.set(0.006 - 0.014 * a, -0.127 + 0.022 * a, -0.008);
    n.Neck.rotation.x = 0.016 + 0.014 * b;
    n.Head.rotation.set(
      0.005 + 0.02 * a - 0.074 * scan,
      0.025 + 0.07 * b + 0.33 * scan,
      -0.055 + 0.022 * b - 0.09 * wave
    );
    n.Cascade.rotation.set(0.045 + 0.028 * a, -0.057 * b, 0.049 * b);
    n.HairMid.rotation.set(0.09 + 0.07 * b, 0, 0.06 * a);
    n.Pendant.rotation.z = 0.04 * b;
    for (const s of [-1, 1]) {
      const k = s > 0 ? 'L' : 'R',
        w = s === 1 ? wave : scan;
      n['Eye' + k].position.x = n['Eye' + k].origin.x + 0.00029 * sin((PI * t) / 2);
      n['Hair' + k].rotation.set(0.07 + 0.057 * cos((PI * t) / 2 + s), s * 0.023 * a, s * 0.036 + 0.043 * b);
      n['Lock' + k].rotation.set(-0.019 - 0.028 * cos((PI * t) / 2 + s), 0.034 * a, s * (0.038 + 0.024 * b));
      n['Charm' + k].rotation.z = -0.03 + 0.09 * a;
      n['Cape' + k].rotation.x = 0.061 + 0.052 * cos((PI * t) / 2 + s * 0.84);
      n['Hem' + k].rotation.x = 0.018 + 0.026 * a;
      n['Ribbon' + k].rotation.set(0.054 + 0.06 * a, 0.027 * b, 0.052 * b);
      n['UpperArm' + k].rotation.set(
        (s > 0 ? 0.073 : -0.17) + 0.014 * a - w * 0.31,
        -s * 0.21,
        s * ((s > 0 ? 0.352 : 0.182) + 0.018 * b + 0.65 * w)
      );
      n['Forearm' + k].rotation.set(
        (s > 0 ? -0.84 : -0.24) - 0.055 * a - 0.22 * w,
        -s * 0.16,
        s * ((s > 0 ? -0.63 : 0.052) + 1.88 * w + wave * 0.14 * sin(phase * PI * 2))
      );
      n['Hand' + k].rotation.set(
        0.06 + w * 0.13,
        s * (0.32 - w * 0.853),
        s * ((s > 0 ? -0.22 : 0.11) - 0.046 * a + 0.23 * wave * sin(phase * PI * 2))
      );
      n['UpperLeg' + k].rotation.set(s > 0.1 ? -0.164 : 0.051, s * 0.08, s * (s > 0 ? -0.106 : 0.043) + 0.039);
      n['Shin' + k].rotation.x = s > 0 ? 0.285 : 0.022;
      n['Foot' + k].rotation.set(s > 0 ? -0.052 : -0.05, s * 0.092, -s * 0.036);
    }
    root.updateMatrixWorld(true);
  }
  return {
    root,
    head: n.Head,
    pose,
    actions,
    rig: g,
    setExpression(value) {
      expression = value;
    },
    get expression() {
      return expression;
    },
    code: 'SHIO',
    title: '汐',
    job: '海岸测绘师',
  };
}
