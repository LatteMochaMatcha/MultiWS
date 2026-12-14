/** 静态支撑估算。坐标全在当前角色空间里，地面不一定在 y=0。 */
import { type V3, add, len, madd, mul, rotate, sub } from '../geometry/vec';
import { topUnder } from '../scene/follow';
import { STANDARD, tallOf } from '../scene/grip';
import type { PropSolid } from '../scene/propTouch';
import { type Frame, type PoseState, forward, tailOf } from './rig';
import { capturePins, dragBody, lockedBone, plantFeet } from './solve';
import type { Solver } from './solver';

// 相对质量，重复的头、四肢和躯干各算一次。忽略手指、头发和辅助骨。
const MASS: Record<string, number> = {
  Hips: 16, Spine: 13, Chest: 14, UpperChest: 9, Head: 7.5, Neck: 2, Shoulder: 1,
  UpperArm: 2.8, LowerArm: 1.7, Hand: 0.6, UpperLeg: 10, LowerLeg: 4.7, Foot: 1.5, Tail: 0.8, Wing: 1,
};

interface Contact { name: string; at: V3 }
export interface Balance {
  center: V3;
  hull: V3[];
  contacts: Contact[];
  margin: number | null;
  loads: { name: string; share: number }[];
  airborne: string[];
  below: string[];
  scale: number;
  floor: number;
}

const crossXZ = (a: V3, b: V3, c: V3) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
const average = (ps: V3[]) => mul(ps.reduce(add), 1 / ps.length);

function outline(points: Contact[]): Contact[] {
  const sorted = points.slice().sort((a, b) => a.at[0] - b.at[0] || a.at[2] - b.at[2]);
  if (sorted.length < 2) return sorted;
  function half(items: Contact[]) {
    const out: Contact[] = [];
    for (const p of items) {
      while (out.length > 1 && crossXZ(out[out.length - 2].at, out[out.length - 1].at, p.at) <= 1e-10) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

// 每个接触点先均分，再沿接触点均值到重心投影的方向转移给边界上的两点。
// 这样各支撑力之和为 1，合力穿过重心。多足有多组解，这里只给一种估算。
function distribute(points: Contact[], edge: Contact[], center: V3): Pick<Balance, 'margin' | 'loads'> {
  if (edge.length < 3) return { margin: null, loads: [] };
  const mid = average(points.map((p) => p.at));
  let margin = Infinity, left = 0, right = 0, side = 0;
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i].at, b = edge[(i + 1) % edge.length].at;
    const d = crossXZ(a, b, center) / Math.hypot(b[0] - a[0], b[2] - a[2]);
    margin = Math.min(margin, d);
    const area = crossXZ(mid, a, b);
    const u = crossXZ(mid, center, b) / area, v = crossXZ(mid, a, center) / area;
    if (u >= -1e-9 && v >= -1e-9) {
      left = Math.max(0, u);
      right = Math.max(0, v);
      side = i;
    }
  }
  if (margin < 0) return { margin, loads: [] };
  const sum = new Map<string, number>();
  const load = (name: string, share: number) => sum.set(name, (sum.get(name) ?? 0) + share);
  for (const p of points) load(p.name, Math.max(0, 1 - left - right) / points.length);
  load(edge[side].name, left);
  load(edge[(side + 1) % edge.length].name, right);
  return { margin, loads: [...sum].map(([name, share]) => ({ name, share })) };
}

export function balanceOf(solver: Solver, f: Frame, floor = 0, solids: readonly PropSolid[] = []): Balance {
  const { rig, limbs } = solver;
  const k = tallOf(solver) / STANDARD;
  let total = 0, center: V3 = [0, 0, 0];
  const contacts: Contact[] = [], airborne: string[] = [], below: string[] = [];
  function probe(name: string, p: V3, tolerance = 0.025 * k) {
    const y = Math.max(floor, topUnder(solids, p[0], p[2], p[1] + tolerance) ?? floor);
    if (Math.abs(y - p[1]) <= tolerance) contacts.push({ name, at: [p[0], y, p[2]] });
  }
  // 坐、躺的胯高沿用道具动作的 10、12 厘米，边缘悬空处不补支撑点。
  function pad(name: string, p: V3, radius: number) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) probe(name, add(p, [x * radius, 0, z * radius]), 0.035 * k);
  }
  rig.names.forEach((name, i) => {
    const part = name.replace(/(_[LR])?(\.\d+)?$/, '');
    const mass = MASS[part];
    if (typeof mass !== 'number') return;
    const a = f.pos[i], b = tailOf(rig, f, i);
    const mid = mul(add(a, b), 0.5);
    center = madd(center, mid, mass);
    total += mass;
    if (part === 'Hips') pad(name, add(a, [0, -0.11 * k, 0]), 0.07 * k);
    // 高椅上脚可能够不到地，沿大腿下侧逐点找坐垫，不能把伸出椅边的部分也算进去。
    if (part === 'UpperLeg' && Math.abs(b[1] - a[1]) < len(sub(b, a)) * 0.4) {
      for (const t of [0.25, 0.5, 0.75]) probe(name, add(madd(a, sub(b, a), t), [0, -0.075 * k, 0]));
    }
    if (/^(Spine|Chest|UpperChest|Head)$/.test(part) && Math.abs(b[1] - a[1]) < len(sub(b, a)) * 0.6)
      pad(name, add(mid, [0, -0.12 * k, 0]), 0.06 * k);
  });
  center = total ? mul(center, 1 / total) : f.pos[rig.hips];
  const onHands = !limbs.some((l) => l.kind === 'leg');
  for (const { kind, name, end } of limbs) {
    const before = contacts.length;
    const ankle = f.pos[end];
    if (kind === 'arm') {
      pad(name, add(mul(add(ankle, tailOf(rig, f, end)), 0.5), [0, -0.025 * k, 0]), 0.022 * k);
      if (onHands && rig.head[end][1] < 0.16 * k && contacts.length === before) airborne.push(name);
      continue;
    }
    const way = sub(rig.tail[end], rig.head[end]);
    const angle = Math.atan2(way[0], way[2]);
    const x = Math.sin(angle), z = Math.cos(angle);
    let high = -Infinity;
    for (const u of [-0.038, 0.038]) for (const v of [-0.048, 0.14]) {
      const offset: V3 = [(u * z + v * x) * k, -Math.max(0, rig.head[end][1]), (v * z - u * x) * k];
      const p = add(ankle, rotate(f.rot[end], offset));
      high = Math.max(high, p[1]);
      probe(name, p);
    }
    if (contacts.length === before) (high < floor ? below : airborne).push(name);
  }
  const edge = outline(contacts);
  return { center, contacts, hull: edge.map((p) => p.at), airborne, below, scale: k, floor, ...distribute(contacts, edge, center) };
}

