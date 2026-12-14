/**
 * 用关节夹角驱动局部起伏。只读骨骼和蒙皮权重，不挪关节。
 * 同一组起伏既能沿法线推蒙皮顶点，也能在重新融合时调整该部件的距离。
 */
import { type Figure, type WorldXf, worldTransforms } from '../geometry/figure';
import { type V3, UP, add, cross, dot, len, lerp, madd, mul, norm, quatBetween, rotate, sub } from '../geometry/vec';
import type { Skeleton } from './skeleton';

interface Relief {
  center: V3;
  axis: V3;
  radial: number;
  axial: number;
  amount: number;
}
export interface Correction {
  part: string;
  bones: number[];
  relief: Relief[];
  twists?: TwistBone[];
  /** 躯干上可能叠着几副肩或几条腿，合计位移设一个平滑上限。 */
  limit?: number;
}

/** 随相邻关节转动的虚拟辅助骨，不改变原骨架和动画通道的编号。 */
export interface TwistBone {
  name: string;
  parent: number;
  head: V3;
  axis: V3;
  length: number;
  angle: number;
}

function twistBone(skeleton: Skeleton, m: ArrayLike<number>, parent: number, child: number, strength: number): TwistBone | undefined {
  const bone = skeleton.bones[parent];
  const v = sub(bone.tail, bone.head), length = len(v);
  if (length < 1e-5) return;
  const along = norm(v), axis = norm(turn(m, parent, along));
  const ref = norm(cross(along, Math.abs(along[1]) < 0.9 ? UP : [1, 0, 0]));
  const a = turn(m, parent, ref);
  // 先去掉屈伸，只量沿骨长的相对扭转。接近反折时轴不确定，平滑退回。
  const relative = (j: number) => {
    if (j < 0) return 0;
    const next = norm(turn(m, j, along));
    const fade = ease((dot(axis, next) + 1) * 4);
    if (!fade) return 0;
    const b = rotate(quatBetween(next, axis), turn(m, j, ref));
    return Math.atan2(dot(axis, cross(a, b)), dot(a, b)) * fade;
  };
  // 自身扭转时向近端回收一部分，手腕、脚踝拧转时向远端分担一部分。
  const angle = (0.32 * relative(bone.parent) + 0.45 * relative(child)) * strength;
  if (Math.abs(angle) < 1e-4) return;
  return { name: bone.name + ':twist', parent, head: point(m, parent, bone.head), axis, length, angle };
}

/** 两端留给原关节，辅助骨在骨段中间权重最大。反向取样时沿轴距离不变。 */
export function twistPoint(t: TwistBone, p: V3, weight: number, n?: V3): V3 {
  const v = sub(p, t.head);
  const u = dot(v, t.axis) / t.length;
  if (u <= 0 || u >= 1) return p;
  const radial = dot(v, v) / (t.length * t.length) - u * u;
  const falloff = ease((0.25 - radial) / 0.16);
  if (!falloff) return p;
  const angle = t.angle * weight * falloff * 16 * u * u * (1 - u) * (1 - u);
  const c = Math.cos(angle), s = Math.sin(angle);
  const spin = (x: V3) => madd(madd(mul(x, c), cross(t.axis, x), s), t.axis, dot(t.axis, x) * (1 - c));
  if (n) [n[0], n[1], n[2]] = spin(n);
  return add(t.head, spin(v));
}

function turn(m: ArrayLike<number>, i: number, v: V3): V3 {
  const o = i * 12;
  const row = (r: number) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2];
  return [row(o), row(o + 3), row(o + 6)];
}
const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

function point(m: ArrayLike<number>, i: number, v: V3) {
  const o = i * 12 + 9;
  return add(turn(m, i, v), [m[o], m[o + 1], m[o + 2]]);
}

function bump(list: Relief[], center: V3, axis: V3, along: number, across: number, amount: number) {
  const radial = 1 / (across * across);
  list.push({ center, axis, radial, axial: 1 / (along * along) - radial, amount });
}

interface Trunk {
  correction: Correction;
  up: V3;
  front: V3;
  side: V3;
  size: number;
  waist: number;
  hips: number;
  strength: number;
  anime: boolean;
}

