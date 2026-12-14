import { describe, expect, it } from 'vitest';
import { type Part, worldTransforms } from '../src/geometry/figure';
import { buildFigure } from '../src/geometry/layout';
import { type V3 } from '../src/geometry/vec';
import { writeGlb } from '../src/io/glb';
import { readGlb } from '../src/io/mergeGlb';
import { removeBlockAt } from '../src/model/blocks';
import { growAt } from '../src/model/growth';
import { setOverride } from '../src/model/overrides';
import { type Brush, type Mark, type Stroke, addStroke, makeStroke, readStrokes, worldMarks } from '../src/model/sculpt';
import { defaultSpec, normalizeSpec, parseSpecJson, serializeSpec } from '../src/model/spec';
import { buildSkeleton } from '../src/rig/skeleton';
import { compileField, fieldAt } from '../src/sdf/field';
import { BlockCache } from '../src/sdf/incremental';
import { runJob, stageJob } from '../src/sdf/job';
import { blocksToEvaluate, planBlocks } from '../src/sdf/surfaceNets';
import { compilePosedField } from '../src/sdf/posedField';
import { maskAt } from '../src/sdf/sculpt';
import { useAnimeBody } from './animeBody';

useAnimeBody();

function ball(x: number, marks?: Mark[]): Part {
  return {
    name: x > 0 ? 'Arm_01_L' : 'Arm_01_R', type: 'arm', side: x > 0 ? 1 : -1,
    material: 'clay', pos: [x, 0, 0], quat: [0, 0, 0, 1], sculpt: marks,
    prims: [{ kind: 'ellipsoid', name: 'Ball', center: [0, 0, 0], radii: [0.05, 0.05, 0.05] }],
  };
}
function mark(kind: Brush, at: V3 = [0.05, 0, 0], order = 0): Mark {
  return { at, host: 'Arm_01_R', radius: 0.06, strength: 1, kind, order, ...(kind === 'grab' && { delta: [0.02, 0, 0] as V3 }) };
}
const field = (...parts: Part[]) => compileField({ parts, scale: 1 }, { blend: 0 });
const sample = (...marks: Mark[]) => fieldAt(field(ball(0, marks)), 0.05, 0, 0);
const stroke: Stroke = { kind: 'inflate', strength: 1, points: [{ host: 'Torso', at: [0.06, 1.2, 0.07], radius: 0.09 }] };

