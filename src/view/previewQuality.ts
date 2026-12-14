import { VOXEL } from '../sdf/fuse';

/** 只在已有的两档之间切换，避免二次元素体在拖动中为新精度反复重烤格子。 */
export class PreviewQuality {
  private lastEdit = -Infinity;
  private cost = 0;
  private draft = true;
  private recovery = 0;
  private poseCost = 0;

  /** 每次编辑离上一次很近时，优先跟手。慢下来以后再用正常的耗时预算。 */
  choose(now: number) {
    const rapid = now - this.lastEdit < 75;
    this.lastEdit = now;
    return this.draft || (rapid && this.cost > 65) ? VOXEL.draft : VOXEL.preview;
  }

  /** 慢时立即降档，恢复时要求连续两次足够快。不同精度、带权重和造型的耗时不混算。 */
  record(voxel: number, ms: number) {
    if (voxel !== VOXEL.preview || !Number.isFinite(ms) || ms <= 0) return;
    const first = !this.cost;
    this.cost = first ? ms : this.cost * 0.6 + ms * 0.4;
    if (ms > 155 || this.cost > 110) {
      this.draft = true;
      this.recovery = 0;
    } else if (this.draft) {
      this.recovery = this.cost < 90 && ms < 90 ? this.recovery + 1 : 0;
      if (first || this.recovery >= 2) this.draft = false;
    }
  }

  /** 大模型多等一小会儿再补细节，避免连续拖动时反复发出很快就要取消的任务。 */
  get settleMs() {
    return this.cost ? Math.round(Math.max(140, Math.min(340, this.cost * 0.7))) : 200;
  }

  recordPose(voxel: number, ms: number) {
    if (voxel === VOXEL.preview && Number.isFinite(ms) && ms > 0) {
      this.poseCost = this.poseCost ? this.poseCost * 0.6 + ms * 0.4 : ms;
    }
  }

  get poseSettleMs() {
    return Math.round(Math.max(160, Math.min(360, this.poseCost * 0.3)));
  }
}