/** 腰的参考方向跟着骨盆走，不能把整个人朝前倒当成弯腰。 */
function waistRelief(t: Trunk, { bones }: Skeleton, m: ArrayLike<number>) {
  const { correction, size, strength } = t;
  const spine = correction.bones.find((i) => /^Spine/.test(bones[i].name));
  if (spine === undefined) return;
  const hip = bones[spine].parent;
  if (hip < 0) return;
  const chest = correction.bones.find((i) => /^UpperChest/.test(bones[i].name)) ?? spine;
  const baseFront = turn(m, hip, t.front), baseUp = turn(m, hip, t.up);
  const topFront = turn(m, chest, t.front), topUp = turn(m, chest, t.up);
  const bend = ease((dot(topUp, baseFront) - 0.025) / 0.85);
  const yaw = dot(topFront, turn(m, hip, t.side));
  const twist = ease((Math.abs(yaw) - 0.035) / 0.85);
  if (!bend && !twist) return;
  const up = norm(lerp(baseUp, topUp, 0.63)), front = norm(lerp(baseFront, topFront, 0.63));
  const side = turn(m, spine, t.side);
  const waist = madd(point(m, spine, bones[spine].head), turn(m, spine, t.up), size * (t.anime ? 0.06 : 0.076));
  const width = size * (t.anime ? 0.096 : 0.122) * t.waist;
  const depth = size * (0.65 + 0.35 * t.waist);
  const belly = madd(waist, front, 0.089 * depth);
  const back = madd(waist, front, -(t.anime ? 0.047 : 0.086) * depth);
  const amount = size * strength * (t.anime ? 0.8 : 1);
  if (bend) {
    // 腰前侧压出一道浅褶，上下两侧稍微饱满。背侧拉长区域保持平缓。
    bump(correction.relief, belly, side, width * 1.18, 0.057 * depth, -0.009 * amount * bend);
    for (const s of [-1, 1]) {
      bump(correction.relief, madd(belly, up, s * 0.047 * size), side, width, 0.064 * depth, 0.0055 * amount * bend);
      bump(correction.relief, madd(back, side, s * 0.29 * width), up, 0.173 * size, 0.068 * depth, -0.005 * amount * bend);
    }
  }
  if (twist) {
    // 转腰时两侧腹斜肌一收一放，转向反过来时镜像。
    for (const s of [-1, 1]) {
      const oblique = norm(madd(up, side, -s * 0.38));
      const center = madd(madd(waist, side, s * width * 0.84), front, 0.043 * depth);
      bump(correction.relief, center, oblique, 0.15 * size, 0.077 * depth, s * Math.sign(yaw) * 0.007 * amount * twist);
    }
  }
}

/** 沿肩胛内缘把起伏从原来的位置移向外上方，锁骨下方同步抬起。 */
function shoulderRelief(t: Trunk, m: ArrayLike<number>, chest: number, root: V3, side: number, lift: number) {
  const { size, correction, anime } = t;
  const up = turn(m, chest, t.up), front = turn(m, chest, t.front);
  const out = turn(m, chest, t.side);
  const inward = (anime ? 0.052 : 0.083) * size;
  const base = madd(root, out, -side * inward);
  const blade = madd(base, front, -(anime ? 0.047 : 0.084) * size);
  const old = madd(blade, up, -0.079 * size);
  const raised = madd(madd(old, up, 0.04 * size * lift), out, side * 0.022 * size * lift);
  const height = t.strength * lift * size * (anime ? 0.007 : 0.01);
  bump(correction.relief, old, up, 0.12 * size, 0.071 * size, -0.67 * height);
  bump(correction.relief, raised, norm(madd(up, out, side * 0.56 * lift)), 0.11 * size, 0.071 * size, height);
  const collar = madd(madd(base, front, (anime ? 0.052 : 0.087) * size), up, 0.012 * size);
  bump(correction.relief, collar, norm(madd(out, up, side * 0.3)), 0.094 * size, 0.045 * size, 0.52 * height);
}

