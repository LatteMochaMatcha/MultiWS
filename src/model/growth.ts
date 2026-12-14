/** 表面生长和结构树都写回已有的体块、缝合、微调。一次操作只返回一份新设定。 */
import { blockNames } from '../geometry/clone';
import { type Figure, type Part, type WorldXf, worldTransforms } from '../geometry/figure';
import { beforeAttach, buildFigure } from '../geometry/layout';
import { isRibcage } from '../geometry/pelvis';
import { type V3, add, len, madd, mul, norm, quatBetween, quatMul, rotate, sub } from '../geometry/vec';
import { attachParts, isAttachable } from './attach';
import { addBlock, blockRoots, canCopy, copyShift, RIBCAGE, torsoSplit } from './blocks';
import { mirrorName, mirrorOverride } from './overrides';
import type { BodySpec } from './spec';

export type GrowthKind = 'arm' | 'hand' | 'leg' | 'calf' | 'head' | 'tail' | 'wing' | 'upper';
export interface SurfaceHit {
  host: string;
  point: V3;
  normal: V3;
}

const across = ([x, y, z]: V3): V3 => [-x, y, z];
const twin = (parts: readonly Part[], name: string) => {
  const other = mirrorName(name);
  return other && parts.some((p) => p.name === other) ? other : name;
};

/** 选中的部件和它的子树。头和脖子在摆位里是同级，编辑时一起带上。 */
export function branchNames(figure: Pick<Figure, 'parts'>, name: string) {
  const names = new Set(blockNames(figure, name));
  for (const p of figure.parts) if (p.parent && names.has(p.parent)) names.add(p.name);
  return [...names];
}

/** 只从基础部件取形。第二条尾巴不能依赖第一条手工长出来的尾巴。 */
function sourceOf(kind: GrowthKind, side: number) {
  const suffix = side > 0 ? 'L' : 'R';
  return {
    arm: 'Arm_01_' + suffix, hand: 'Hand_01_' + suffix, leg: 'Leg_01_' + suffix, calf: 'Calf_01_' + suffix,
    head: 'Head_01', tail: 'Tail_01', wing: 'Wing_01_' + suffix, upper: RIBCAGE,
  }[kind];
}

function place(spec: BodySpec, name: string, hit: SurfaceHit) {
  const figure = buildFigure(spec);
  const part = figure.parts.find((p) => p.name === name);
  const xfs = worldTransforms(figure);
  const root = xfs.get(name);
  if (!part || !root) return null;
  // 头从脖子根长出，胸腔从腰长出。手臂沿上臂骨，不能取第一根锁骨。
  const neck = part.type === 'head' ? xfs.get(name.replace(/^Head_/, 'Neck_')) : undefined;
  const bone = part.bones?.find((b) => /^Upper(Arm|Leg)/.test(b.name)) ?? part.bones?.[0];
  const anchor = neck?.pos ?? (isRibcage(part) && part.pivot ? add(root.pos, mul(rotate(root.quat, part.pivot), root.scale)) : root.pos);
  const axis = neck ? sub(root.pos, neck.pos) : rotate(root.quat, isRibcage(part) || !bone ? [0, 1, 0] : sub(bone.tail, bone.head));
  if (len(axis) < 1e-8) return null;
  const normal = norm(hit.normal);
  const turn = quatBetween(norm(axis), normal);
  // 根部略埋进原表面，给融合圆角留出重叠。允许后续继续往里挪。
  const inset = part.type === 'wing' ? 0.012 : part.type === 'torso' ? 0.045 : 0.022;
  const pos = add(madd(hit.point, normal, -inset * root.scale), rotate(turn, sub(root.pos, anchor)));
  const out = attachParts(spec, [name], hit.host, undefined, { pos, quat: quatMul(turn, root.quat), scale: root.scale });
  return out.attached.length ? out.spec : null;
}

