/**
 * 融合的两个范围：关节附近要把根接顺，远端挨在一起要保留缝。
 * 坐标都是编译好的世界坐标。每个部件只算一份参数，分块、整场和摆姿势共用。
 */
import type { Part, PartType, WorldXf } from '../geometry/figure';
import { type V3, add, mul, rotate } from '../geometry/vec';
import type { Draft } from './field';

/** 完整圆角的半径、圆角消失的半径、根部的圆角倍率 */
const ZONES: Partial<Record<PartType, [number, number, number]>> = {
  arm: [0.076, 0.158, 1.22],
  leg: [0.115, 0.225, 1.12],
  head: [0.052, 0.104, 1.08],
  tail: [0.065, 0.145, 1],
  wing: [0.075, 0.16, 1],
};

export function jointOrigin(part: Part, xf: WorldXf): V3 {
  // 头的原点在头内，接缝在颈根关节。其余部件的原点就是关节。
  const head = part.type === 'head' && part.bones?.[0]?.head;
  return head ? add(xf.pos, mul(rotate(xf.quat, head), xf.scale)) : xf.pos;
}

export interface Joint {
  /** 同一条手臂的肩头、上臂、前臂用一个编号。0 是作为整体参与接触的躯干。 */
  id: number;
  type: PartType;
  gap: number;
  scale: number;
  contact?: Part['headContact'];
}

const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

/** 静止和摆好姿势的基本体都整理完以后再标记，这样弯曲关节补上的小块也算在同一条肢体里。 */
export function markJoints(
  parts: readonly Part[], drafts: Draft[], owners: number[], xfs: Map<string, WorldXf>, voxel: number,
  move?: (part: Part, origin: V3) => V3,
) {
  // 头默认沿用原来的整组融合，允许脸颊重叠。有人指定留缝时才需要找相邻的头。
  const separateHeads = parts.some((part) => part.type === 'head' && part.join === 'gap');
  const roots = parts.map((part) => {
    if (!part.join || part.join === 'full' || !ZONES[part.type]) return null;
    if (part.type === 'head' && part.join === 'auto' && !separateHeads && !part.headContact) return null;
    const xf = xfs.get(part.name)!;
    const at = jointOrigin(part, xf);
    return { part, scale: xf.scale, at: move ? move(part, at) : at };
  });
  const settings = roots.map((root, index) => {
    const part = parts[index];
    if (!root) {
      if (part.type === 'torso' || part.type === 'lower' || part.type === 'chest' || part.type === 'neck') {
        return { joint: { id: 0, type: part.type, gap: 0, scale: xfs.get(part.name)!.scale } };
      }
      return null;
    }
    const { at, scale } = root;
    // 只改头与头之间的轮廓，头和脖子的连接仍用原来的整组圆角。
    if (part.type === 'head' && part.join === 'auto' && part.headContact) {
      return { joint: { id: index + 1, type: part.type, gap: 0, scale, contact: part.headContact } };
    }
    const [near, far, gain] = ZONES[part.type]!;
    // 好几根长在同一小块上：保留关节中心的连接，缩短向外的过渡，免得挤成一团。
    let spacing = Infinity;
    for (const other of roots) {
      if (!other || other === root || other.part.type !== part.type || other.part.parent !== part.parent) continue;
      const b = other.at;
      spacing = Math.min(spacing, Math.hypot(at[0] - b[0], at[1] - b[1], at[2] - b[2]) / scale);
    }
    const free = smooth((spacing - near * 0.42) / (near * 1.5));
    const width = scale * (0.8 + 0.2 * free);
    const radius = 0.82 + (gain - 0.82) * free;
    // 缝要能被格点采到。粗预览也限制上限，以免细手臂被削薄。
    let gap = 0;
    if (part.join === 'gap') gap = Math.min(0.019 * scale, Math.max(0.005 * scale, 1.85 * voxel));
    else if (part.join === 'auto' && part.type !== 'head') {
      const cap = part.spreadForSkin ? 0.012 : 0.014;
      gap = Math.min(cap * scale, Math.max(0.002 * scale, 1.15 * voxel));
    }
    return { joint: { id: index + 1, type: part.type, gap, scale }, root: [...at, near * width, far * width, radius] };
  });
  for (let i = 0; i < drafts.length; i++) {
    const option = settings[owners[i]];
    if (!option) continue;
    drafts[i].joint = option.joint;
    if (option.root) drafts[i].root = option.root;
  }
}