/** 显式调整站姿。先放平所有脚，再钉住脚掌小步挪胯，只接受支撑改善的结果。 */
export function balanceStance(solver: Solver, start: PoseState, floor = 0, solids: readonly PropSolid[] = []): PoseState {
  const { rig } = solver;
  const legs = solver.limbs.filter((l) => l.kind === 'leg');
  if (!legs.length || solver.lockAll || solver.lockTorso || lockedBone(solver, rig.hips) || legs.some((l) => lockedBone(solver, l.upper))) return start;
  // 平台、台阶上的脚各找脚踝下方最近的表面，避免一律拉到地面。
  let state = plantFeet(solver, start, ([x, y, z]) => Math.max(floor, topUnder(solids, x, z, y) ?? floor));
  let f = forward(rig, state), b = balanceOf(solver, f, floor, solids);
  const feet = new Set(legs.map((l) => l.name));
  const pins = capturePins(solver, f, feet);
  for (let i = 0; i < 5 && b.margin !== null && b.margin < 0.025 * b.scale; i++) {
    const move = sub(average(b.hull), b.center);
    move[1] = 0;
    if (len(move) < 0.001 * b.scale) break;
    const delta = mul(move, Math.min(0.7, 0.06 * b.scale / len(move)));
    delta[1] = -0.25 * len(delta);
    const trial = dragBody(solver, state, add(f.pos[rig.hips], delta), pins);
    const next = forward(rig, trial), score = balanceOf(solver, next, floor, solids);
    if (score.margin === null || score.margin <= b.margin || score.airborne.length + score.below.length > b.airborne.length + b.below.length) break;
    state = trial;
    f = next;
    b = score;
  }
  return state;
}
