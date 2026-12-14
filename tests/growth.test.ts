import { describe, expect, it } from 'vitest';
import { worldTransforms } from '../src/geometry/figure';
import { buildFigure } from '../src/geometry/layout';
import { norm, sub } from '../src/geometry/vec';
import { attachParts, canAttach } from '../src/model/attach';
import { removeBlockAt, setSplitTorso } from '../src/model/blocks';
import { type SurfaceHit, branchNames, copyBranch, growAt } from '../src/model/growth';
import { setOverride, topMost } from '../src/model/overrides';
import { defaultSpec, normalizeSpec, parseSpecJson, serializeSpec } from '../src/model/spec';
import { buildSkeleton } from '../src/rig/skeleton';
import { castRay, compileField } from '../src/sdf/field';
import { runJob } from '../src/sdf/job';
import { useAnimeBody } from './animeBody';

useAnimeBody();

const hit: SurfaceHit = { host: 'Torso', point: [0.12, 1.28, 0.03], normal: [1, 0, 0] };
const base = (bodyStyle: 'anime' | 'mannequin' = 'mannequin') => normalizeSpec({ ...defaultSpec(), bodyStyle });

for (const style of ['anime', 'mannequin'] as const) describe(style, () => {
  it('沿表面法线长出一对手臂，根埋入体表，换父部件时保持位置', () => {
    const old = base(style);
    const { spec, names } = growAt(old, 'arm', hit, true)!;
    expect(old.blocks?.added?.length ?? 0).toBe(0);
    expect(names).toEqual(['Arm_101_L', 'Arm_101_R']);
    const fig = buildFigure(spec);
    const xf = worldTransforms(fig);
    const bones = buildSkeleton(fig).bones;
    expect(new Set(bones.map((b) => b.name)).size).toBe(bones.length);
    for (const [i, name] of names.entries()) {
      const sign = i ? -1 : 1;
      const root = xf.get(name)!;
      expect(root.pos[0]).toBeCloseTo(sign * (hit.point[0] - 0.022 * root.scale), 4);
      const arm = bones.find((b) => b.part === name && b.name.startsWith('UpperArm'))!;
      expect(norm(sub(arm.tail, arm.head))[0]).toBeCloseTo(sign, 3);
      expect(bones[bones.find((b) => b.part === name)!.parent].part).toBe('Torso');
    }
    const moved = attachParts(spec, [names[0]], names[1]);
    const next = buildFigure(moved.spec);
    expect(canAttach(next.parts, names[1], names[0])).toBe(false);
    expect(worldTransforms(next).get(names[0])!.pos[0]).toBeCloseTo(xf.get(names[0])!.pos[0], 4);
  });

  it.each(['head', 'leg', 'tail', 'wing', 'hand', 'calf'] as const)('新部件 %s 存档重载后仍在原处', (kind) => {
    const { spec, names } = growAt(base(style), kind, hit, true)!;
    expect(new Set(names).size).toBe(2);
    const restored = buildFigure(parseSpecJson(serializeSpec(spec)));
    const bones = buildSkeleton(restored).bones;
    expect(new Set(bones.map((b) => b.name)).size).toBe(bones.length);
    for (const name of names) {
      expect(restored.parts.find((p) => p.name === name)?.parent).toBe('Torso');
      expect(bones.some((b) => b.part === name)).toBe(true);
      if (kind === 'hand' || kind === 'calf') {
        const first = bones.find((b) => b.part === name)!;
        expect(first.name).toMatch(kind === 'hand' ? /^LowerArm/ : /^LowerLeg/);
        expect(bones[first.parent].part).toBe('Torso');
        expect(bones.some((b) => b.part === name && b.name.startsWith(kind === 'hand' ? 'Hand' : 'Foot'))).toBe(true);
      }
      expect(worldTransforms(restored).get(name)!.pos[1]).toBeCloseTo(1.28, 3);
      if (kind === 'head') expect(canAttach(restored.parts, name, name.replace('Head_', 'Neck_'))).toBe(false);
    }
  });
});

it('分开躯干以后可以长出带着头和手臂的胸腔', () => {
  const old = base('anime');
  expect(growAt(old, 'upper', hit)).toBeNull();
  const { spec, names } = growAt(setSplitTorso(old, true), 'upper', hit)!;
  expect(branchNames(buildFigure(spec), names[0])).toEqual(expect.arrayContaining(['Head_101', 'Arm_101_L']));
  const copy = copyBranch(spec, names[0], true)!;
  expect(branchNames(buildFigure(copy.spec), copy.names[0])).toEqual(expect.arrayContaining(['Head_201', 'Arm_201_R']));
});

