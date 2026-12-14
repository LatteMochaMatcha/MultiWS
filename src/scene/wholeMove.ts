import { type V3, add, mul, quatConj, quatMul, rotate, sub } from '../geometry/vec';
import { BODY_LINK, type PropLink, linkPoint, linkRot, turnLink } from '../model/links';
import { type SceneProp, propOf } from '../model/props';
import { type Place, clampPlace, placeY, wrapYaw } from '../model/scene';
import { type PoseTilt, tiltQuat } from '../pose/rig';
import { linkTo, rideLink, yawQuat } from './follow';
import { fromScene, toScene } from './interact';

export type MoveAxis = 'free' | 'x' | 'y' | 'z';
export type Axis = Exclude<MoveAxis, 'free'>;
export type WholeTool = 'move' | 'rotate';
export interface PlacementValue { place: Place; tilt?: PoseTilt }

/** 位置框显示场景中的绝对厘米数，角度框显示度。两者都精确到一位小数。 */
export function placementNumber(value: PlacementValue, tool: WholeTool, axis: Axis): number {
  const p = value.place;
  if (tool === 'rotate') return axis === 'y' ? p.yaw : value.tilt?.[axis] ?? 0;
  return Math.round((axis === 'y' ? placeY(p) : p[axis]) * 1000) / 10;
}

export function changePlacement(value: PlacementValue, tool: WholeTool, axis: Axis, n: number): PlacementValue {
  if (!Number.isFinite(n)) return value;
  if (tool === 'move') return { ...value, place: clampPlace({ ...value.place, [axis]: n / 100 }) };
  const rounded = Math.round(wrapYaw(n) * 10) / 10;
  const angle = rounded === -180 ? 180 : rounded;
  if (axis === 'y') return { ...value, place: { ...value.place, yaw: angle } };
  const tilt = { x: 0, z: 0, ...value.tilt, [axis]: angle };
  return { place: value.place, tilt: tilt.x || tilt.z ? tilt : undefined };
}

export function turnWhole(start: PlacementValue, axis: Axis, dx: number, dy: number, snap: boolean) {
  const pixels = axis === 'x' ? dy : axis === 'y' ? dx : -dx;
  const angle = placementNumber(start, 'rotate', axis) + pixels * 0.5;
  return changePlacement(start, 'rotate', axis, snap ? Math.round(angle / 15) * 15 : angle);
}

/** 按下时的屏幕横、纵方向和深度固定下来。相机在拖动时也会挪，不能逐帧拿新的相机累加。 */
export function wholeMove(start: Place, right: V3, up: V3, scale: number, axis: MoveAxis) {
  const basis = { x: 0, z: 0, yaw: start.yaw };
  const r = toScene(basis, right), u = toScene(basis, up);
  return (dx: number, dy: number): Place => {
    let delta: V3;
    if (axis === 'free') delta = add(mul(r, dx * scale), mul(u, -dy * scale));
    else {
      const j = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      // 轴几乎正对镜头时改用上下拖动，避免除以接近零的投影长度。
      const span = Math.hypot(r[j], u[j]);
      delta = [0, 0, 0];
      delta[j] = scale * (span < 0.25 ? -dy : (dx * r[j] - dy * u[j]) / span);
    }
    return clampPlace({ x: start.x + delta[0], y: placeY(start) + delta[1], z: start.z + delta[2], yaw: start.yaw });
  };
}

/** 固定道具上的锚点和朝向跟随同一次刚体变换。拿在手上的道具已经跟着走了，不重复处理。 */
export function moveAnchors(links: readonly PropLink[], props: readonly SceneProp[], start: Place, end: Place,
  before?: PoseTilt, after?: PoseTilt, pivot: V3 = [0, 0, 0]): PropLink[] {
  const carried = new Set(links.filter(l => l.carry).map(l => l.prop));
  const tilt = quatMul(tiltQuat(after), quatConj(tiltQuat(before)));
  const delta = quatMul(yawQuat(end.yaw), quatMul(tilt, quatConj(yawQuat(start.yaw))));
  return links.map(l => {
    const prop = propOf(props, l.prop);
    if (!prop || carried.has(l.prop)) return l;
    if (l.part === BODY_LINK) return rideLink(prop, end);
    const local = fromScene(start, linkPoint(prop, l));
    const point = toScene(end, add(pivot, rotate(tilt, sub(local, pivot))));
    const { at, off } = linkTo(prop, l.part, point);
    const next = { ...l, at, off };
    const rot = linkRot(prop, l);
    return rot ? turnLink(prop, next, quatMul(delta, rot)) : next;
  });
}
