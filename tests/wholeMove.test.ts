import { expect, it } from 'vitest';
import { type V3 } from '../src/geometry/vec';
import { linkPoint, linkRot, withCarry } from '../src/model/links';
import { len, quatEuler, sub } from '../src/geometry/vec';
import { buildFigure } from '../src/geometry/layout';
import { defaultSpec, normalizeSpec, serializeSpec } from '../src/model/spec';
import { forward, restState, setWorldRot, tiltQuat } from '../src/pose/rig';
import { makeSolver, posingOf, stateOf } from '../src/pose/solver';
import { buildSkeleton } from '../src/rig/skeleton';
import { makeProp } from '../src/model/props';
import { clampPlace } from '../src/model/scene';
import { followPlace, linkTo, rideLink } from '../src/scene/follow';
import { changePlacement, moveAnchors, placementNumber, turnWhole, wholeMove } from '../src/scene/wholeMove';

const origin = { x: 0, y: 0.5, z: 0, yaw: 0 };
const right: V3 = [1, 0, 0], up: V3 = [0, 1, 0];

it('输入厘米和角度，支持负数、越界、回零，反复微调没有尾数', () => {
  const a = changePlacement({ place: origin }, 'move', 'z', -12.3);
  expect(a.place.z).toBe(-0.123);
  expect(placementNumber(a, 'move', 'z')).toBe(-12.3);
  expect(changePlacement(a, 'move', 'x', 4000).place.x).toBe(20);
  expect(changePlacement(a, 'move', 'y', NaN)).toBe(a);
  let b = changePlacement(a, 'rotate', 'z', 17.7);
  expect(b.tilt?.z).toBe(17.7);
  for (let i = 0; i < 10; i++) b = changePlacement(b, 'rotate', 'z', placementNumber(b, 'rotate', 'z') + 0.1);
  expect(b.tilt?.z).toBe(18.7);
  expect(changePlacement(b, 'rotate', 'z', 0).tilt).toBeUndefined();
  expect(changePlacement(b, 'rotate', 'y', 360.4).place.yaw).toBe(0.4);
});

it('旋转从按下时的角度计算，按住 Shift 吸附到 15 度', () => {
  const start = { place: { ...origin, yaw: 175 }, tilt: { x: 20, z: 5 } };
  expect(turnWhole(start, 'y', 20, 0, false).place.yaw).toBe(-175);
  expect(turnWhole(start, 'x', 50, 22, true).tilt).toEqual({ x: 30, z: 5 });
  expect(turnWhole(start, 'z', -50, 0, false).tilt).toEqual({ x: 20, z: 30 });
});

it('多肢体绕当前胯部刚性转动，姿势反复保存不叠加倾角', () => {
  const spec = defaultSpec();
  spec.counts.armPairs = 2;
  const bones = buildSkeleton(buildFigure(spec)).bones;
  const plain = makeSolver(bones);
  const pose = restState(plain.rig);
  pose.root = [0.13, -0.25, 0.07];
  pose.local[plain.limbs[0].upper] = quatEuler(0.5, 0.6, -0.7);
  const posing = posingOf(plain, pose);
  const saved = normalizeSpec(JSON.parse(serializeSpec({ ...spec, posing, poseTilt: { x: -32.8, z: 15.5 } })));
  expect(saved.poseTilt).toEqual({ x: -32.8, z: 15.5 });
  const tilted = makeSolver(bones, saved.poseTilt);
  const s = stateOf(tilted, posing);
  const a = forward(plain.rig, s), b = forward(tilted.rig, s);
  const hip = plain.rig.hips;
  expect(a.pos[hip]).toEqual(b.pos[hip]);
  expect(len(sub(a.pos[plain.limbs[0].end], b.pos[plain.limbs[0].end]))).toBeGreaterThan(0.01);
  for (const j of plain.limbs.map(l => l.end)) {
    for (const k of [hip, ...plain.limbs.map(l => l.end)]) {
      expect(len(sub(a.pos[j], a.pos[k]))).toBeCloseTo(len(sub(b.pos[j], b.pos[k])), 8);
    }
  }
  setWorldRot(tilted.rig, s, b, hip, b.rot[hip]);
  expect(posingOf(tilted, s)).toEqual(posingOf(plain, stateOf(plain, posing)));
});

