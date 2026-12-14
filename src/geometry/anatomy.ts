/**
 * 解剖细节都在部件的原始坐标里算，跟着同一份基本体一起镜像、拉伸、弯曲和摆姿势。
 * 凸起和凹陷只改表面，不另添参与融合的部件。所有长度用米。
 */
import type { Part, Prim } from './figure';

export interface GridAnatomy {
  region: 'torso' | 'neck' | 'arm' | 'leg';
  strength: number;
}

/** 素体的手、脚接缝和动物腿不动。摆姿势时替换的肩头也要用同一份细节。 */
export function withAnatomy(part: Part, strength: number): Part {
  const humanLeg = part.prims.some((p) => p.name === 'Shin');
  function decorate(p: Prim): Prim {
    if (p.kind === 'cone' && (p.name === 'Neck' || p.name === 'UpperArm' || p.name === 'Forearm'
      || (humanLeg && (p.name === 'Thigh' || p.name === 'Shin')))) return { ...p, anatomy: strength };
    if (p.kind === 'grid' && !p.cut) {
      const region = p.grid.slice('anime/'.length);
      if (p.grid.startsWith('anime/') && (region === 'neck' || region === 'torso' || region === 'arm' || region === 'leg')) {
        return { ...p, anatomy: { region, strength } };
      }
    }
    return p;
  }
  const posed = part.posed;
  return {
    ...part, prims: part.prims.map(decorate),
    ...(posed ? { posed: { ...posed, prims: posed.prims.map(decorate) } } : {}),
  };
}