/** 手心向下、手腕接近地面、前臂向下支撑时才收紧腕上方。缝手那一圈保持不动。 */
function supportRelief({ bones }: Skeleton, m: ArrayLike<number>, lower: number, fore: V3, side: number, strength: number, list: Relief[]) {
  if (!side || fore[1] >= -0.3) return;
  const wrist = point(m, lower, bones[lower].tail);
  const length = len(sub(bones[lower].tail, bones[lower].head));
  const near = ease(1 - Math.abs(wrist[1] / length - 0.09) / 0.16);
  if (!near) return;
  const hand = bones.findIndex((b) => b.parent === lower && /^Hand/.test(b.name));
  if (hand < 0) return;
  // 和 fingers.ts 共用食指根、小指根定掌面的约定，缺骨骼时不猜承重方向。
  const index = bones.find((b) => b.parent === hand && /^Index1/.test(b.name));
  const little = bones.find((b) => b.parent === hand && /^Little1/.test(b.name));
  if (!index || !little) return;
  const at = bones[hand].head;
  const palm = turn(m, hand, mul(norm(cross(sub(little.head, at), sub(index.head, at))), side));
  const support = near * ease((-palm[1] - 0.64) / 0.32) * ease((-fore[1] - 0.3) / 0.5);
  if (!support) return;
  const ahead = turn(m, hand, norm(sub(bones[hand].tail, at)));
  const center = madd(wrist, fore, -0.29 * length);
  bump(list, madd(center, ahead, -0.10 * length), fore, 0.205 * length, 0.18 * length, 0.016 * length * support * strength);
}

