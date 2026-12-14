/** 只缓解这次拖动新增的穿插。已有的穿模、相邻关节和同一条肢体内部不推开。 */
import { type Quat, type V3, add, quatEuler, quatMul, rotate, sub } from '../geometry/vec';
import { tallOf } from '../scene/grip';
import { type Capsule, capsulesOf, segmentDistance } from '../scene/interact';
import { type Frame, type PoseState, cloneState, forward, posedBones, setWorldRot } from './rig';
import { lockedBone } from './solve';
import type { Solver } from './solver';

function overlap(a: Capsule, b: Capsule, radius: number): number {
  for (let d = 0; d < 3; d++) {
    if (Math.min(a.a[d], a.b[d]) > Math.max(b.a[d], b.b[d]) + radius ||
        Math.min(b.a[d], b.b[d]) > Math.max(a.a[d], a.b[d]) + radius) return 0;
  }
  return Math.max(0, radius - segmentDistance(a.a, a.b, b.a, b.b));
}

interface Pair { i: number; j: number; radius: number }

/** 按下时记住原有重叠和别的角色。拖动中只转当前角色的自由分支，不改其他角色。 */
export function prepareAvoidance(solver: Solver, start: Frame, held: ReadonlySet<string>, others: Capsule[] = []) {
  const { rig } = solver;
  const height = tallOf(solver);
  const shapes = (frame: Frame) => capsulesOf(posedBones(rig, frame), height).concat(others);
  const base = shapes(start), count = base.length - others.length;
  const bones = base.slice(0, count).map((c) => rig.index.get(c.bone)!);
  const roots = new Set(solver.limbs.map((l) => l.upper));
  const blocked = new Set<number>();
  rig.names.forEach((name, i) => {
    if (/^(Neck|Head|Tail)/.test(name) && !/^(Neck|Head|Tail)/.test(rig.names[rig.parent[i]])) roots.add(i);
    if (held.has(name) || lockedBone(solver, i)) {
      for (let p = i; p >= 0; p = rig.parent[p]) blocked.add(p);
    }
  });
  const branch = (i: number) => {
    for (let p = i; p >= 0; p = rig.parent[p]) if (roots.has(p)) return p;
    return -1;
  };
  // 体块组装时一条手臂还能长在另一条上，只让末端分支自己避让。
  for (const root of roots) blocked.add(branch(rig.parent[root]));
  const owner = bones.map(branch);
  const free = (r: number) => r >= 0 && !blocked.has(r);
  const pairs: Pair[] = [];
  const byRoot = new Map<number, Pair[]>();
  for (let i = 0; i < count; i++) for (let j = i + 1; j < base.length; j++) {
    if (!free(owner[i]) && !free(owner[j])) continue;
    if (j < count && (owner[i] === owner[j] || rig.parent[bones[i]] === bones[j] || rig.parent[bones[j]] === bones[i])) continue;
    const radius = base[i].r + base[j].r;
    const gap = Math.max(0.006 * height, overlap(base[i], base[j], radius));
    if (gap >= radius) continue;
    const pair = { i, j, radius: radius - gap };
    pairs.push(pair);
    for (const root of [owner[i], owner[j]]) if (free(root)) {
      if (!byRoot.has(root)) byRoot.set(root, []);
      byRoot.get(root)!.push(pair);
    }
  }

  return (wanted: PoseState, activeBone: number, keepActive = false): PoseState => {
    if (solver.lockAll || !pairs.length) return wanted;
    const active = branch(activeBone);
    const eligible = (r: number) => free(r) && !(keepActive && r === active);
    let state = wanted;
    // 每帧从用户的目标姿势重算，限制尝试次数，避免停着不动时越推越远。
    for (let pass = 0; pass < 3; pass++) {
      const f = forward(rig, state), caps = shapes(f);
      let worst = 0.001 * height, hit: Pair | undefined;
      for (const pair of pairs) {
        const { i, j, radius } = pair;
        if (!eligible(owner[i]) && !eligible(owner[j])) continue;
        const depth = overlap(caps[i], caps[j], radius);
        if (depth > worst) { worst = depth; hit = pair; }
      }
      if (!hit) break;
      const candidates = [owner[hit.i], owner[hit.j]].filter(eligible);
      candidates.sort((a, b) => Number(a === active) - Number(b === active));
      let changed = false;
      for (const root of candidates) {
        const related = byRoot.get(root)!;
        const score = (trial: Capsule[]) => {
          let sum = 0;
          for (const { i, j, radius } of related) sum += overlap(trial[i], trial[j], radius) ** 2;
          return sum;
        };
        const pivot = f.pos[root], trial = caps.slice();
        let best = score(caps), turn: Quat | undefined;
        const angle = Math.min(0.16, 0.04 + 2 * worst / height);
        // 刚性旋转一整条分支，只试算受影响的胶囊体，不为每个方向重建骨架。
        for (const a of [angle, -angle, angle / 3, -angle / 3]) {
          for (const q of [quatEuler(a, 0, 0), quatEuler(0, a, 0), quatEuler(0, 0, a)]) {
            const move = (p: V3) => add(pivot, rotate(q, sub(p, pivot)));
            for (let i = 0; i < count; i++) if (owner[i] === root)
              trial[i] = { ...caps[i], a: move(caps[i].a), b: move(caps[i].b) };
            const cost = score(trial);
            if (cost < best - 1e-10) { best = cost; turn = q; }
          }
        }
        if (!turn) continue;
        if (state === wanted) state = cloneState(wanted);
        setWorldRot(rig, state, f, root, quatMul(turn, f.rot[root]));
        changed = true;
        break;
      }
      if (!changed) break;
    }
    return state;
  };
}
