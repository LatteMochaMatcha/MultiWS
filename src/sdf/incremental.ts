/** 只复用补洞之前的格点。连面、缝手、权重和表面校正仍根据当前整张网格计算。 */
import type { CompiledField } from './field';
import { type BlockMemo, type BlockPlan, type BlockValues, keepBlocks } from './surfaceNets';

interface Snapshot {
  plan: BlockPlan;
  inputs: string[];
  global: string;
  saved: NonNullable<BlockMemo['saved']>;
  bytes: number;
}

/** 每个融合线程自己保留最近的两档精度。帮手不保留，换素材时清空。 */
export class BlockCache {
  private readonly entries = new Map<number, Snapshot>();
  private generation = 0;
  constructor(private readonly budget = 12 * 1024 * 1024) {}

  clear() {
    this.generation++;
    this.entries.clear();
  }

  prepare(field: CompiledField, plan: BlockPlan, blocks: Int32Array) {
    if (!field.blockInputs || field.clear || plan.lists.length * 64 > this.budget) return;
    const inputs = field.blockInputs();
    const generation = this.generation;
    const global = JSON.stringify([plan.ox, plan.oy, plan.oz, field.groupK, field.rooted, !!field.joints, field.blockScope?.()]);
    const old = this.entries.get(plan.h);
    const hits: number[] = [];
    const pending: number[] = [];
    if (old && global === old.global) {
      // 最大边可能变长了，按三维坐标找到原块。原点变了就整张重算，不吸附到别的格点。
      const { bx, by, bz } = old.plan;
      const ids = new Map(old.inputs.map((s, i) => [s, i]));
      const current = inputs.map((s) => ids.get(s));
      const previous = old.inputs.map((s) => ids.get(s));
      for (const b of blocks) {
        const x = b % plan.bx, y = Math.floor(b / plan.bx) % plan.by, z = Math.floor(b / (plan.bx * plan.by));
        const a = x + bx * (y + by * z);
        const before = x < bx && y < by && z < bz ? old.plan.lists[a] : undefined;
        const now = plan.lists[b]!;
        // 部件动过、笔迹撤销或改动之后，原位置和新位置都要重算。
        if (before && !plan.brushed?.[b] && !old.plan.brushed?.[a] && old.saved.done[a] &&
          before.length === now.length && now.every((p, k) => current[p] === previous[before[k]])) {
          hits.push(b, a);
        } else pending.push(b);
      }
    }
    const missing = hits.length ? Int32Array.from(pending) : blocks;
    return {
      missing,
      // 只有求值完成才发布新缓存。取消、失败、缺块都不能污染上一份。
      finish: (batches: readonly BlockValues[]) => {
        const memo = keepBlocks(plan, batches);
        const saved = memo.saved!;
        if (old) for (let i = 0; i < hits.length; i += 2) {
          const b = hits[i], a = hits[i + 1];
          saved.done[b] = 1;
          saved.solid[b] = old.saved.solid[a];
          saved.values[b] = old.saved.values[a];
        }
        if (this.generation !== generation || missing.some((b) => !saved.done[b])) return memo;
        let bytes = inputs.reduce((sum, s) => sum + s.length * 2, plan.lists.length * 64 + global.length * 2);
        for (const b of blocks) bytes += plan.lists[b]!.length * 8 + (saved.values[b]?.byteLength ?? 0);
        if (bytes > this.budget) return memo;
        // 各块独立持有自己的数，避免改掉一块后仍把它所在的整批数组留在内存里。
        for (const b of missing) if (saved.values[b]) saved.values[b] = saved.values[b]!.slice();
        this.entries.delete(plan.h);
        for (const [h, entry] of this.entries) if (this.entries.size > 1 || bytes + entry.bytes > this.budget) this.entries.delete(h);
        this.entries.set(plan.h, { plan, inputs, global, saved, bytes });
        return memo;
      },
    };
  }
}
