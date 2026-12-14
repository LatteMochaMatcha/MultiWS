/** 精细摆姿势只增加操纵方式，角度照旧存在相对父骨骼的旋转里。 */
import { type Quat, type V3, UP, Q_ID, add, sub, mul, dot, len, lerp, norm, rotate, quatBetween, quatConj, quatEuler, quatMul, eulerOf } from '../geometry/vec';
import { t } from '../i18n';
import { buildHandles, type Handle } from './handles';
import { quatLimit, quatUnit } from './math';
import { mirrorQuat } from './posing';
import { cloneState, forward, setWorldRot, type PoseState } from './rig';
import { isRingRig } from './ring';
import { collarLimit, lockedBone, reachOnly } from './solve';
import type { Solver } from './solver';

export type DetailMode = 'simple' | 'fine' | 'pro';
export type Pivot = 'ankle' | 'heel' | 'ball';
export interface LinkTarget { mirror: boolean; offset: number }
export class DetailSettings {
  mode: DetailMode = 'simple';
  focus = false;
  fk = new Set<string>();
  pivot = new Map<string, Pivot>();
  targets = new Map<string, Map<string, LinkTarget>>();
  sync = new Set<string>();
}

const owners = new WeakMap<Solver, number[]>();
/** 连同锁骨、手指、脚趾归到对应肢体；多躯干不能靠名字后缀猜。 */
export function limbOwners(solver: Solver): number[] {
  const cached = owners.get(solver);
  if (cached) return cached;
  const { rig } = solver;
  const out = rig.names.map(() => -1);
  solver.limbs.forEach((l, i) => {
    const p = rig.parent[l.upper];
    if (p >= 0 && /^Shoulder/.test(rig.names[p])) out[p] = i;
    out[l.upper] = i;
  });
  rig.parent.forEach((p, j) => { if (out[j] < 0 && p >= 0) out[j] = out[p]; });
  owners.set(solver, out);
  return out;
}

export function limbLocks(solver: Solver, names: readonly string[] = []) {
  const locked = new Set<number>();
  if (names.length) limbOwners(solver).forEach((i, j) => {
    if (i >= 0 && names.includes(solver.limbs[i].name)) locked.add(j);
  });
  return locked;
}

export function detailHandles(solver: Solver, settings: DetailSettings): Handle[] {
  const basic = buildHandles(solver).filter(h => !lockedBone(solver, h.turn));
  if (settings.mode === 'simple' || solver.lockAll) return basic;
  const { rig, limbs } = solver;
  const owners = limbOwners(solver);
  const result: Handle[] = [];
  // 点放在骨段上，和下一节的起点错开。拖动只转这一节。
  function segment(j: number, group: Handle['group'], label: string, link?: Handle['links'][number]) {
    if (lockedBone(solver, j)) return;
    result.push({ id: rig.names[j], kind: 'aim', group, label, turn: j, anchor: j, limb: -1,
      rest: lerp(rig.head[j], rig.tail[j], 0.68), links: [{ ...link, bone: j, weight: 1 }], twist: [] });
  }
  for (const h of basic) {
    const l = limbs[owners[h.turn]];
    if (h.group === 'finger') {
      [...h.links].sort((a, b) => a.bone - b.bone).forEach((link, k) =>
        segment(link.bone, h.group, h.label + ' · ' + (k + 1), link));
    } else if (h.group === 'torso' && h.kind !== 'body') continue;
    else if (l && (h.group === 'arm' || h.group === 'leg') && settings.mode === 'pro' && settings.fk.has(l.name)) {
      segment(h.turn, h.group, h.label);
    } else result.push(h);
  }
  const spine = !solver.lockTorso && !isRingRig(rig);
  rig.names.forEach((name, j) => {
    if (spine && /^(Spine|Chest|UpperChest)(_[LR])?(\.\d+)?$/.test(name)) {
      segment(j, 'torso', (name.startsWith('Spine') ? t('腰椎') : name.startsWith('Upper') ? t('上胸椎') : t('胸椎')) + ' · ' + name);
    } else if (/^Shoulder/.test(name) && owners[j] >= 0) {
      segment(j, 'arm', t('锁骨') + ' · ' + name, { bone: j, weight: 1, collar: true });
    }
  });
  return result;
}

