/** 自由生长的手和小腿。沿用素体原有的手指、脚趾和骨骼，只在分叉处补一截腕部或膝盖。 */
import { HAND_CUFF } from '../anime/hand';
import type { Part, Prim, Figure } from './figure';
import { type V3, add, lerp, madd, norm, quatBetween, sub } from './vec';

export function limbTip(template: Figure, name: string): Part | undefined {
  const hand = name.startsWith('Hand_');
  const limb = template.parts.find((p) => p.name === name.replace(/^(Hand|Calf)_/, hand ? 'Arm_' : 'Leg_'));
  if (!limb?.bones) return;
  const start = limb.bones.findIndex((b) => b.name.startsWith(hand ? 'LowerArm_' : 'LowerLeg_'));
  if (start < 0) return;
  const joint = limb.bones[start];
  const axis = norm(sub(joint.tail, joint.head));
  // 腕部多留一段直的，既能埋入宿主体表，又给分指网格的缝合切口留出空间。
  const origin = hand ? madd(joint.tail, axis, -(0.065 + HAND_CUFF)) : joint.head;
  const local = (p: V3) => sub(p, origin);
  const bones = limb.bones.slice(start).map((b, i) => ({
    ...b, head: local(i ? b.head : origin), tail: local(b.tail), parent: i ? b.parent : limb.bones![0].parent,
  }));
  const end = local(joint.tail);
  const prims: Prim[] = [];
  // 人台保留原来的手掌、脚和小腿肚。二次元素体的整条腿是一块采样网格，取膝和踝重新做小腿。
  for (const q of limb.prims) {
    if (hand ? !/^(Palm_|Thumb|Fingers_)/.test(q.name) : !/^(Shin|Calf|Foot|Heel|Ankle)$/.test(q.name)) continue;
    if (q.kind === 'cone') prims.push({ ...q, a: local(q.a), b: local(q.b) });
    if (q.kind === 'ellipsoid') prims.push({ ...q, center: local(q.center) });
  }
  if (hand) {
    prims.unshift({ kind: 'cone', name: 'Wrist', a: [0, 0, 0], b: end, ra: 0.027, rb: 0.023 });
  } else if (!prims.some((q) => q.name === 'Shin')) {
    prims.push(
      { kind: 'cone', name: 'Shin', a: [0, 0, 0], b: end, ra: 0.043, rb: 0.029 },
      { kind: 'ellipsoid', name: 'Calf', center: add(lerp([0, 0, 0], end, 0.33), [0, 0, -0.014]), radii: [0.042, 0.095, 0.046], soft: 0.015 },
    );
  }
  const grafts = limb.grafts?.map((g) => ({ ...g, offset: local(g.offset) }));
  return {
    name, type: limb.type, side: limb.side, material: limb.material, pos: [0, 0, 0], quat: limb.quat,
    axes: quatBetween([0, -1, 0], axis), bones, prims, grafts,
  };
}
