/**
 * 躯干截面：几圈关键椭圆 → 保形三次插值加密成一摞细密的截面。
 * 胸、翅膀靠 ringAt() 查某个高度上躯干有多宽、多厚，贴着表面放。骨架另按原有的曲线定位。
 */
import type { Ring } from './figure';

/**
 * 肩关节、脊柱沿用原来的 Catmull-Rom 采样位置。这里连取样间距也要保留：
 * 骨头挪动不到一毫米，旧姿势的手腕也会偏离道具上存下来的抓握点。
 */
export function jointRings(keys: readonly Ring[]): Ring[] {
  const out: Ring[] = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const prev = keys[Math.max(0, i - 1)], next = keys[Math.min(keys.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil((keys[i + 1].y - keys[i].y) / 0.012));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      const r = { y: 0, w: 0, d: 0, z: 0 };
      for (const k of ['y', 'w', 'd', 'z'] as const) {
        const a = prev[k], b = keys[i][k], c = keys[i + 1][k], d = next[k];
        r[k] = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      }
      out.push(r);
    }
  }
  out.push({ ...keys[keys.length - 1] });
  return out;
}

const CHANNELS = ['w', 'd', 'z'] as const;

// 按实际高度算斜率。腰、胯这样的极值处切线竖直，平直段也不额外鼓起；
// 同向的两段取斜率的加权调和平均（PCHIP），长胸腔接短肩线时不越过两头的尺寸。
function slope(keys: readonly Ring[], i: number, k: (typeof CHANNELS)[number]): number {
  const a = keys[i - 1], b = keys[i], c = keys[i + 1];
  if (!a) return (c[k] - b[k]) / (c.y - b.y);
  if (!c) return (b[k] - a[k]) / (b.y - a.y);
  const left = b.y - a.y, right = c.y - b.y;
  const u = (b[k] - a[k]) / left, v = (c[k] - b[k]) / right;
  if (u * v <= 0) return 0;
  return 3 * (left + right) / ((left + 2 * right) / u + (2 * left + right) / v);
}

/** 关键截面按高度递增，大约每 1.2 cm 一圈 */
export function smoothRings(keys: readonly Ring[]): Ring[] {
  if (keys.length < 2) return keys.map((r) => ({ ...r }));
  const out: Ring[] = [];
  const slopes = keys.map((_, i) => ({ w: slope(keys, i, 'w'), d: slope(keys, i, 'd'), z: slope(keys, i, 'z') }));
  for (let i = 0; i < keys.length - 1; i++) {
    const p1 = keys[i];
    const p2 = keys[i + 1];
    const h = p2.y - p1.y;
    const n = Math.max(2, Math.ceil(h / 0.012));
    out.push({ ...p1 });
    for (let s = 1; s < n; s++) {
      const t = s / n;
      const r = { y: p1.y + t * h, w: 0, d: 0, z: 0 };
      for (const k of CHANNELS) {
        const change = (p2[k] - p1[k]) * t * t * (3 - 2 * t);
        const bend = h * t * (1 - t) * ((1 - t) * slopes[i][k] - t * slopes[i + 1][k]);
        r[k] = p1[k] + change + bend;
      }
      out.push(r);
    }
  }
  out.push({ ...keys[keys.length - 1] });
  return out;
}

/** 高度 y 处的截面（线性插值；超出两端时取端点） */
export function ringAt(rings: readonly Ring[], y: number): Ring {
  const last = rings[rings.length - 1];
  if (y <= rings[0].y) return rings[0];
  if (y >= last.y) return last;
  let i = 1;
  while (rings[i].y < y) i++;
  const a = rings[i - 1];
  const b = rings[i];
  const t = (y - a.y) / (b.y - a.y);
  return { y, w: a.w + (b.w - a.w) * t, d: a.d + (b.d - a.d) * t, z: a.z + (b.z - a.z) * t };
}