export function visibleDetail(solver: Solver, settings: DetailSettings, picked: Handle | undefined, h: Handle) {
  if (!picked || settings.mode === 'simple' || !settings.focus) return true;
  const owner = limbOwners(solver);
  const from = owner[picked.turn];
  if (from >= 0) return from === owner[h.turn];
  // 脊柱、头部只留下当前上半身。胯是所有分支的根。
  const { parent, hips } = solver.rig;
  const branch = (j: number) => {
    while (parent[j] >= 0 && parent[j] !== hips) j = parent[j];
    return j;
  };
  return owner[h.turn] < 0 && (h.turn === hips || picked.turn === hips || branch(h.turn) === branch(picked.turn));
}

const DEG = Math.PI / 180;
const hingeOf = (h: Handle) => h.links.find(a => a.bone === h.turn)?.hinge;
const inFrame = (q: Quat, base: Quat) => quatMul(quatMul(quatConj(base), q), base);
export function localBasis(solver: Solver, j: number): Quat {
  const v = sub(solver.rig.tail[j], solver.rig.head[j]);
  return len(v) > 1e-9 ? quatBetween(UP, norm(v)) : Q_ID;
}
function hingeAngle(q: Quat, axis: V3) {
  const a = Math.atan2(dot([q[0], q[1], q[2]], axis), q[3]) * 2;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** 脚跟或前掌落地时，读脚本身的朝向，避免膝盖回解后小腿的转角反过来改读数。 */
export function fixedPivot(solver: Solver, h: Handle, d?: DetailSettings) {
  return !!d && d.mode !== 'simple' && (d.pivot.get(solver.rig.names[h.turn]) ?? 'ankle') !== 'ankle';
}

export function angles(solver: Solver, state: PoseState, h: Handle, d?: DetailSettings): number[] {
  const hinge = hingeOf(h), q = fixedPivot(solver, h, d) ? forward(solver.rig, state).rot[h.turn] : state.local[h.turn];
  return hinge ? [hingeAngle(q, hinge.axis) / DEG] : eulerOf(inFrame(q, localBasis(solver, h.turn))).map(x => x / DEG);
}

export function limitSegment(solver: Solver, start: PoseState, h: Handle, q: Quat): Quat {
  const hinge = hingeOf(h);
  if (hinge) {
    const a = Math.max(hinge.min, Math.min(hinge.max, hingeAngle(q, hinge.axis))) / 2;
    const [x, y, z] = mul(hinge.axis, Math.sin(a));
    return [x, y, z, Math.cos(a)];
  }
  return /^Shoulder/.test(solver.rig.names[h.turn]) ? quatLimit(q, collarLimit(start, h.turn)) : q;
}

export function setAngle(solver: Solver, state: PoseState, h: Handle, axis: number, value: number, d?: DetailSettings): PoseState {
  const out = cloneState(state);
  const a = angles(solver, state, h, d);
  if (solver.lockAll || lockedBone(solver, h.turn) || !Number.isFinite(value) || !(axis in a)) return out;
  a[axis] = Math.max(-180, Math.min(180, value));
  const hinge = hingeOf(h);
  const basis = hinge ? quatBetween([1, 0, 0], hinge.axis) : localBasis(solver, h.turn);
  const q = quatEuler(a[0] * DEG, (a[1] ?? 0) * DEG, (a[2] ?? 0) * DEG);
  const rotation = quatUnit(inFrame(q, quatConj(basis)));
  if (fixedPivot(solver, h, d)) setWorldRot(solver.rig, out, forward(solver.rig, state), h.turn, rotation);
  else out.local[h.turn] = limitSegment(solver, state, h, rotation);
  return out;
}

/** 前掌取脚趾根，脚跟用踝到前掌的水平距离估算，纵向放在前掌等高处。 */
export function pivotOffset(solver: Solver, end: number, pivot: Pivot): V3 {
  const { rig } = solver;
  const toe = rig.parent.findIndex((p, j) => p === end && /^Toe/.test(rig.names[j]));
  const v = sub(toe < 0 ? rig.tail[end] : rig.head[toe], rig.head[end]);
  return pivot === 'ball' ? v : pivot === 'heel' ? [-0.38 * v[0], v[1], -0.38 * v[2]] : [0, 0, 0];
}

export function pivotFoot(solver: Solver, start: PoseState, state: PoseState, i: number, pivot: Pivot) {
  const limb = solver.limbs[i];
  if (pivot === 'ankle' || limb?.kind !== 'leg' || lockedBone(solver, limb.end)) return state;
  const { end } = limb;
  const before = forward(solver.rig, start), after = forward(solver.rig, state);
  const v = pivotOffset(solver, end, pivot);
  const target = add(before.pos[end], sub(rotate(before.rot[end], v), rotate(after.rot[end], v)));
  // 只求解这一条腿。超出腿长时保留脚的朝向，避免把身体拽走。
  return reachOnly(solver, state, i, target, after.rot[end]);
}

/** 从同一份源姿势分发，不让目标互相套用偏移。不同朝向的手臂先换到共同的 T 姿势坐标。 */
export function copyLimb(solver: Solver, state: PoseState, source: number, targets: ReadonlyMap<string, LinkTarget>) {
  const out = cloneState(state);
  const { limbs, rig, frames } = solver;
  const from = limbs[source];
  if (!from || solver.lockAll || lockedBone(solver, from.end)) return out;
  const segments = (l: typeof from): (number | undefined)[] => {
    const p = rig.parent[l.upper];
    const hand = solver.hands.find(h => h.bone === l.end);
    const toes = rig.parent.findIndex((k, j) => k === l.end && /^Toe/.test(rig.names[j]));
    return [p >= 0 && /^Shoulder/.test(rig.names[p]) ? p : undefined, l.upper, l.lower, l.end, toes >= 0 ? toes : undefined,
      ...(hand ? [...hand.fingers, ...hand.extras].flatMap(chain => [chain[0], chain[1], chain[2]]) : [])];
  };
  const bones = segments(from);
  for (const l of limbs) {
    const opt = targets.get(l.name);
    if (!opt || l === from || l.kind !== from.kind || lockedBone(solver, l.end)) continue;
    segments(l).forEach((j, k) => {
      const a = bones[k];
      if (a === undefined || j === undefined || lockedBone(solver, j)) return;
      const q = inFrame(state.local[a], frames[a]);
      const local = inFrame(opt.mirror ? mirrorQuat(q) : q, quatConj(frames[j]));
      const offset = j === l.upper && Number.isFinite(opt.offset) ? opt.offset * DEG : 0;
      out.local[j] = quatUnit(offset ? quatMul(local, inFrame(quatEuler(offset, 0, 0), quatConj(localBasis(solver, j)))) : local);
    });
  }
  return out;
}

export function finishDetail(solver: Solver, settings: DetailSettings, start: PoseState, state: PoseState, h: Handle, movingEnd = false) {
  if (settings.mode === 'simple') return state;
  const i = limbOwners(solver)[h.turn], l = solver.limbs[i];
  if (!l || lockedBone(solver, h.turn)) return state;
  state.local[h.turn] = limitSegment(solver, start, h, state.local[h.turn]);
  const pivot = settings.pivot.get(l.name);
  // IK 拖末端是在搬动支点，只有旋转才要把它钉回原处。
  const next = !movingEnd && pivot && l.end === h.turn ? pivotFoot(solver, start, state, i, pivot) : state;
  const targets = settings.targets.get(l.name);
  return settings.mode === 'pro' && settings.sync.has(l.name) && targets ? copyLimb(solver, next, i, targets) : next;
}