/** 两颗头分别算完五官后才加圆角。浅沟只收回圆角填出的部分，绝不切除原有的重叠。 */
export function blendHeads(a: number, b: number, radius: number, scale: number, contact: NonNullable<Part['headContact']>) {
  const nearer = Math.min(a, b);
  const delta = Math.abs(a - b);
  // 融合范围受头大小和总圆角限制。接触越浅，越要保留两边的轮廓。
  const width = Math.min(radius, 0.05 * scale) * contact.softness / 100;
  if (delta >= width) return nearer;
  const shallow = smooth(0.5 + (a + b) / width);
  const k = width * (1 - contact.contour / 100 * (0.3 + 0.6 * shallow));
  if (delta >= k) return nearer;
  const fill = (k - delta) ** 2 / (4 * k);
  // 中线附近用对称曲线压低填充，沟底和边缘都平滑过渡。
  const t = Math.max(0, 1 - (delta / (0.55 * k)) ** 2);
  const dent = k * 0.2 * (contact.groove / 100) * t ** 3;
  return nearer - Math.max(0, fill - dent);
}

/** 关节中心为 1，离开关节后平顺降到 0。 */
export function rootWeight(root: Float64Array, offset: number, x: number, y: number, z: number) {
  const far = root[offset + 4];
  if (far <= 0) return 1;
  const dx = x - root[offset];
  const dy = y - root[offset + 1];
  const dz = z - root[offset + 2];
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return smooth((far - r) / (far - root[offset + 3]));
}

/**
 * a、b 是两块不同部件在同一采样点的距离（a ≤ b）。相向表面的中间，b−a 为零，
 * 离开中间面后约为位移的两倍。只在浅接触处给两边各让半条缝，深穿插、接根和挖掉的地方不硬切。
 */
export function protectContact(d: number, a: number, b: number, left: Joint, right: Joint, wa: number, wb: number): number {
  const gap = Math.max(left.gap, right.gap);
  // 头只跟另一颗头分开。颈部、耳朵和角必须留在原来的头上。
  const heads = left.type === 'head' && right.type === 'head';
  if (!gap || (!heads && (left.type === 'head' || right.type === 'head'))) return d;
  const weight = heads ? 1 : 1 - Math.max(left.id ? wa : 0, right.id ? wb : 0);
  if (weight <= 0) return d;
  // 凑成一簇的头原本就会相互埋进几厘米；肢体则只处理浅接触。
  const depth = heads ? smooth((0.065 + a + b) / 0.018) : smooth(1 + (a + b) / (gap + 0.006));
  if (!depth) return d;
  // 胸比手臂晚并进来，也可能用自己的圆角把原来分开的两面拉在一起。
  // 在接触带消除这种跨缝圆角，并把缝边渐隐到部件原来的表面。
  const edge = (gap - (b - a)) * 0.5;
  // 在原曲面和留缝面之间倒圆。a + b 反映两面相隔多远，越接近接触边缘，
  // 越多地保留原来的弧度。肩臂只修窄窄一圈，避免给细肢体让出过多空间。
  const shoulder = (left.type === 'arm' && !right.id) || (right.type === 'arm' && !left.id);
  const surface = heads ? d : a;
  let limit = Math.max(surface, edge);
  if (heads || shoulder) {
    const k = (heads ? 0.031 : 0.006) * Math.min(left.scale, right.scale);
    const h = Math.max(0, k - Math.abs(surface - edge));
    limit += h * h / (4 * k);
  }
  const band = smooth((0.036 - (b - a)) / 0.017) * smooth((0.01 - a) / 0.002);
  return d + Math.max(0, limit - d) * weight * depth * band;
}