export function poseCorrections(
  figure: Pick<Figure, 'parts' | 'scale'>, skeleton: Skeleton, m: ArrayLike<number>,
  frames?: Map<string, WorldXf>, hipPose: ArrayLike<number> = m,
): Correction[] {
  const { parts } = figure;
  const { bones } = skeleton;
  const affected = new Map(parts.filter((p) => p.poseCorrect).map((p) => [p.name, p]));
  const out: Correction[] = [];
  if (!affected.size) return out;
  const xfs = frames ?? worldTransforms(figure);
  const trunks = new Map<string, Trunk>();
  for (const part of parts) {
    const setting = part.poseCorrect;
    if (!setting || (part.type !== 'torso' && part.type !== 'lower')) continue;
    const xf = xfs.get(part.name)!;
    const size = xf.scale * setting.girth;
    trunks.set(part.name, {
      correction: { part: part.name, bones: [], relief: [], limit: 0.016 * size },
      up: rotate(xf.quat, UP), front: rotate(xf.quat, [0, 0, 1]), side: rotate(xf.quat, [1, 0, 0]),
      strength: setting.strength, size, waist: setting.waist ?? 1, hips: setting.hips ?? 1,
      anime: part.prims.some((p) => p.kind === 'grid' && p.grid.startsWith('anime/')),
    });
  }
  bones.forEach((bone, i) => trunks.get(bone.part)?.correction.bones.push(i));
  for (const trunk of trunks.values()) waistRelief(trunk, skeleton, m);
  for (let lower = 0; lower < bones.length; lower++) {
    const b = bones[lower];
    const limb = affected.get(b.part);
    if (!limb?.poseCorrect || !/^Lower(Arm|Leg)/.test(b.name)) continue;
    const setting = limb.poseCorrect;
    const upper = b.parent;
    const a = bones[upper];
    if (!a || a.part !== b.part || !/^Upper(Arm|Leg)/.test(a.name)) continue;
    const arm = b.name.startsWith('LowerArm');
    const u = sub(a.tail, a.head), v = sub(b.tail, b.head);
    const length = len(u);
    if (length < 1e-5 || len(v) < 1e-5) continue;
    const axis = norm(turn(m, upper, u)), fore = norm(turn(m, lower, v));
    // 扣掉静止时就有的弯度。整个人转身、手腕拧转都不会凭空鼓起肌肉。
    const flex = ease((dot(norm(u), norm(v)) - dot(axis, fore) - 0.015) / 1.32);
    const root = point(m, upper, a.head);
    const pivot = madd(root, axis, length);
    const relief: Relief[] = [];
    const r = length * (arm ? 0.15 : 0.13) * Math.max(0.55, Math.min(1.8, setting.girth));
    const muscle = (center: V3, along: number, across: number, amount: number) =>
      bump(relief, center, axis, along, across, amount * setting.strength);
    if (flex > 0) {
      const outside = norm(sub(axis, fore));
      // 肘尖、髌骨补足外弧，弯曲内侧轻轻收进去。大腿前侧与小腿弯曲方向相反。
      muscle(madd(pivot, outside, r), r * 1.65, r * 1.65, r * (arm ? 0.12 : 0.15) * flex);
      muscle(madd(pivot, outside, -r), r * 1.3, r * 1.3, -r * 0.055 * flex);
      const toward = madd(fore, axis, -dot(axis, fore));
      const bend = len(toward);
      if (bend > 1e-5) {
        const belly = madd(root, axis, arm ? 0.53 * length : 0.59 * length);
        const center = madd(belly, toward, (arm ? r : -1.18 * r) / bend);
        muscle(center, length * 0.39, r * 1.65, r * (arm ? 0.26 : 0.14) * flex * ease(bend / 0.35));
      }
    }
    if (arm && a.parent >= 0) {
      supportRelief(skeleton, m, lower, fore, limb.side, setting.strength, relief);
      // 相对胸腔量抬臂角度。整条手臂举起时保留肩帽，不牵动同侧另一条手臂。
      const chest = bones[a.parent].parent;
      const trunk = chest >= 0 ? trunks.get(bones[chest].part) : undefined;
      const restUp = trunk?.up ?? UP;
      const up = chest >= 0 ? turn(m, chest, restUp) : restUp;
      const lift = ease((dot(axis, up) - dot(norm(u), restUp) - 0.02) / 1.15);
      const reach = trunk ? ease((dot(axis, turn(m, chest, trunk.front)) - dot(norm(u), trunk.front) - 0.08) / 0.9) : 0;
      if (lift > 0 || reach > 0) {
        muscle(madd(madd(root, axis, length * 0.14), up, r), r * 2.2, r * 1.95, r * 0.2 * lift);
        const side = Math.sign(dot(sub(a.head, bones[a.parent].head), trunk?.side ?? [1, 0, 0]));
        if (trunk && side) {
          // 前伸时肩胛沿肋骨向外滑，抬臂时仍保留原来的上旋。
          const slide = madd(root, turn(m, chest, trunk.side), side * reach * 0.024 * trunk.size);
          shoulderRelief(trunk, m, chest, slide, side, Math.max(lift, 0.58 * reach));
        }
      }
    }
    if (!arm && a.parent >= 0) {
      const pelvis = trunks.get(bones[a.parent].part);
      if (pelvis) {
        const front = turn(m, a.parent, pelvis.front);
        const up = turn(m, a.parent, pelvis.up);
        // 屈髋由大腿相对骨盆的方向决定。采样腿先跟胯融合，臀部仍按最终髋角修正。
        const depth = (dir: V3) => ease((dot(dir, front) - dot(norm(u), pelvis.front) - 0.045) / 0.91);
        const sit = depth(norm(turn(hipPose, upper, u)));
        const s = pelvis.size;
        // 侧抬腿时把臀外缘的起伏移向大腿根，只沿这条腿所在的一侧补量。
        const out = turn(m, a.parent, pelvis.side);
        const side = Math.sign(dot(sub(a.head, bones[a.parent].head), pelvis.side));
        const spread = ease((side * (dot(norm(turn(hipPose, upper, u)), out) - dot(norm(u), pelvis.side)) - 0.09) / 0.8);
        if (spread) {
          const hip = madd(madd(root, out, side * 0.055 * s), front, -0.047 * s);
          bump(pelvis.correction.relief, hip, up, 0.114 * s, 0.093 * s, 0.009 * s * spread * pelvis.strength);
        }
        if (sit) {
          const seat = madd(madd(root, front, -(pelvis.anime ? 0.083 : 0.13) * s), up, 0.048 * s);
          const width = s * (0.7 + 0.3 * pelvis.hips);
          bump(pelvis.correction.relief, seat, up, 0.134 * s, 0.098 * width, 0.012 * s * sit * pelvis.strength);
          bump(pelvis.correction.relief, madd(seat, up, -0.083 * s), up, 0.052 * s, 0.085 * width, -0.005 * s * sit * pelvis.strength);
        }
        const thigh = depth(axis);
        if (thigh) {
          muscle(madd(madd(root, axis, 0.23 * length), up, r), 0.29 * length, r * 2.1, -0.13 * r * thigh);
          muscle(madd(madd(root, axis, 0.24 * length), up, -r), 0.31 * length, r * 2.2, 0.105 * r * thigh);
        }
      }
    }
    const end = bones.findIndex(j => j.parent === lower && /^(Hand|Foot)/.test(j.name));
    const twists = [twistBone(skeleton, m, upper, lower, setting.strength), twistBone(skeleton, m, lower, end, setting.strength)]
      .filter((v): v is TwistBone => !!v);
    if (relief.length || twists.length) out.push({ part: b.part, bones: [upper, lower], relief, twists });
  }
  for (const { correction } of trunks.values()) if (correction.relief.length) out.push(correction);
  return out;
}