describe('局部雕刻', () => {
  it('笔触随保存重开保留，旧存档无笔迹，过滤损坏的配置', () => {
    expect(normalizeSpec({}).sculpt).toBeUndefined();
    const spec = addStroke(defaultSpec(), stroke);
    expect(parseSpecJson(serializeSpec(spec)).sculpt).toEqual([stroke]);
    expect(readStrokes([null, { ...stroke, kind: 'invalid' }, { ...stroke, kind: 'grab' }, { ...stroke, points: [{ host: 'x', radius: 1, at: [NaN, 0, 0] }] }])).toEqual([]);
    expect(addStroke({ ...spec, wholeFreeze: { spec } }, stroke).sculpt).toEqual([stroke]);
    expect(addStroke({ ...spec, meshMode: 'parts' }, stroke).sculpt).toEqual([stroke]);
    expect(addStroke({ ...spec, bodyStyle: 'character' }, stroke).sculpt).toEqual([stroke]);
  });

  it('膨胀、收缩、拉伸和平滑改变表面，笔刷外保持原值，重复采样不叠加', () => {
    const up = mark('inflate');
    expect(sample(up)).toBeLessThan(-0.01);
    expect(sample(mark('shrink'))).toBeGreaterThan(0.01);
    expect(sample(mark('grab'))).toBeLessThan(-0.01);
    expect(sample(up, mark('smooth', undefined, 1))).toBeGreaterThan(sample(up));
    expect(sample(up, up, up)).toBe(sample(up));
    expect(fieldAt(field(ball(0, [up])), -0.05, 0, 0)).toBe(fieldAt(field(ball(0)), -0.05, 0, 0));
  });

  it('融合填上浅缝，分离在重叠处开槽，同一部件不被切开', () => {
    const at = (half: number, kind?: Brush) => fieldAt(field(ball(-half, kind && [mark(kind, [half, 0, 0])]), ball(half)), 0, 0, 0);
    expect(at(0.054)).toBeGreaterThan(0);
    expect(at(0.054, 'fuse')).toBeLessThan(0);
    expect(at(0.046)).toBeLessThan(0);
    expect(at(0.046, 'separate')).toBeGreaterThan(0);
    expect(sample(mark('separate'))).toBe(sample());
    const one = ball(0, [mark('separate')]);
    one.prims.push(...one.prims);
    expect(fieldAt(field(one), 0.05, 0, 0)).toBe(sample());
  });

  it('冻结只挡住后续笔触，解冻后不会补上之前被挡住的修改', () => {
    const marks = (['inflate', 'freeze', 'shrink', 'thaw', 'shrink'] as Brush[]).map((kind, i) => mark(kind, undefined, i));
    expect(sample(...marks.slice(0, 4))).toBe(sample(marks[0]));
    expect(sample(...marks)).toBeCloseTo(0);
    expect(maskAt(marks.slice(0, 2))(0.05, 0, 0)).toBe(1);
    expect(maskAt(marks)(0.05, 0, 0)).toBe(0);
  });

  it('镜像点和拉伸方向反射，中线只落一笔，挪动宿主时笔迹跟随', () => {
    const spec = defaultSpec();
    const fig = buildFigure(spec);
    const draw = makeStroke(fig, ([x]) => x > 0 ? 'Arm_01_L' : 'Arm_01_R', 'grab', 0.06, 1, [[0.22, 1.2, 0]], true, [0.02, 0, 0]);
    expect(draw.points).toHaveLength(2);
    expect(makeStroke(fig, () => 'Torso', 'inflate', 0.03, 1, [[0, 1, 0]], true).points).toHaveLength(1);
    const edited = addStroke(spec, draw);
    const marks = (body: typeof spec) => {
      const f = buildFigure(body);
      return worldMarks(f.parts, worldTransforms(f)).sort((a, b) => a.at[0] - b.at[0]);
    };
    const [a, b] = marks(edited);
    expect(a.at[0]).toBeCloseTo(-0.22);
    expect(b.delta![0]).toBeCloseTo(0.02);
    expect(a.delta![0]).toBeCloseTo(-0.02);
    const [, shifted] = marks(setOverride(edited, 'Arm_01_L', { position: [0.05, 0, 0] }));
    expect(shifted.at[0] - b.at[0]).toBeCloseTo(fig.scale * 0.05);
  });

  it('删掉生长分支后，复用编号不复用旧笔迹', () => {
    const grown = growAt(defaultSpec(), 'arm', { host: 'Torso', point: [0.1, 1.3, 0], normal: [1, 0, 0] })!;
    const spec = addStroke(grown.spec, { ...stroke, points: [{ ...stroke.points[0], host: grown.names[0] }] });
    expect(removeBlockAt(spec, buildFigure(spec), grown.names[0]).sculpt).toBeUndefined();
  });

  it('换笔刷不会复用过时采样，缓存和重算结果一致', () => {
    const cache = new BlockCache();
    const job = (kind: Brush) => ({ parts: [ball(0, [mark(kind)])], voxel: 0.006, blend: 0.02 });
    const up = runJob(job('inflate'), cache).mesh;
    const down = runJob(job('shrink'), cache).mesh;
    expect(down.positions).not.toEqual(up.positions);
    expect(down.positions).toEqual(runJob(job('shrink')).mesh.positions);
    expect(down.info.components).toBe(1);
  });

  it('笔迹移动后原区域恢复，远处复用缓存，带骨骼 GLB 写入修改后的顶点', () => {
    const cache = new BlockCache();
    const spec = defaultSpec();
    const fig = buildFigure(spec);
    const job = (at: V3) => {
      const painted = addStroke(spec, makeStroke(fig, () => 'Torso', 'inflate', 0.09, 1, [at], false));
      const parts = buildFigure(painted).parts.filter((p) => p.material !== 'eye');
      return { parts, voxel: 0.014, blend: 0.02 };
    };
    const a = job([0, 1.24, -0.08]);
    const b = job([0, 1.06, 0.08]);
    const old = runJob(a, cache).mesh;
    const staged = stageJob(b);
    const plan = planBlocks(staged.field, b.voxel);
    const blocks = blocksToEvaluate(plan);
    const reuse = cache.prepare(staged.field, plan, blocks)!;
    expect(reuse.missing.length).toBeGreaterThan(0);
    expect(reuse.missing.length).toBeLessThan(blocks.length);
    const live = runJob(b, cache).mesh;
    expect(live.positions).not.toEqual(old.positions);
    expect(live.positions).toEqual(runJob(b).mesh.positions);
    const { mesh, skin } = runJob({ ...b, skin: true });
    expect(mesh.info.components).toBe(1);
    expect(mesh.positions.every(Number.isFinite)).toBe(true);
    const glb = writeGlb([{ name: 'Body', positions: mesh.positions, normals: mesh.normals, indices: mesh.triangles, ...skin }],
      { skeleton: buildSkeleton({ parts: b.parts, scale: 1 }) });
    const { json, bin } = readGlb(glb);
    expect(json.skins).toHaveLength(1);
    const acc = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
    const start = bin.byteOffset + json.bufferViews[acc.bufferView].byteOffset;
    expect(new Float32Array(bin.buffer, start, acc.count * 3)).toEqual(mesh.positions);
  });

  for (const bodyStyle of ['mannequin', 'anime'] as const) it(bodyStyle + ' 的姿势融合跟随骨骼移动', () => {
    const spec = { ...defaultSpec(), bodyStyle };
    const figure = buildFigure(spec);
    const pt: V3 = [0.02, 1.2, 0.09];
    const draw = makeStroke(figure, () => 'Torso', 'inflate', 0.08, 1, [pt], false);
    const painted = buildFigure(addStroke(spec, draw));
    const matrices = new Float64Array(buildSkeleton(figure).bones.length * 12);
    for (let i = 0; i < matrices.length; i += 12) matrices.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0.3, 0, 0], i);
    const value = (f: typeof figure) => fieldAt(compilePosedField(f, { blend: 0.02 }, matrices), pt[0] + 0.3, pt[1], pt[2]);
    expect(value(figure) - value(painted)).toBeCloseTo(0.08 * 0.23, 5);
  });
});
