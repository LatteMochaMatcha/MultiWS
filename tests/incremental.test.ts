import { describe, expect, it } from 'vitest';
import { buildFigure } from '../src/geometry/layout';
import { quatEuler } from '../src/geometry/vec';
import { defaultSpec } from '../src/model/spec';
import { forward, makeRig, poseMatrices, restState } from '../src/pose/rig';
import { buildSkeleton } from '../src/rig/skeleton';
import { BlockCache } from '../src/sdf/incremental';
import { type FuseJob, runJob, stageJob } from '../src/sdf/job';
import { fuseSpread } from '../src/sdf/parallel';
import { blocksToEvaluate, evaluateBlocks, planBlocks } from '../src/sdf/surfaceNets';
import { useAnimeBody } from './animeBody';

function make(anime = false): FuseJob {
  const spec = defaultSpec();
  if (anime) {
    useAnimeBody();
    spec.bodyStyle = 'anime';
  }
  spec.counts.heads = 2;
  return { parts: buildFigure(spec).parts.filter((p) => p.material !== 'eye'), voxel: 0.02, blend: 0.02 };
}

function sample(cache: BlockCache, job: FuseJob) {
  const staged = stageJob(job);
  const plan = planBlocks(staged.field, job.voxel);
  const blocks = blocksToEvaluate(plan);
  const { missing, finish } = cache.prepare(staged.field, plan, blocks)!;
  const save = () => finish([evaluateBlocks(staged.field, plan, missing)]);
  return { staged, missing: missing.length, total: blocks.length, save };
}

for (const anime of [false, true]) describe(anime ? '二次元素体增量融合' : '白模增量融合', () => {
  it('抬臂后继续弯肘，改过的姿势和关节轮廓逐点等于完整重算', () => {
    const job = make(anime);
    const spec = defaultSpec();
    spec.bodyStyle = anime ? 'anime' : 'mannequin';
    spec.shape.poseCorrect = 0.7;
    job.parts = buildFigure(spec).parts.filter((p) => p.material !== 'eye');
    const rig = makeRig(buildSkeleton({ parts: job.parts, scale: 1 }).bones);
    const state = restState(rig);
    const cache = new BlockCache();
    const moved = (elbow: number, shoulder: number) => {
      state.local[rig.index.get('UpperArm_L')!] = quatEuler(0, 0, shoulder);
      state.local[rig.index.get('LowerArm_L')!] = quatEuler(0, -elbow, 0);
      return { ...job, pose: poseMatrices(rig, forward(rig, state)) };
    };
    if (anime) {
      // 这一对动作会改变后方的采样起点，小块在空间上不再对齐。
      sample(cache, moved(0.5, 0.7)).save();
      const shifted = sample(cache, moved(0.86, 0.76));
      expect(shifted.missing).toBe(shifted.total);
    }
    // 另一只手向后伸，固定后方边界，再只动左臂。
    state.local[rig.index.get('UpperArm_R')!] = quatEuler(0, -0.95, 0);
    sample(cache, moved(0.5, 0.7)).save();
    const next = moved(0.86, 0.76);
    const check = sample(cache, next);
    expect(check.missing).toBeGreaterThan(0);
    expect(check.missing).toBeLessThan(check.total);
    const actual = check.staged.finish(check.save()).mesh;
    const expected = runJob(next).mesh;
    expect(actual.positions).toEqual(expected.positions);
    expect(actual.normals).toEqual(expected.normals);
    expect(actual.triangles).toEqual(expected.triangles);
    expect(sample(cache, next).missing).toBe(0);
    const cold = sample(cache, job);
    expect(cold.missing).toBe(cold.total);
  });

  it('两头之间的圆角改变，远处小块照抄，结果逐点等于完整重算', () => {
    const job = make(anime);
    const cache = new BlockCache();
    runJob(job, cache);
    expect(sample(cache, job).missing).toBe(0);
    const heads = job.parts.filter((p) => p.headContact);
    expect(heads).toHaveLength(2);
    for (const head of heads) head.headContact = { ...head.headContact!, contour: 85 };
    const next = sample(cache, job);
    expect(next.missing).toBeGreaterThan(0);
    expect(next.missing).toBeLessThan(next.total);
    const actual = next.staged.finish(next.save()).mesh;
    const expected = runJob(job).mesh;
    expect(actual.positions).toEqual(expected.positions);
    expect(actual.normals).toEqual(expected.normals);
    expect(actual.triangles).toEqual(expected.triangles);
    expect(actual.quads).toEqual(expected.quads);
  });
});

it('二次元素体先把腿和胯一起融合，屈髋角度改变仍重算臀部，抬腿不影响远处的块', () => {
  useAnimeBody();
  const spec = defaultSpec();
  spec.bodyStyle = 'anime';
  spec.shape.poseCorrect = 1;
  const parts = buildFigure(spec).parts.filter((p) => p.material !== 'eye');
  const rig = makeRig(buildSkeleton({ parts, scale: 1 }).bones);
  const state = restState(rig);
  const cache = new BlockCache();
  const hip = (angle: number) => {
    state.local[rig.index.get('UpperLeg_L')!] = quatEuler(-angle, 0, 0);
    return { parts, pose: poseMatrices(rig, forward(rig, state)), voxel: 0.02, blend: 0.02 };
  };
  sample(cache, hip(0.45)).save();
  const job = hip(1.2);
  const next = sample(cache, job);
  expect(next.missing).toBeGreaterThan(0);
  expect(next.missing).toBeLessThan(next.total);
  const actual = next.staged.finish(next.save()).mesh;
  const expected = runJob(job).mesh;
  expect(actual.positions).toEqual(expected.positions);
  expect(actual.normals).toEqual(expected.normals);
});

it('移动一侧手臂，只重算附近小块。并行路径和直接重算相同', async () => {
  const job = make();
  job.voxel = 0.012;
  const cache = new BlockCache();
  const options = { cache, cancelled: () => false, pause: async () => {} };
  await fuseSpread(1, job, [], options);
  const arm = job.parts.find((part) => part.name === 'Arm_01_L')!;
  arm.pos = [arm.pos[0] + 0.05, arm.pos[1], arm.pos[2]];
  const next = sample(cache, job);
  expect(next.missing).toBeGreaterThan(0);
  expect(next.missing).toBeLessThan(next.total);
  const actual = await fuseSpread(2, job, [], options);
  const expected = runJob(job).mesh;
  expect(actual!.mesh.positions).toEqual(expected.positions);
  expect(actual!.mesh.triangles).toEqual(expected.triangles);
  expect(sample(cache, job).missing).toBe(0);
});

it('不同精度、采样起点、素材、融合半径不混用，失效任务不能写回', () => {
  const job = make();
  const cache = new BlockCache();
  const cold = (j: FuseJob) => {
    const next = sample(cache, j);
    expect(next.missing).toBe(next.total);
  };
  const first = sample(cache, job);
  first.save();
  cold({ ...job, voxel: 0.012 });
  cold({ ...job, blend: 0.04 });
  const moved = structuredClone(job);
  for (const p of moved.parts) if (!p.parent) p.pos[0] += 0.1;
  cold(moved);
  cache.clear();
  first.save();
  cold(job);
  const { field } = stageJob(job);
  expect(new BlockCache(1).prepare(field, planBlocks(field, job.voxel), new Int32Array())).toBeUndefined();
});
