import { expect, it } from 'vitest';
import { buildFigure } from '../src/geometry/layout';
import { add, len, mul, norm, quatBetween, quatEuler, rotate, sub } from '../src/geometry/vec';
import { defaultSpec, normalizeSpec } from '../src/model/spec';
import { angles, copyLimb, DetailSettings, detailHandles, finishDetail, limbLocks, limbOwners, pivotFoot, pivotOffset, setAngle, visibleDetail } from '../src/pose/detail';
import { guardPosing } from '../src/pose/guard';
import { buildHandles } from '../src/pose/handles';
import { mirrorQuat } from '../src/pose/posing';
import { forward, poseMatrices, restState } from '../src/pose/rig';
import { capturePins, dragAim, reachOnly } from '../src/pose/solve';
import { makeSolver, posingOf, stateOf } from '../src/pose/solver';
import { correctSkin, poseCorrections, twistPoint } from '../src/rig/poseCorrect';
import { buildSkeleton } from '../src/rig/skeleton';

function setup(torsos = 1) {
  const spec = defaultSpec();
  spec.bodyStyle = 'mannequin';
  spec.shape.poseCorrect = 1;
  spec.counts.armPairs = 2;
  spec.counts.torsos = torsos;
  const figure = buildFigure(spec), skeleton = buildSkeleton(figure);
  const solver = makeSolver(skeleton.bones);
  const d = new DetailSettings();
  const { rig } = solver;
  const start = restState(rig);
  const pick = (id: string) => detailHandles(solver, d).find(h => h.id === id)!;
  return { spec, figure, skeleton, solver, d, rig, start, pick };
}

it('简易保持旧控制点，多躯干各节独立旋转，存档读回局部角度', () => {
  const { solver, d, start, pick, rig, spec } = setup(2);
  expect(detailHandles(solver, d)).toEqual(buildHandles(solver));
  d.mode = 'fine';
  const spines = detailHandles(solver, d).filter(h => /^Spine/.test(h.id));
  expect(spines.length).toBeGreaterThanOrEqual(2);
  const h = spines[0];
  const next = setAngle(solver, start, h, 2, 17.5);
  expect(next.local[spines[1].turn]).toEqual(start.local[spines[1].turn]);
  const read = stateOf(solver, posingOf(solver, next, spec.posing));
  expect(angles(solver, read, h)[2]).toBeCloseTo(17.5, 2);
  expect(pick('Shoulder_L').turn).toBe(rig.index.get('Shoulder_L'));
  d.focus = true;
  expect(visibleDetail(solver, d, h, spines[1])).toBe(false);
});

it('每节手指单独弯曲，后两节限轴和限角，锁骨不超限', () => {
  const { solver, d, start, pick } = setup();
  d.mode = 'fine';
  const h = pick('Index2_L');
  const next = setAngle(solver, start, h, 0, 160);
  expect(angles(solver, next, h)).toHaveLength(1);
  expect(angles(solver, next, h)[0]).toBeCloseTo(125);
  expect(next.local[pick('Index1_L').turn]).toEqual([0, 0, 0, 1]);
  const collar = pick('Shoulder_L');
  expect(angles(solver, setAngle(solver, start, collar, 0, 90), collar)[0]).toBeCloseTo(30);
});

it('FK 拖动只改这一节，切回 IK 不改姿势，聚焦按同一只手分组', () => {
  const { solver, d, start, pick } = setup();
  d.mode = 'pro';
  expect(pick('Hand_L').kind).toBe('reach');
  d.fk.add('Hand_L');
  const h = pick('LowerArm_L');
  expect(h.kind).toBe('aim');
  const next = dragAim(solver, start, h.links, { bone: h.anchor, rest: h.rest }, add(h.rest, [0, 0.1, 0.1]), []);
  expect(next.local.filter((q, j) => q.some((v, i) => Math.abs(v - start.local[j][i]) > 1e-7))).toEqual([next.local[h.turn]]);
  d.focus = true;
  expect(visibleDetail(solver, d, h, pick('Index2_L'))).toBe(true);
  expect(visibleDetail(solver, d, h, pick('Hand_R'))).toBe(false);
  d.fk.clear();
  expect(pick('LowerArm_L').kind).toBe('bend');
});

for (const pivot of ['heel', 'ball'] as const) it(pivot + ' 支点在可达范围保持原位', () => {
  const { solver, rig, d, start, pick } = setup();
  d.mode = 'fine';
  const h = pick('Foot_L'), i = limbOwners(solver)[h.turn];
  const bent = reachOnly(solver, start, i, add(rig.head[h.turn], [0, 0.16, 0.08]));
  const next = pivotFoot(solver, bent, setAngle(solver, bent, h, 0, 15), i, pivot);
  const at = (s: typeof start) => {
    const f = forward(rig, s);
    return add(f.pos[h.turn], rotate(f.rot[h.turn], pivotOffset(solver, h.turn, pivot)));
  };
  expect(len(sub(at(bent), at(next)))).toBeLessThan(1e-5);
  expect(next.root).toEqual(bent.root);
  d.pivot.set(h.id, pivot);
  expect(finishDetail(solver, d, start, bent, h, true)).toEqual(bent);
  let current = start;
  for (let k = 1; k <= 3; k++) {
    const value = angles(solver, current, h, d)[0] + 1;
    current = finishDetail(solver, d, current, setAngle(solver, current, h, 0, value, d), h);
    expect(angles(solver, current, h, d)[0]).toBeCloseTo(k, 5);
  }
});