/** 椭球边缘的高度和一阶导数都回到零。蒙皮还需要梯度来修法线。 */
export function reliefAt(c: Correction, x: number, y: number, z: number, gradient?: V3) {
  let total = 0;
  for (const p of c.relief) {
    const dx = x - p.center[0], dy = y - p.center[1], dz = z - p.center[2];
    const [ax, ay, az] = p.axis;
    const t = dx * ax + dy * ay + dz * az;
    const q = 1 - (dx * dx + dy * dy + dz * dz) * p.radial - t * t * p.axial;
    if (q <= 0) continue;
    total += p.amount * q * q * q;
    if (gradient) {
      const k = -6 * p.amount * q * q;
      gradient[0] += k * (dx * p.radial + ax * t * p.axial);
      gradient[1] += k * (dy * p.radial + ay * t * p.axial);
      gradient[2] += k * (dz * p.radial + az * t * p.axial);
    }
  }
  if (!c.limit) return total;
  const k = 1 / Math.sqrt(1 + (total / c.limit) ** 2);
  if (gradient) for (let j = 0; j < 3; j++) gradient[j] *= k ** 3;
  return total * k;
}

/** 只让这条肢体的蒙皮权重参与，防止屈肘贴身时把胸口也推起来。 */
export function correctSkin(corrections: Correction[], pos: Float32Array, normal: Float32Array, joints: ArrayLike<number>, weights: ArrayLike<number>) {
  if (!corrections.length) return;
  const byBone: (Correction | undefined)[] = [];
  const twist: (TwistBone | undefined)[] = [];
  for (const c of corrections) for (const t of c.twists ?? []) twist[t.parent] = t;
  for (const c of corrections) for (const i of c.bones) byBone[i] = c;
  const gradient: V3 = [0, 0, 0];
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
    if (twist.length) for (let k = j; k < j + 4; k++) {
      const t = twist[joints[k]];
      if (t && weights[k]) {
        const n: V3 = [normal[i], normal[i + 1], normal[i + 2]];
        const p = twistPoint(t, [pos[i], pos[i + 1], pos[i + 2]], weights[k], n);
        pos.set(p, i);
        normal.set(n, i);
      }
    }
    let height = 0, gx = 0, gy = 0, gz = 0;
    // 相邻骨骼常常属于同一段躯干，复用当前顶点刚算过的起伏和梯度。
    let last: Correction | undefined, value = 0;
    for (let k = j; k < j + 4; k++) {
      const c = byBone[joints[k]], w = weights[k];
      if (!c || !w) continue;
      if (c !== last) {
        gradient[0] = gradient[1] = gradient[2] = 0;
        value = reliefAt(c, pos[i], pos[i + 1], pos[i + 2], gradient);
        last = c;
      }
      height += w * value;
      gx += w * gradient[0];
      gy += w * gradient[1];
      gz += w * gradient[2];
    }
    if (!height && !gx && !gy && !gz) continue;
    const x = normal[i], y = normal[i + 1], z = normal[i + 2];
    pos[i] += x * height;
    pos[i + 1] += y * height;
    pos[i + 2] += z * height;
    const along = 1 + gx * x + gy * y + gz * z;
    const n = norm([x * along - gx, y * along - gy, z * along - gz]);
    normal[i] = n[0];
    normal[i + 1] = n[1];
    normal[i + 2] = n[2];
  }
}
