import { beforeAll, describe, expect, it } from 'vitest';
import { buildFigure } from '../src/geometry/layout';
import { buildPartGeometry } from '../src/geometry/partsMesh';
import { quatEuler } from '../src/geometry/vec';
import { clampShape, defaultSpec, normalizeSpec } from '../src/model/spec';
import { forward, poseMatrices, restState } from '../src/pose/rig';
import { makeSolver } from '../src/pose/solver';
import { buildSkeleton } from '../src/rig/skeleton';
import { castRay, compileField, fieldAt } from '../src/sdf/field';
import { VOXEL, fuseParts } from '../src/sdf/fuse';
import { compilePosedField } from '../src/sdf/posedField';
import { useAnimeBody } from './animeBody';

beforeAll(useAnimeBody);

it('解剖细节：旧存档默认关闭，新值存取和越界处理', () => {
  const spec = defaultSpec();
  const saved = JSON.parse(JSON.stringify(spec));
  delete saved.shape.anatomy;
  expect(normalizeSpec(saved).shape.anatomy).toBe(0);
  expect(buildFigure(normalizeSpec(saved))).toEqual(buildFigure(spec));
  saved.shape.anatomy = 0.57;
  expect(normalizeSpec(saved).shape.anatomy).toBe(0.57);
  expect(clampShape({ anatomy: -1 }).anatomy).toBe(0);
  expect(clampShape({ anatomy: 2 }).anatomy).toBe(1);
});

for (const bodyStyle of ['mannequin', 'anime'] as const) {
  describe(bodyStyle + ' 解剖细节', () => {
    function make(anatomy: number) {
      const spec = defaultSpec();
      spec.bodyStyle = bodyStyle;
      spec.shape.anatomy = anatomy;
      spec.pose = 'T';
      return spec;
    }

    it('腹部两侧逐渐隆起，中间有脐窝和背沟，左右变化一致', () => {
      // 二次元素体落地时整副身体下移，采样高度也要跟着躯干走。
      const root = buildFigure(make(0)).parts.find((p) => p.type === 'torso')!;
      const waist = root.pos[1] + (bodyStyle === 'anime' ? 1.035 : 1.115);
      const fields = [0, 0.5, 1].map((value) =>
        compileField({ parts: buildFigure(make(value)).parts, scale: 1 }, { blend: 0.02 }));
      const depth = (x: number, y: number, side = 1) => fields.map((f) =>
        0.3 - castRay(f, [x, y, side * 0.3], [0, 0, -side], 0.6));
      const [a, b, c] = depth(0.023, waist + 0.03);
      expect(b - a).toBeGreaterThan(0.001);
      expect(c - b).toBeGreaterThan(0.001);
      const [left, , right] = depth(-0.023, waist + 0.03);
      expect(Math.abs(right - left - (c - a))).toBeLessThan(0.0005);
      for (const [before, , after] of [depth(0, waist - 0.031), depth(0, waist + 0.08, -1)]) {
        expect(before - after).toBeGreaterThan(0.001);
      }
    });

    it('多臂多腿沿用骨架、手脚接口，复制的肢体都有细节，融合后连通', () => {
      const spec = make(0);
      Object.assign(spec.counts, { armPairs: 2, legs: 4 });
      spec.legLayout = 'abreast';
      spec.shape.thighs = 1.1;
      const base = buildFigure(spec);
      spec.shape.anatomy = 1;
      const figure = buildFigure(spec);
      expect(buildSkeleton(figure).bones).toEqual(buildSkeleton(base).bones);
      const limbs = figure.parts.filter((p) => p.type === 'arm' || p.type === 'leg');
      expect(limbs).toHaveLength(8);
      for (const p of limbs) {
        expect(p.prims.some((q) => 'anatomy' in q)).toBe(true);
        expect(p.grafts).toEqual(base.parts.find((q) => q.name === p.name)!.grafts);
      }
      const mesh = fuseParts(figure.parts.filter((p) => p.material !== 'eye'), { voxel: VOXEL.preview, blend: spec.blend });
      expect(mesh.info.components).toBe(1);
      expect(mesh.positions.every(Number.isFinite)).toBe(true);
    });

    it('分部件能生成，抬臂后上臂的起伏跟着骨骼转动', () => {
      const figure = { parts: buildFigure(make(1)).parts, scale: 1 };
      for (const type of ['arm', 'leg', 'torso']) {
        const geo = buildPartGeometry(figure.parts.find((p) => p.type === type)!, true);
        expect(geo.attributes.position.count).toBeGreaterThan(0);
        expect(geo.attributes.position.array.every(Number.isFinite)).toBe(true);
        geo.dispose();
      }
      const bones = buildSkeleton(figure).bones;
      const { rig } = makeSolver(bones);
      const index = rig.index.get('UpperArm_L')!;
      const state = restState(rig);
      state.local[index] = quatEuler(0, 0, Math.PI / 4);
      const matrices = poseMatrices(rig, forward(rig, state));
      const options = { blend: 0.02, minRadius: VOXEL.preview };
      const plain = compilePosedField({ parts: buildFigure(make(0)).parts, scale: 1 }, options, matrices);
      const detailed = compilePosedField(figure, options, matrices);
      const { head, tail } = bones[index];
      const [x, y, z] = head.map((v, i) => v + (tail[i] - v) * 0.58);
      const at = (k: number) => {
        const i = index * 12 + k * 3;
        return matrices[i] * x + matrices[i + 1] * y + matrices[i + 2] * (z + 0.04) + matrices[index * 12 + 9 + k];
      };
      const distance = (f: typeof plain) => fieldAt(f, at(0), at(1), at(2));
      expect(distance(plain) - distance(detailed)).toBeGreaterThan(0.002);
    });
  });
}
