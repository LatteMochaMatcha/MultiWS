import { describe, expect, it } from 'vitest';
import { buildFigure } from '../src/geometry/layout';
import { type V3, add, len, quatEuler, sub } from '../src/geometry/vec';
import { makeProp } from '../src/model/props';
import { placeY } from '../src/model/scene';
import { defaultSpec } from '../src/model/spec';
import { prepareAvoidance } from '../src/pose/avoid';
import { emptyPosing } from '../src/pose/posing';
import { cloneState, forward, restState } from '../src/pose/rig';
import { makeSolver, stateOf } from '../src/pose/solver';
import { balanceOf, balanceStance } from '../src/pose/support';
import { buildSkeleton } from '../src/rig/skeleton';
import { type Capsule } from '../src/scene/interact';
import { solvePropAction } from '../src/scene/propActions';
import { propSolid } from '../src/scene/propTouch';

const make = (legs = 2, armPairs = 1) => {
  const base = defaultSpec();
  return makeSolver(buildSkeleton(buildFigure({ ...base, pose: 'T', counts: { ...base.counts, legs, armPairs } })).bones);
};
const origin = { x: 0, z: 0, yaw: 0 };

describe('静态重心和支撑', () => {
  it.each([2, 4, 6])('%i 条腿落地，承重相加为一', (n) => {
    const s = make(n), f = forward(s.rig, restState(s.rig));
    const b = balanceOf(s, f);
    expect(b.airborne).toEqual([]);
    expect(b.hull.length).toBeGreaterThanOrEqual(4);
    expect(b.margin).toBeGreaterThan(0);
    expect(b.loads).toHaveLength(n);
    expect(b.loads.reduce((v, l) => v + l.share, 0)).toBeCloseTo(1);
    expect(b.loads.every((l) => l.share > 0)).toBe(true);
  });

  it('抬一条腿只剩另一脚承重，腾空和陷地都不冒充支撑', () => {
    const s = make(), state = restState(s.rig);
    const l = s.limbs.find((l) => l.kind === 'leg')!;
    state.local[l.upper] = quatEuler(1.3, 0, 0);
    const b = balanceOf(s, forward(s.rig, state));
    expect(b.airborne).toEqual([l.name]);
    expect(b.margin).toBeLessThan(0);
    expect(b.loads).toEqual([]);
    const f = forward(s.rig, restState(s.rig));
    expect(balanceOf(s, f, -0.6).margin).toBeNull();
    expect(balanceOf(s, f, 0.1).below).toHaveLength(2);
  });

  it('调整时钉住脚，躯干和腿锁定时不改', () => {
    const s = make(), state = restState(s.rig);
    for (const l of s.limbs) if (l.kind === 'leg') state.local[l.upper] = quatEuler(-0.2, 0, 0);
    const before = forward(s.rig, state);
    const after = forward(s.rig, balanceStance(s, state));
    expect(balanceOf(s, after).margin).toBeGreaterThan(0);
    for (const l of s.limbs) if (l.kind === 'leg') expect(after.pos[l.end][2]).toBeCloseTo(before.pos[l.end][2], 2);
    expect(balanceStance({ ...s, locked: new Set(['legs']) }, state)).toBe(state);
    expect(balanceStance({ ...s, lockTorso: true }, state)).toBe(state);
    expect(balanceStance({ ...s, lockAll: true }, state)).toBe(state);
  });

  it('平台上的脚仍踩在平台上，另一只脚踩地', () => {
    const s = make(), state = restState(s.rig);
    const l = s.limbs.find((l) => l.name === 'Foot_L')!;
    state.local[l.upper] = quatEuler(-0.8, 0, 0);
    const at = forward(s.rig, state).pos[l.end];
    const box = makeProp([], 'box', origin);
    box.pos = [at[0], 0, at[2]];
    box.size = [0.2, 0.14, 0.35];
    const solids = [propSolid(box)];
    const f = forward(s.rig, balanceStance(s, state, 0, solids));
    const b = balanceOf(s, f, 0, solids);
    expect(b.airborne).toEqual([]);
    expect(b.contacts.find((p) => p.name === l.name)?.at[1]).toBeCloseTo(0.14, 3);
    expect(b.contacts.find((p) => p.name === 'Foot_R')?.at[1]).toBeCloseTo(0, 3);
  });

  it.each(['sit', 'lie'] as const)('%s 后在道具表面检测到胯部支撑', (action) => {
    const s = make();
    const prop = makeProp([], 'box', origin);
    prop.pos = [0, 0.22, 0];
    prop.size = [1, 0.44, 2.4];
    const got = solvePropAction(action, { solver: s, posing: emptyPosing(), place: origin, prop, props: [prop] });
    if ('error' in got) throw Error(got.error);
    const f = forward(s.rig, stateOf(s, got.posing));
    const b = balanceOf(s, f, -placeY(got.place), [propSolid(prop, got.place)]);
    expect(b.contacts.some((p) => p.name === 'Hips')).toBe(true);
    if (action === 'sit') {
      expect(b.airborne).toHaveLength(2);
      expect(b.contacts.some((p) => p.name.startsWith('UpperLeg'))).toBe(true);
    }
    expect(b.margin).toBeGreaterThan(0);
  });
});

describe('按下时记录重叠，拖动时避让', () => {
  it('多臂相撞优先移动空闲手臂，固定时保持原来的重叠', () => {
    const s = make(2, 3), state = restState(s.rig);
    const arms = s.limbs.filter((l) => l.kind === 'arm' && l.side === 1);
    const [a, b] = arms, f = forward(s.rig, state);
    const wanted = cloneState(state);
    const dir = Math.sign(f.pos[b.end][1] - f.pos[a.end][1]);
    wanted.local[a.upper] = quatEuler(0, 0, dir * 0.45);
    const held = new Set(s.limbs.filter((l) => l !== a && l !== b).map((l) => l.name));
    const avoid = prepareAvoidance(s, f, held);
    const out = avoid(wanted, a.end);
    expect(out.local[a.upper]).toEqual(wanted.local[a.upper]);
    expect(out.local[b.upper]).not.toEqual(wanted.local[b.upper]);
    expect(avoid(wanted, a.end)).toEqual(out);
    expect(prepareAvoidance(s, forward(s.rig, wanted), held)(wanted, a.end)).toBe(wanted);
    held.add(b.name);
    expect(prepareAvoidance(s, f, held)(wanted, a.end, true)).toBe(wanted);
  });

  it('另一角色挡在手前时减小侵入量，锁定和冻结生效', () => {
    const s = make(), start = restState(s.rig), wanted = cloneState(start);
    const a = s.limbs.find((l) => l.name === 'Hand_L')!;
    wanted.local[a.upper] = quatEuler(0, 0.6, 0);
    const f = forward(s.rig, start), p = forward(s.rig, wanted).pos[a.end];
    const point: V3 = add(p, [0, 0.01, 0]);
    const other: Capsule = { a: point, b: point, r: 0.08, part: 'head', bone: 'Head' };
    const run = (solver: typeof s) => prepareAvoidance(solver, f, new Set(), [other])(wanted, a.end);
    expect(len(sub(forward(s.rig, run(s)).pos[a.end], point))).toBeGreaterThan(0.06);
    expect(run({ ...s, lockAll: true })).toBe(wanted);
    expect(run({ ...s, locked: new Set(['armL']) })).toBe(wanted);
  });
});
