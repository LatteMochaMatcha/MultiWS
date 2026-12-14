/** 每次落笔单独存一笔。笔迹记在命中部件的局部坐标里，换网格精度也能重放。 */
import { type Figure, type Part, type WorldXf, shapeInverse, shapeMatrix, worldTransforms } from '../geometry/figure';
import { type V3, add, len, mat3Apply, mul, quatConj, rotate, sub } from '../geometry/vec';
import type { BodySpec } from './spec';

export const BRUSHES = ['inflate', 'shrink', 'smooth', 'grab', 'fuse', 'separate', 'freeze', 'thaw'] as const;
export type Brush = (typeof BRUSHES)[number];
export interface Dab {
  host: string;
  at: V3;
  radius: number;
  delta?: V3;
}
export interface Stroke {
  kind: Brush;
  strength: number;
  points: Dab[];
}
export interface Mark extends Dab {
  kind: Brush;
  strength: number;
  order: number;
}

export const MAX_DABS = 4096;
const vector = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x) && Math.abs(x) <= 100);
export function readStrokes(value: unknown): Stroke[] {
  if (!Array.isArray(value)) return [];
  const strokes: Stroke[] = [];
  let left = MAX_DABS;
  for (const s of value) {
    if (!left) break;
    if (!s || !BRUSHES.includes(s.kind) || !Number.isFinite(s.strength) || s.strength <= 0 || !Array.isArray(s.points)) continue;
    const points: Dab[] = [];
    for (const p of s.points) {
      if (!p || typeof p.host !== 'string' || !p.host || !vector(p.at) || !Number.isFinite(p.radius) || p.radius <= 0 || p.radius > 10) continue;
      if (s.kind === 'grab' && !vector(p.delta)) continue;
      points.push({ host: p.host, at: p.at, radius: p.radius, ...(s.kind === 'grab' && { delta: p.delta }) });
      if (!--left) break;
    }
    if (points.length) strokes.push({ kind: s.kind, strength: Math.min(1, s.strength), points });
  }
  return strokes;
}

const reflect = ([x, y, z]: V3): V3 => [-x, y, z];

/** 对侧也重新找宿主，左右手臂挪动后各跟各的。两侧笔心处在中线时只落一次。 */
export function makeStroke(
  figure: Figure, pick: (p: V3) => string | null, kind: Brush, radius: number, strength: number,
  path: V3[], mirror: boolean, delta?: V3,
): Stroke {
  const xfs = worldTransforms(figure);
  const byName = new Map(figure.parts.map((p) => [p.name, p]));
  const points: Dab[] = [];
  function stamp(at: V3, pull?: V3) {
    const host = pick(at);
    const part = host && byName.get(host);
    if (!part || part.material === 'eye') return;
    const xf = xfs.get(part.name)!;
    const back = quatConj(xf.quat);
    const inverse = shapeInverse(part);
    const local = (v: V3) => {
      const q = mul(rotate(back, v), 1 / xf.scale);
      return inverse ? mat3Apply(inverse, q) : q;
    };
    points.push({ host: part.name, at: local(sub(at, xf.pos)), radius: radius / xf.scale, ...(pull && { delta: local(pull) }) });
  }
  for (const at of path) {
    stamp(at, delta);
    if (mirror && Math.abs(at[0]) > 1e-5) stamp(reflect(at), delta && reflect(delta));
  }
  return { kind, strength, points };
}

export function addStroke(spec: BodySpec, stroke: Stroke): BodySpec {
  if (spec.wholeFreeze || spec.meshMode !== 'fused' || spec.bodyStyle === 'character' || !stroke.points.length) return spec;
  const strokes = [...(spec.sculpt ?? []), stroke];
  if (strokes.reduce((count, s) => count + s.points.length, 0) > MAX_DABS) return spec;
  return { ...spec, sculpt: strokes };
}

/** 只给实际有笔迹的部件带上数据，沿用现有预览、姿势、导出共用的部件传递路径。 */
export function withSculpt(figure: Figure, spec: BodySpec): Figure {
  if (!spec.sculpt?.length || spec.meshMode !== 'fused' || spec.bodyStyle === 'character') return figure;
  const marks = new Map<string, Mark[]>();
  spec.sculpt.forEach(({ kind, strength, points }, order) => {
    for (const point of points) {
      if (!marks.has(point.host)) marks.set(point.host, []);
      marks.get(point.host)!.push({ ...point, kind, strength, order });
    }
  });
  return { ...figure, parts: figure.parts.map((part) => marks.has(part.name) ? { ...part, sculpt: marks.get(part.name) } : part) };
}

export function worldMarks(
  parts: readonly Part[], xfs: Map<string, WorldXf>, move?: (part: Part, at: V3, xf: WorldXf) => WorldXf,
): Mark[] {
  const out: Mark[] = [];
  for (const part of parts) {
    if (!part.sculpt) continue;
    const xf = xfs.get(part.name)!;
    const shape = shapeMatrix(part);
    const transform = (v: V3, frame: WorldXf) => mul(rotate(frame.quat, shape ? mat3Apply(shape, v) : v), frame.scale);
    for (const mark of part.sculpt) {
      const frame = move ? move(part, add(xf.pos, transform(mark.at, xf)), xf) : xf;
      const radius = Math.min(0.25, mark.radius * frame.scale);
      const at = add(frame.pos, transform(mark.at, frame));
      if (!(radius > 0) || !vector(at)) continue;
      let delta = mark.delta && transform(mark.delta, frame);
      if (delta && len(delta) > radius * 0.45) delta = mul(delta, radius * 0.45 / len(delta));
      out.push({ ...mark, radius, at, delta });
    }
  }
  return out.sort((a, b) => a.order - b.order);
}