it('复制和镜像带尾巴的手臂，删除原分支不留悬空的孩子', () => {
  const arm = growAt(base(), 'arm', hit)!;
  const tail = growAt(arm.spec, 'tail', { ...hit, host: arm.names[0], point: [0.35, 1.28, 0] })!;
  const fig = buildFigure(tail.spec);
  expect(branchNames(fig, arm.names[0])).toEqual([...arm.names, ...tail.names]);
  for (const mirror of [true, false]) {
    const copied = copyBranch(tail.spec, arm.names[0], mirror)!;
    const next = buildFigure(copied.spec);
    const [root, child] = branchNames(next, copied.names[0]);
    expect(root.endsWith(mirror ? '_R' : '_L')).toBe(true);
    expect(next.parts.find((p) => p.name === child)?.parent).toBe(root);
    const xf = worldTransforms(next);
    expect(xf.get(child)!.pos[0]).toBeCloseTo((mirror ? -1 : 1) * xf.get(tail.names[0])!.pos[0], 4);
    const removed = removeBlockAt(copied.spec, next, arm.names[0]);
    expect(removed.blocks?.added).toHaveLength(2);
    expect(branchNames(buildFigure(removed), root)).toEqual([root, child]);
  }
});

it('中线不重叠生成两份，不能在冻结角色、空处或非法方向生成', () => {
  const spec = base();
  expect(growAt(spec, 'tail', { ...hit, point: [0, 1, 0] }, true)!.names).toHaveLength(1);
  expect(growAt({ ...spec, wholeFreeze: { spec } }, 'leg', hit)).toBeNull();
  expect(growAt(spec, 'head', { ...hit, host: 'missing' })).toBeNull();
  expect(growAt(spec, 'head', { ...hit, normal: [0, 0, 0] })).toBeNull();
});

it('同类部件分开添加后互不依赖，子分支随目标平移并可改接', () => {
  const a = growAt(base(), 'tail', hit)!;
  const b = growAt(a.spec, 'tail', { ...hit, point: [0.08, 1.15, 0] })!;
  const c = growAt(b.spec, 'hand', { ...hit, host: b.names[0] })!;
  const clean = removeBlockAt(c.spec, buildFigure(c.spec), a.names[0]);
  const moved = setOverride(clean, b.names[0], { position: [0.1, 0, 0] });
  const at = worldTransforms(buildFigure(parseSpecJson(serializeSpec(moved))));
  expect(at.get(c.names[0])!.pos[0] - worldTransforms(buildFigure(clean)).get(c.names[0])!.pos[0]).toBeCloseTo(0.1 * buildFigure(clean).scale, 4);
  const toArm = attachParts(moved, c.names, 'Arm_01_L').spec;
  const left = removeBlockAt(toArm, buildFigure(toArm), b.names[0]);
  expect(buildFigure(left).parts.find((p) => p.name === c.names[0])?.parent).toBe('Arm_01_L');
});

it('长分支不能拖回自身下方，批量微调只改最上层', () => {
  const arm = buildFigure(base()).parts.find((p) => p.name === 'Arm_01_L')!;
  const parts = Array.from({ length: 40 }, (_, i) => ({ ...arm, name: String(i), parent: i ? String(i - 1) : undefined }));
  expect(canAttach(parts, '0', '39')).toBe(false);
  expect(topMost(['39', '0'], (name) => parts[Number(name)].parent)).toEqual(['0']);
});

it('手臂上的头连着脖子和眼睛一起复制，脖子上再长出的手也跟过去', () => {
  const arm = growAt(base(), 'arm', hit)!;
  const head = growAt(arm.spec, 'head', { ...hit, host: arm.names[0], point: [0.4, 1.3, 0] })!;
  const hand = growAt(head.spec, 'hand', { ...hit, host: 'Neck_201', point: [0.43, 1.3, 0] })!;
  const copy = copyBranch(hand.spec, arm.names[0], true)!;
  const fig = buildFigure(copy.spec);
  const children = branchNames(fig, copy.names[0]);
  expect(children).toEqual(expect.arrayContaining(['Head_501', 'Neck_501', 'Hand_601_R', 'Head_501_Eye_01_L', 'Head_501_Eye_01_R']));
  expect(fig.parts.find((p) => p.name === 'Hand_601_R')?.parent).toBe('Neck_501');
});

it.each(['arm', 'hand', 'calf'] as const)('在实测背面长出 %s，融合后身体连通并生成蒙皮', (kind) => {
  const old = base(kind === 'arm' ? 'mannequin' : 'anime');
  const figure = buildFigure(old);
  const field = compileField(figure, { blend: 0.02 });
  const z = castRay(field, [0, 1.28, -0.55], [0, 0, 1], 0.9) - 0.55;
  expect(z).toBeLessThan(0);
  const made = growAt(old, kind, { host: 'Torso', point: [0, 1.28, z], normal: [0, 0, -1] })!;
  const parts = buildFigure(made.spec).parts.filter((p) => p.material !== 'eye');
  const { mesh, skin } = runJob({ parts, voxel: 0.012, blend: 0.02, skin: true });
  expect(mesh.info.components).toBe(1);
  const bones = buildSkeleton({ parts, scale: 1 }).bones;
  expect(skin!.joints.some((joint, i) => bones[joint].part === made.names[0] && skin!.weights[i] > 0.5)).toBe(true);
});
