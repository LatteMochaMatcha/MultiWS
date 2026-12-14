/** 对原有距离场作局部修改。无笔迹时不建索引，不改变原来的采样。 */
import type { Mark } from '../model/sculpt';
import type { CompiledField } from './field';

/** 对同一笔的所有落点取最强的一个，避免慢拖或左右镜像重叠时越刷越深。 */
export function brushIndex(marks: Mark[]) {
  const cells = new Map<number, Mark[]>();
  const key = (x: number, y: number, z: number) => (x * 8192 + y) * 8192 + z;
  let size = 0.065;
  for (const m of marks) size = Math.max(size, m.radius);
  const cell = (x: number) => Math.floor(x / size);
  for (const m of marks) {
    const { at: [x, y, z], radius: r } = m;
    for (let i = cell(x - r); i <= cell(x + r); i++)
      for (let j = cell(y - r); j <= cell(y + r); j++)
        for (let k = cell(z - r); k <= cell(z + r); k++) {
          const id = key(i, j, k);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id)!.push(m);
        }
  }
  return (x: number, y: number, z: number) => cells.get(key(cell(x), cell(y), cell(z)));
}

type Nearby = ReturnType<typeof brushIndex>;
function amount(m: Mark, x: number, y: number, z: number) {
  const dx = x - m.at[0], dy = y - m.at[1], dz = z - m.at[2];
  const r2 = (dx * dx + dy * dy + dz * dz) / (m.radius * m.radius);
  if (r2 >= 1) return 0;
  // 遮罩中心有一段完全保护的范围，外缘才渐隐。
  const u = m.kind === 'freeze' || m.kind === 'thaw' ? Math.max(0, (r2 - 0.36) / 0.64) : r2;
  return (1 - u) ** 2 * m.strength;
}

interface Effect {
  mask: number;
  height: number;
  seam: number;
  smooth: number;
  step: number;
  dx: number;
  dy: number;
  dz: number;
}

/** 遮罩只限制之后的笔触，解冻不会让当时被挡住的笔触重新出现。 */
function collect(list: Mark[], x: number, y: number, z: number, out: Effect) {
  out.mask = out.height = out.seam = out.smooth = out.step = out.dx = out.dy = out.dz = 0;
  for (let i = 0; i < list.length;) {
    let m = list[i++];
    let strongest = amount(m, x, y, z);
    while (i < list.length && list[i].order === m.order) {
      const next = list[i++];
      const w = amount(next, x, y, z);
      if (w > strongest) {
        strongest = w;
        m = next;
      }
    }
    if (!strongest) continue;
    const w = strongest * (1 - out.mask);
    switch (m.kind) {
      case 'freeze': out.mask = Math.max(out.mask, strongest); break;
      case 'thaw': out.mask *= 1 - strongest; break;
      case 'inflate': out.height += w * m.radius * 0.23; break;
      case 'shrink': out.height -= w * m.radius * 0.23; break;
      case 'grab':
        if (m.delta) {
          out.dx += w * m.delta[0];
          out.dy += w * m.delta[1];
          out.dz += w * m.delta[2];
        }
        break;
      case 'fuse': out.seam += w * m.radius; break;
      case 'separate': out.seam -= w * m.radius; break;
      case 'smooth':
        out.smooth += (1 - out.smooth) * w;
        out.step = Math.max(out.step, Math.min(0.018, m.radius * 0.28));
        break;
    }
  }
}

export function maskAt(marks: Mark[]) {
  const near = brushIndex(marks.filter((m) => m.kind === 'freeze' || m.kind === 'thaw'));
  const out = {} as Effect;
  return (x: number, y: number, z: number) => {
    const list = near(x, y, z);
    if (!list) return 0;
    collect(list, x, y, z, out);
    return out.mask;
  };
}

export interface BrushField {
  marks: Mark[];
  near: Nearby;
  owners: Int32Array;
  center: Effect;
  side: Effect;
}

export function installBrushes(field: CompiledField, marks: Mark[]) {
  if (!marks.some((m) => m.kind !== 'freeze' && m.kind !== 'thaw')) return;
  const owners = new Int32Array(field.count);
  field.owned?.forEach((indices, owner) => {
    for (const i of indices) owners[i] = owner;
  });
  field.brush = { marks, near: brushIndex(marks), owners, center: {} as Effect, side: {} as Effect };
}

/** 只给刷到的小块加大采样余量。共享边界上的点属于两块，边界两边都要覆盖。 */
export function brushBlocks(brush: BrushField, ox: number, oy: number, oz: number, bx: number, by: number, bz: number, size: number) {
  const touched = new Uint8Array(bx * by * bz);
  for (const m of brush.marks) {
    if (m.kind === 'freeze' || m.kind === 'thaw') continue;
    const span = (k: number, origin: number, count: number) => {
      const at = m.at[k] - origin;
      return [Math.max(0, Math.floor((at - m.radius - 1e-8) / size)), Math.min(count - 1, Math.floor((at + m.radius + 1e-8) / size))];
    };
    const [i0, i1] = span(0, ox, bx);
    const [j0, j1] = span(1, oy, by);
    const [k0, k1] = span(2, oz, bz);
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) touched[i + bx * (j + by * k)] = 1;
  }
  return touched;
}

export function effectAt(brush: BrushField, x: number, y: number, z: number, side = false) {
  const list = brush.near(x, y, z);
  if (!list) return;
  const e = side ? brush.side : brush.center;
  collect(list, x, y, z, e);
  if (!(e.height || e.seam || e.dx || e.dy || e.dz || (!side && e.smooth))) return;
  // 限制连续叠笔的最大位移，与 surfaceNets 的局部采样余量一致。
  const size = Math.sqrt(e.dx * e.dx + e.dy * e.dy + e.dz * e.dz) + Math.abs(e.height);
  if (size > 0.035) {
    const k = 0.035 / size;
    e.dx *= k;
    e.dy *= k;
    e.dz *= k;
    e.height *= k;
  }
  return e;
}

/** 只在最近两个不同部件的交界产生圆角或留缝。单个部件自身的多段基本体不参与。 */
export function seamDistance(d: number, amount: number, a: number, b: number) {
  const gap = b - a;
  if (amount > 0) {
    const k = Math.min(0.065, amount * 0.95);
    return gap < k ? Math.min(d, a - (k - gap) ** 2 / (4 * k)) : d;
  }
  const width = Math.min(0.017, -amount * 0.3);
  if (gap >= 0.05 || width <= 0) return d;
  // 从原表面渐变到等距面上的窄槽，防止笔刷边缘突然切开。
  const weight = Math.min(1, -amount / 0.035) * Math.min(1, (0.05 - gap) / 0.025);
  return d + Math.max(0, width - gap * 0.5 - d) * weight;
}