export function growAt(spec: BodySpec, kind: GrowthKind, hit: SurfaceHit, pair = false) {
  if (spec.wholeFreeze || spec.bodyStyle === 'character' || (kind === 'upper' && !torsoSplit(spec))) return null;
  if (![...hit.point, ...hit.normal].every(Number.isFinite) || len(hit.normal) < 1e-8) return null;
  const { parts } = buildFigure(spec);
  if (!parts.some((p) => p.name === hit.host && p.material !== 'eye')) return null;
  const hits = [hit];
  if (pair && Math.abs(hit.point[0]) > 1e-5) hits.push({ host: twin(parts, hit.host), point: across(hit.point), normal: across(hit.normal) });
  const sources = hits.map(({ point }) => ({
    from: sourceOf(kind, point[0] >= 0 ? 1 : -1), plain: true, seed: kind !== 'upper',
  }));
  // 左右一对共用号段。两个头、尾巴等没有左右后缀的各取一个号段。
  const made = addBlock(spec, sources.length === 2 && sources[0].from === sources[1].from ? sources.slice(0, 1) : sources);
  if (made.names.length < hits.length) {
    const extra = addBlock(made.spec, [sources[1]]);
    made.spec = extra.spec;
    made.names.push(...extra.names);
  }
  let next = made.spec;
  for (const [i, at] of hits.entries()) {
    const placed = place(next, made.names[i], at);
    if (!placed) return null;
    next = placed;
  }
  return { spec: next, names: made.names };
}

/** 追到最初的模板，避免新分支随原件删除。镜像时用对侧的形状和骨骼。 */
function branchSource(blocks: ReturnType<typeof blockRoots>, figure: Figure, part: Part, mirror: boolean) {
  let name = part.name;
  for (let i = 0; i <= blocks.size; i++) {
    const block = blocks.get(name);
    if (!block) break;
    name = block.from;
  }
  if (!mirror) return name;
  if (part.type === 'wing' || part.type === 'arm' || part.type === 'leg') return mirrorName(name) ?? name;
  return twin(figure.parts, name);
}

export function canBranch(figure: Figure, part: Part) {
  return isAttachable(part) || (isRibcage(part) && canCopy(figure.parts, part));
}

/** 默认复制只认识自动摆位时的孩子。另接上去的分支要逐层复制，并接到新父节点。 */
export function copyBranch(spec: BodySpec, name: string, mirror: boolean) {
  if (spec.wholeFreeze || spec.bodyStyle === 'character') return null;
  const figure = buildFigure(spec);
  const { parts } = figure;
  const source = parts.find((p) => p.name === name);
  if (!source || !canBranch(figure, source)) return null;
  const xfs = worldTransforms(figure);
  const base = beforeAttach(spec);
  const roots = blockRoots(spec);
  const branch = new Set(branchNames(figure, name));
  const offset = mul(copyShift(source) ?? [0.18, 0, 0], figure.scale);
  const mapped = new Map<string, string>();
  let next = spec;
  const ordered = [source, ...parts.filter((p) => p !== source && branch.has(p.name))];
  for (const node of ordered) {
    if (mapped.has(node.name)) continue;
    // 脖子和头是同级，通常脖子排在前面。先按头复制这一组，后面挂在脖子上的孩子就有了新父节点。
    const part = node.type === 'neck' ? parts.find((p) => p.name === node.name.replace(/^Neck_/, 'Head_') && p.parent === node.parent) : node;
    if (!part || !canBranch(figure, part)) return null;
    const parent = part.parent && mapped.get(part.parent);
    const host = part.parent ?? parts.find((p) => p.type === 'torso' && p.name !== name)?.name;
    const target = parent || (mirror && host ? twin(parts, host) : host);
    if (!target) return null;
    const from = branchSource(roots, figure, part, mirror);
    const made = addBlock(next, [{ from, plain: true, seed: roots.get(part.name)?.seed }]);
    const fresh = made.names[0];
    if (!fresh) return null;
    mapped.set(part.name, fresh);
    const original = blockNames(base, part.name);
    const generated = blockNames(beforeAttach(made.spec), fresh);
    if (!generated.length) return null;
    const overrides = { ...made.spec.overrides };
    const perLimb = { ...made.spec.perLimb };
    for (const [i, child] of original.entries()) {
      const dest = generated[i];
      if (!dest) return null;
      const old = mirror && child !== part.name ? twin(base.parts, child) : child;
      if (!branch.has(old)) {
        overrides[dest] = { hidden: true };
        continue;
      }
      mapped.set(old, dest);
      if (spec.perLimb[old]) perLimb[dest] = spec.perLimb[old];
      const change = spec.overrides[old];
      if (change) overrides[dest] = mirror ? mirrorOverride(change) : change;
      else delete overrides[dest];
    }
    const at = xfs.get(part.name)!;
    const [x, y, z, w] = at.quat;
    const placement: WorldXf = mirror
      ? { pos: across(at.pos), quat: [x, -y, -z, w], scale: at.scale }
      : { ...at, pos: add(at.pos, offset) };
    const out = attachParts({ ...made.spec, overrides, perLimb }, [fresh], target, undefined, placement);
    if (!out.attached.length) return null;
    next = out.spec;
  }
  return { spec: next, names: [mapped.get(name)!] };
}