it('多目标镜像、偏移和同步不累计，单条肢体锁能挡住拖动、复制、套姿势并保存', () => {
  const { solver, d, start, pick, spec, rig } = setup();
  d.mode = 'pro';
  const h = pick('UpperArm_L'), i = limbOwners(solver)[h.turn];
  const other = solver.limbs.find(l => l.kind === 'arm' && l.side === 1 && l.pair > 0)!;
  const links = new Map([['Hand_R', { mirror: true, offset: 0 }], [other.name, { mirror: false, offset: 15 }]]);
  const a = setAngle(solver, start, h, 2, 20);
  const b = copyLimb(solver, a, i, links);
  const right = pick('UpperArm_R');
  const q = mirrorQuat(a.local[h.turn]);
  b.local[right.turn].forEach((x, k) => expect(x).toBeCloseTo(q[k], 5));
  expect(b.local[other.upper]).not.toEqual(a.local[h.turn]);
  d.sync.add('Hand_L');
  d.targets.set('Hand_L', links);
  expect(finishDetail(solver, d, start, b, h)).toEqual(b);
  const saved = normalizeSpec({ ...spec, limbLocks: ['Hand_R', 'Hand_R', 'wrong'] });
  expect(saved.limbLocks).toEqual(['Hand_R']);
  solver.lockedBones = limbLocks(solver, saved.limbLocks);
  expect(pick('Index2_R')).toBeUndefined();
  expect(pick('Hand_L')).toBeDefined();
  expect(capturePins(solver, forward(rig, start), new Set(['Hand_R']))).toHaveLength(0);
  expect(copyLimb(solver, a, i, links).local[right.turn]).toEqual(start.local[right.turn]);
  const guard = guardPosing(solver, spec.posing, posingOf(solver, b, spec.posing), new Set())!;
  expect(stateOf(solver, guard.posing).local[right.turn][3]).toBeCloseTo(1);
});

it('扭转辅助骨只影响本骨段内部，反向取样可还原，端点保持不动', () => {
  const { figure, skeleton, solver, start, rig } = setup();
  const arm = solver.limbs.find(l => l.name === 'Hand_L')!;
  const axis = norm(sub(rig.tail[arm.lower], rig.head[arm.lower]));
  const [x, y, z] = mul(axis, Math.sin(0.6));
  start.local[arm.end] = [x, y, z, Math.cos(0.6)];
  const corrections = poseCorrections(figure, skeleton, poseMatrices(rig, forward(rig, start)));
  const t = corrections.flatMap(c => c.twists ?? []).find(b => b.parent === arm.lower)!;
  expect(t.angle).toBeCloseTo(0.54);
  const p = add(add(t.head, mul(t.axis, t.length / 2)), [0, 0, 0.02]);
  const q = twistPoint(t, p, 1);
  expect(len(sub(p, q))).toBeGreaterThan(0.002);
  const pos = new Float32Array([...p, ...p]);
  correctSkin(corrections, pos, new Float32Array([0, 0, 1, 0, 0, 1]), [arm.lower, 0, 0, 0, rig.hips, 0, 0, 0], [1, 0, 0, 0, 1, 0, 0, 0]);
  q.forEach((x, k) => expect(pos[k]).toBeCloseTo(x, 5));
  p.forEach((x, k) => expect(pos[k + 3]).toBeCloseTo(x, 5));
  expect(len(sub(twistPoint(t, q, -1), p))).toBeLessThan(1e-7);
  expect(twistPoint(t, t.head, 1)).toEqual(t.head);
  start.local[arm.end] = quatEuler(0, 0, 0);
  expect(poseCorrections(figure, skeleton, poseMatrices(rig, forward(rig, start)))).toEqual([]);
  start.local[arm.lower] = [x, y, z, Math.cos(0.6)];
  const own = poseCorrections(figure, skeleton, poseMatrices(rig, forward(rig, start))).flatMap(c => c.twists ?? []);
  expect(own.find(b => b.parent === arm.lower)?.angle).toBeCloseTo(-0.384);
});

it('水平前伸带动肩胛，侧抬腿带动同侧臀部', () => {
  const { figure, skeleton, solver, rig } = setup();
  for (const name of ['Hand_L', 'Foot_L']) {
    const state = restState(rig);
    const l = solver.limbs.find(a => a.name === name)!;
    const v = norm(sub(rig.tail[l.upper], rig.head[l.upper]));
    state.local[l.upper] = quatBetween(v, l.kind === 'arm' ? [0, 0, 1] : [1, 0, 0]);
    const torso = poseCorrections(figure, skeleton, poseMatrices(rig, forward(rig, state))).find(c => c.part === 'Torso');
    expect(torso?.relief.some(r => r.amount > 0 && r.center[0] > 0)).toBe(true);
  }
});