/** 边缘的高度和斜率都回到零，叠上去不会冒出硬边。 */
function bump(distance: number, radius: number): number {
  const t = distance / radius;
  if (t <= -1 || t >= 1) return 0;
  const k = 1 - t * t;
  return k * k * k;
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

/** u 是从中线到体侧的比例。肩和腰各自定位，胸腔加长时锁骨随肩走，肚脐留在腰下。返回前后半径的增量比例。 */
export function torsoRelief(u: number, front: boolean, shoulder: number, waist: number): number {
  if (u >= 1) return 0;
  const side = 1 - bump(1 - u, 0.38);
  const upper = clamp((shoulder + 0.055) / 0.075);
  const lower = clamp((waist + 0.19) / 0.13);
  if (!front) {
    // 脊柱沟、竖脊肌、肩胛骨内缘和斜方肌
    const spine = (0.043 * (bump(u - 0.25, 0.32) + bump(u + 0.25, 0.32)) - 0.057 * bump(u, 0.21)) * upper * lower;
    const blade = 0.085 * bump(u - 0.54 + 0.75 * shoulder, 0.42) * bump(shoulder - 0.082, 0.145);
    const trap = 0.065 * bump(shoulder + 0.043 - 0.12 * u, 0.085) * bump(u - 0.31, 0.46);
    return side * (spine + blade + trap);
  }
  // 锁骨的内端低一点，外端接入肩头。胸骨两侧和肋弓向腹部过渡。
  const line = shoulder - 0.035 + 0.045 * u;
  const collar = (0.081 * bump(line, 0.032) - 0.032 * bump(line + 0.031, 0.038)) * bump(u - 0.44, 0.54);
  const sternum = -0.036 * bump(u, 0.165) * bump(shoulder - 0.096, 0.138);
  const armpit = -0.064 * bump(u - 0.81, 0.23) * bump(shoulder - 0.081, 0.067);
  const rib = 0.052 * bump(waist - 0.14 + 0.078 * u, 0.053) * bump(u - 0.49, 0.45);
  // 腹直肌由连续的纵向体积打底，横向分隔逐渐变浅，避免切成一块块方格。
  const belly = bump(waist - 0.014, 0.188);
  const abs = (bump(u - 0.24, 0.36) + bump(u + 0.24, 0.36)) * (0.073 - 0.027 * bump(waist - 0.058, 0.022)
    - 0.023 * bump(waist - 0.003, 0.022));
  const mid = -0.019 * bump(u, 0.13) * belly - 0.054 * bump(u, 0.145) * bump(waist + 0.031, 0.02);
  const flank = 0.047 * bump(u - 0.64 - 0.8 * waist, 0.255) * bump(waist, 0.126);
  const hip = 0.069 * bump(waist + 0.14 - 0.112 * u, 0.04) * bump(u - 0.63, 0.36);
  return side * (collar + sternum + armpit + rib + abs * belly + mid + flank + hip);
}

/** 沿骨段从根到末端为 0..1，front 是沿局部前向的距离除以半径。返回沿表面法线的偏移量。 */
export function limbRelief(name: string, t: number, front: number, lateral: number): number {
  const f = clamp(front);
  const b = clamp(-front);
  switch (name) {
    case 'Neck':
      // 胸锁乳突肌从锁骨的内端向耳后分开
      return 0.0045 * bump(t - 0.43, 0.68) * bump(Math.abs(lateral) - 0.26 - 0.69 * t, 0.42) * f;
    case 'UpperArm':
      return 0.008 * bump(t - 0.58, 0.44) * (0.29 + 0.71 * f)
        + 0.006 * bump(t - 0.49, 0.46) * b + 0.004 * bump(t - 1, 0.21) * b;
    case 'Forearm':
      return 0.004 * bump(t, 0.21) * b + 0.005 * bump(t - 0.32, 0.32) * (1 - 0.65 * b);
    case 'Thigh':
      return 0.011 * bump(t - 0.47, 0.51) * (0.28 + 0.72 * f)
        + 0.005 * bump(t - 0.78, 0.22) * f + 0.0065 * bump(t - 1, 0.18) * f * f;
    case 'Shin':
      // 髌骨跨过膝关节，小腿肚向后鼓，跟腱在脚踝以上收回原形
      return 0.0065 * bump(t, 0.18) * f * f + 0.009 * bump(t - 0.34, 0.34) * (0.35 + 0.65 * b)
        + 0.0025 * bump(t - 0.37, 0.43) * f * f
        + 0.005 * bump(t - 0.76, 0.2) * b * bump(lateral, 0.58);
    default:
      return 0;
  }
}

/** 二次元素体格子以关节为原点，以下定位取自 anime/bodyMeta.json 的原始关节和截面。 */
export function gridRelief(a: GridAnatomy, x: number, y: number, z: number): number {
  let h: number;
  switch (a.region) {
    case 'torso': {
      const width = 0.081 + 0.058 * clamp((y - 1.035) / 0.24) + 0.052 * clamp((1.035 - y) / 0.135);
      const dz = z - 0.014;
      // 素体已有锁骨和背沟，顺着原来的骨点轻轻加强。
      const depth = dz > 0 ? 0.069 - 0.035 * clamp((y - 1.17) / 0.085) : 0.054;
      h = torsoRelief(Math.abs(x) / width, dz > 0, 1.297 - y, y - 1.035) * depth * clamp(Math.abs(dz) / 0.052);
      break;
    }
    case 'neck':
      h = limbRelief('Neck', (y + 0.037) / 0.103, z / 0.034, x / 0.034);
      break;
    case 'arm': {
      const lower = x > 0.219;
      const t = lower ? (x - 0.219) / 0.214 : x / 0.219;
      const center = lower ? 0.002 + 0.018 * t : 0.002 * t;
      h = 0.7 * limbRelief(lower ? 'Forearm' : 'UpperArm', t, (z - center) / 0.03, 0);
      break;
    }
    case 'leg': {
      const lower = -y > 0.352;
      const t = lower ? (-y - 0.352) / 0.415 : -y / 0.352;
      const center = lower ? -0.006 - 0.021 * t : -0.006 * t;
      h = limbRelief(lower ? 'Shin' : 'Thigh', t, (z - center) / 0.046, (x + 0.02 + 0.01 * t) / 0.035);
      h *= 0.77 - 0.34 * bump(y + 0.352, 0.092);
      break;
    }
  }
  return a.strength * h;
}