it('固定道具上的连接随角色一起转，保留手脚相对朝向', () => {
  const prop = makeProp([], 'box', { x: 0, z: 0, yaw: 0 });
  const end = { ...origin, yaw: 90 };
  const hand = linkTo(prop, 'Hand_L', [1, 1.5, 0], undefined, [0, 0, 0, 1]);
  const links = moveAnchors([rideLink(prop, origin), hand], [prop], origin, end, undefined, { x: 0, z: 90 }, [0, 1, 0]);
  expect(followPlace(end, links, [prop]).yaw).toBe(90);
  expect(len(sub(linkPoint(prop, links[1]), [0, 2.5, 0]))).toBeLessThan(0.001);
  const rot = linkRot(prop, links[1])!;
  expect(rot[0]).toBeCloseTo(0.5, 4);
  expect(rot[2]).toBeCloseTo(0.5, 4);
  expect(tiltQuat()[3]).toBe(1);
});

it('以按下时为准，沿画面拖动，来回移动没有累计漂移', () => {
  const at = wholeMove(origin, right, up, 0.01, 'free');
  expect(at(30, -20)).toEqual({ ...origin, x: 0.3, y: 0.7 });
  expect(at(-8, 6)).toEqual({ ...origin, x: -0.08, y: 0.44 });
  expect(at(0, 0)).toEqual(origin);
});

it('角色有朝向时沿场景坐标挪，朝向保持不变', () => {
  const start = { ...origin, yaw: 90 };
  expect(wholeMove(start, right, up, 0.01, 'free')(30, -20)).toEqual({ ...start, z: -0.3, y: 0.7 });
  expect(wholeMove(start, right, up, 0.01, 'z')(30, -20)).toEqual({ ...start, z: -0.3 });
});

it('单轴只动一维，正对轴时可以上下拖，移出场景时遵守原有范围', () => {
  const move = (axis: 'x' | 'y' | 'z') => wholeMove(origin, right, up, 0.01, axis);
  expect(move('x')(18, 25)).toEqual({ ...origin, x: 0.18 });
  expect(move('y')(18, 25)).toEqual({ ...origin, y: 0.25 });
  expect(move('z')(18, 25)).toEqual({ ...origin, z: -0.25 });
  expect(move('x')(1e5, 0)).toEqual(clampPlace({ ...origin, x: 1000 }));
});

it('身体和手脚连接随角色平移，固定道具不拉回关节，旧连接保留给撤销', () => {
  const prop = makeProp([], 'box', { x: 0.2, z: -0.1, yaw: 30 });
  const end = { ...origin, x: 0.2, y: 0.6, z: -0.35 };
  const hand = linkTo(prop, 'Hand_L', [0.3, 1, 0.2], undefined, [0, 0, 0, 1]);
  const before = linkPoint(prop, hand);
  const links = moveAnchors([rideLink(prop, origin), hand], [prop], origin, end);
  const place = followPlace(end, links, [prop]);
  expect(place.x).toBeCloseTo(end.x, 3);
  expect(place.z).toBeCloseTo(end.z, 3);
  expect(place.y).toBeCloseTo(end.y, 3);
  const after = linkPoint(prop, links[1]);
  [0.2, 0.1, -0.35].forEach((d, i) => expect(after[i] - before[i]).toBeCloseTo(d, 3));
  expect(links[1].rot).toEqual(hand.rot);
  expect(linkPoint(prop, hand)).toEqual(before);
});

it('双手拿着同一件道具时不重复平移副手锚点', () => {
  const prop = makeProp([], 'pole', origin);
  const main = withCarry(linkTo(prop, 'Hand_L', [0, 1, 0], undefined, [0, 0, 0, 1]), true);
  const other = linkTo(prop, 'Hand_R', [0, 1.3, 0]);
  expect(moveAnchors([main, other], [prop], origin, { ...origin, x: 0.2 })).toEqual([main, other]);
});
