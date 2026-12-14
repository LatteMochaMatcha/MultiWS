import { beforeAll, describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { buildFigure } from '../src/geometry/layout';
import { type V3, cross, len, mul, norm, quatBetween, quatEuler, sub } from '../src/geometry/vec';
import { defaultSpec, normalizeSpec } from '../src/model/spec';
import { forward, makeRig, poseMatrices, restState, setWorldRot } from '../src/pose/rig';
import { correctSkin, poseCorrections, reliefAt } from '../src/rig/poseCorrect';
import { buildSkeleton } from '../src/rig/skeleton';
import { fieldAt } from '../src/sdf/field';
import { compilePosedField, heldLegs } from '../src/sdf/posedField';
import { stagePosed } from '../src/sdf/posedFuse';
import { PosedMeshes } from '../src/view/posedMeshes';
import { useAnimeBody } from './animeBody';

beforeAll(useAnimeBody);

it('旧文件不改姿势，修正强度随存档保存并限幅', () => {
  expect(normalizeSpec({ version: 1 }).shape.poseCorrect).toBe(0);
  expect(normalizeSpec({ shape: { poseCorrect: 2 } }).shape.poseCorrect).toBe(1);
  expect(normalizeSpec({ shape: { poseCorrect: 0.62 } }).shape.poseCorrect).toBe(0.62);
});

for (const bodyStyle of ['mannequin', 'anime'] as const) describe(bodyStyle + ' 姿势修正', () => {
  function setup(armLayout: 'stack' | 'fan' = 'stack') {
    const spec = defaultSpec();
    spec.bodyStyle = bodyStyle;
    spec.shape.poseCorrect = 1;
    spec.counts.armPairs = 2;
    spec.armLayout = armLayout;
    const figure = buildFigure(spec);
    const skeleton = buildSkeleton(figure);
    const rig = makeRig(skeleton.bones);
    const state = restState(rig);
    const matrices = () => poseMatrices(rig, forward(rig, state));
    const corrections = () => poseCorrections(figure, skeleton, matrices());
    const bend = (name: string, toward: V3) => {
      const i = rig.index.get(name)!;
      state.local[i] = quatBetween(norm(sub(rig.tail[i], rig.head[i])), norm(toward));
    };
    return { figure, skeleton, rig, state, matrices, corrections, bend };
  }

  it('静止和整身旋转不修正，抬臂只影响自己的肩头，膝盖外凸内收', () => {
    const { rig, state, bend, corrections } = setup();
    expect(corrections()).toEqual([]);
    state.local[rig.hips] = quatEuler(0.8, -0.5, 1.3);
    expect(corrections()).toEqual([]);
    bend('UpperArm_L', [0.5, 0.9, 0]);
    expect(corrections().filter((c) => c.part.startsWith('Arm'))).toHaveLength(1);
    expect(corrections()[0].bones[0]).toBe(rig.index.get('UpperArm_L'));
    expect(corrections().some((c) => c.part === 'Torso')).toBe(true);
    bend('LowerLeg_R', [0, 0.2, -1]);
    const leg = corrections().find((c) => c.bones[1] === rig.index.get('LowerLeg_R'))!;
    expect(reliefAt(leg, ...leg.relief[0].center)).toBeGreaterThan(0.002);
    expect(reliefAt(leg, ...leg.relief[1].center)).toBeLessThan(0);
    expect(reliefAt(leg, 10, 10, 10)).toBe(0);
  });

  it('弯肘时蒙皮和重融合都有肌肉起伏，不带动相邻顶点，法线仍为单位向量', () => {
    const { figure, matrices, bend, corrections } = setup();
    bend('LowerArm_L', [0, 0.5, 1]);
    const [c] = corrections();
    const belly = c.relief[2].center;
    const positions = Float32Array.from([...belly, ...belly]);
    const original = positions.slice();
    const normals = Float32Array.of(0, 0, 1, 0, 0, 1);
    correctSkin([c], positions, normals, [c.bones[0], 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1, 0, 0, 0]);
    expect(positions[2] - original[2]).toBeGreaterThan(0.002);
    expect(positions.slice(3)).toEqual(original.slice(3));
    expect(Math.hypot(...normals.slice(0, 3))).toBeCloseTo(1, 6);
    const posed = (on: boolean) => compilePosedField({
      scale: figure.scale,
      parts: figure.parts.map((p) => p.name === c.part ? { ...p, poseCorrect: on ? p.poseCorrect : undefined } : { ...p, prims: [] }),
    }, { blend: 0.02, minRadius: 0.006 }, matrices());
    expect(fieldAt(posed(false), ...belly) - fieldAt(posed(true), ...belly)).toBeGreaterThan(0.002);
  });

  it('弯腰时腹部中间收、两边起，背侧拉平，反向转腰时两侧对换', () => {
    const { rig, state, corrections } = setup();
    const spine = rig.index.get('Spine')!;
    state.local[spine] = quatEuler(0.95, 0, 0);
    const waist = corrections().find((c) => c.part === 'Torso')!;
    const at = (i: number) => reliefAt(waist, ...waist.relief[i].center);
    expect(at(0)).toBeLessThan(-0.003);
    expect(at(1)).toBeGreaterThan(0.001);
    expect(at(2)).toBeLessThan(-0.001);
    const twist = (angle: number) => {
      state.local[spine] = quatEuler(0, angle, 0);
      const c = corrections().find((r) => r.part === 'Torso')!;
      return c.relief.map((r) => reliefAt(c, ...r.center));
    };
    const [l, r] = twist(0.9);
    const [l2, r2] = twist(-0.9);
    expect(l).toBeLessThan(-0.002);
    expect(r).toBeGreaterThan(0.002);
    expect(l2).toBeCloseTo(r, 7);
    expect(r2).toBeCloseTo(l, 7);
  });

  it('抬臂带动同侧肩胛和锁骨，落臂时恢复原来的躯干顶点', () => {
    const { rig, matrices, figure, bend, corrections } = setup();
    const rest = matrices();
    bend('UpperArm_L', [0.25, 0.97, 0]);
    const body = corrections().find((c) => c.part === 'Torso')!;
    const [old, blade, collar] = body.relief;
    expect(blade.center[1]).toBeGreaterThan(old.center[1]);
    expect(reliefAt(body, ...blade.center)).toBeGreaterThan(0.001);
    expect(reliefAt(body, ...collar.center)).toBeGreaterThan(0.001);
    expect(reliefAt(body, -blade.center[0], blade.center[1], blade.center[2])).toBeCloseTo(0, 7);
    const geometry = new BufferGeometry();
    const position = new BufferAttribute(Float32Array.from(blade.center), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new BufferAttribute(Float32Array.of(0, 0, -1), 3));
    const original = new MeshStandardMaterial();
    const preview = new Mesh(geometry, original);
    const live = new PosedMeshes([{ geometry, preview, unit: 1, joints: [rig.index.get('UpperChest')!, 0, 0, 0], weights: [1, 0, 0, 0], blend: 'dual' }], figure);
    live.apply(rest);
    live.apply(matrices(), true, true);
    expect(preview.material).not.toBe(original);
    expect(position.getZ(0)).toBeCloseTo(blade.center[2], 7);
    live.apply(matrices(), true);
    expect(preview.material).toBe(original);
    expect(position.getZ(0)).toBeLessThan(blade.center[2] - 0.001);
    live.apply(rest);
    expect(position.getZ(0)).toBeCloseTo(blade.center[2], 7);
    geometry.dispose();
    original.dispose();
  });

  it('扇形多臂共享躯干起伏上限，混合脊柱权重时不重复推挤，法线梯度连续', () => {
    const { skeleton, bend, corrections } = setup('fan');
    const arms = skeleton.bones.filter((b) => b.part.endsWith('_L') && b.name.startsWith('UpperArm'));
    expect(arms).toHaveLength(2);
    for (const arm of arms) bend(arm.name, [0.18, 1, 0]);
    const active = corrections();
    expect(active.filter((c) => c.part.startsWith('Arm'))).toHaveLength(2);
    const body = active.find((c) => c.part === 'Torso')!;
    expect(body.relief).toHaveLength(6);
    const [x, y, z] = body.relief[1].center;
    const g: V3 = [0, 0, 0];
    const h = reliefAt(body, x, y, z, g);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThan(body.limit!);
    const dx = 1e-6;
    expect(g[0]).toBeCloseTo((reliefAt(body, x + dx, y, z) - reliefAt(body, x - dx, y, z)) / (2 * dx), 5);
    const pos = Float32Array.of(x, y, z);
    const normal = Float32Array.of(0, 0, -1);
    correctSkin(active, pos, normal, [body.bones[0], body.bones[1], 0, 0], [0.35, 0.65, 0, 0]);
    expect(pos[2]).toBeCloseTo(z - h, 6);
    expect(Math.hypot(...normal)).toBeCloseTo(1, 6);
  });

  it('屈髋单独驱动臀部和大腿，膝盖伸直也有效，腿暂时保持原位时臀部仍读最终姿势', () => {
    const { figure, skeleton, matrices, corrections, bend } = setup();
    bend('UpperLeg_L', [0, -0.15, 1]);
    const active = corrections();
    const seat = active.find((c) => c.part === 'Torso')!;
    const thigh = active.find((c) => c.part === 'Leg_01_L')!;
    expect(active.some((c) => c.part === 'Leg_01_R')).toBe(false);
    const peak = seat.relief[0].center;
    expect(reliefAt(seat, ...peak)).toBeGreaterThan(0.005);
    expect(reliefAt(thigh, ...thigh.relief[0].center)).toBeLessThan(-0.002);
    const pose = matrices();
    const held = heldLegs(figure, pose);
    if (bodyStyle === 'anime') {
      expect(held).not.toBeNull();
      const during = poseCorrections(figure, skeleton, held!.matrices, undefined, pose);
      expect(during.map((c) => c.part)).toEqual(['Torso']);
      expect(reliefAt(during[0], ...peak)).toBeCloseTo(reliefAt(seat, ...peak), 7);
    }
    const unitPose = pose.slice();
    for (let i = 9; i < pose.length; i += 12) for (let k = 0; k < 3; k++) unitPose[i + k] /= figure.scale;
    const point = mul(peak, 1 / figure.scale);
    const field = (on: boolean) => stagePosed(figure.parts.map((p) => on ? p : { ...p, poseCorrect: undefined }),
      { voxel: 0.006, blend: 0.02, pose: unitPose }).field;
    expect(fieldAt(field(false), ...point) - fieldAt(field(true), ...point)).toBeGreaterThan(0.001);
  });

  it('手心朝下靠近地面时前臂收紧，手腕接缝不动，抬离地面后解除', () => {
    const { rig, state, bend, corrections } = setup();
    bend('LowerArm_L', [0, -1, 0]);
    const hand = rig.index.get('Hand_L')!;
    const root = (finger: string) => sub(rig.head[rig.index.get(finger + '1_L')!], rig.head[hand]);
    const palm = norm(cross(root('Little'), root('Index')));
    setWorldRot(rig, state, forward(rig, state), hand, quatBetween(palm, [0, -1, 0]));
    const arm = () => corrections().find((c) => c.part === 'Arm_01_L')!;
    const air = arm().relief.length;
    state.root[1] = 0.022 - forward(rig, state).pos[hand][1];
    const touching = arm();
    expect(touching.relief).toHaveLength(air + 1);
    expect(reliefAt(touching, ...forward(rig, state).pos[hand])).toBe(0);
    state.root[1] += 0.2;
    expect(arm().relief).toHaveLength(air);
  });

  it('只动前臂时也更新上臂，反复拖动不累积，伸直能复原', () => {
    const { figure, matrices, rig, state, bend, corrections } = setup();
    const rest = matrices();
    bend('LowerArm_L', [0, 0.5, 1]);
    const [c] = corrections();
    const start = mul(c.relief[2].center, 1 / figure.scale);
    const geometry = new BufferGeometry();
    const position = new BufferAttribute(Float32Array.from(start), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new BufferAttribute(Float32Array.of(0, 0, 1), 3));
    const live = new PosedMeshes([{ geometry, unit: figure.scale, joints: [c.bones[0], 0, 0, 0], weights: [1, 0, 0, 0], blend: 'dual' }], figure);
    live.apply(rest);
    live.apply(matrices(), true);
    const raised = position.getZ(0);
    expect(raised).toBeGreaterThan(start[2] + 0.002);
    state.local[rig.index.get('Hand_R')!] = quatEuler(0, 0, 0.1);
    live.apply(matrices());
    expect(position.getZ(0)).toBeCloseTo(raised, 7);
    live.apply(rest);
    expect(len(sub([position.getX(0), position.getY(0), position.getZ(0)], start))).toBeLessThan(1e-6);
    geometry.dispose();
  });
});
