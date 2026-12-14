import { expect, it } from 'vitest';
import { VOXEL } from '../src/sdf/fuse';
import { PreviewQuality } from '../src/view/previewQuality';

it('初次先出粗网格，快速连续拖动临时降档，慢下来恢复', () => {
  const quality = new PreviewQuality();
  expect(quality.choose(0)).toBe(VOXEL.draft);
  quality.record(VOXEL.preview, 80);
  expect(quality.choose(300)).toBe(VOXEL.preview);
  expect(quality.choose(330)).toBe(VOXEL.draft);
  expect(quality.choose(600)).toBe(VOXEL.preview);
  quality.record(VOXEL.preview, 30);
  expect(quality.choose(620)).toBe(VOXEL.preview);
});

it('耗时突然升高即降档，恢复要求连续两次快，忽略无效值和别的精度', () => {
  const quality = new PreviewQuality();
  quality.record(VOXEL.preview, 30);
  quality.record(VOXEL.preview, 170);
  expect(quality.choose(200)).toBe(VOXEL.draft);
  quality.record(VOXEL.preview, 30);
  quality.record(VOXEL.preview, NaN);
  quality.record(VOXEL.draft, 5);
  quality.record(VOXEL.fine, 25);
  expect(quality.choose(400)).toBe(VOXEL.draft);
  quality.record(VOXEL.preview, 95);
  quality.record(VOXEL.preview, 30);
  expect(quality.choose(600)).toBe(VOXEL.draft);
  quality.record(VOXEL.preview, 20);
  expect(quality.choose(800)).toBe(VOXEL.preview);
});

it('造型、姿势分开计时，大模型补细节的等待有上限', () => {
  const quality = new PreviewQuality();
  expect(quality.settleMs).toBe(200);
  expect(quality.poseSettleMs).toBe(160);
  quality.recordPose(VOXEL.preview, 6000);
  expect(quality.poseSettleMs).toBe(360);
  expect(quality.settleMs).toBe(200);
  quality.record(VOXEL.preview, 4500);
  expect(quality.settleMs).toBe(340);
  quality.recordPose(VOXEL.fine, 1);
  expect(quality.poseSettleMs).toBe(360);
});
