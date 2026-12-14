/** 画笔拖动时只画轨迹，松手才提交一次重建和一次撤销。 */
import { Plane, Vector3, type Raycaster } from 'three';
import type { Figure } from '../geometry/figure';
import { type V3, len, lerp, sub } from '../geometry/vec';
import { t } from '../i18n';
import { BRUSHES, type Brush, MAX_DABS, addStroke, makeStroke } from '../model/sculpt';
import type { BodySpec } from '../model/spec';
import type { FusedModel } from './fusedModel';
import type { Viewport } from './viewport';

const labels: Record<Brush, string> = {
  inflate: t('膨胀'), shrink: t('收缩'), smooth: t('平滑'), grab: t('拉伸'),
  fuse: t('融合'), separate: t('分离'), freeze: t('冻结区域'), thaw: t('解冻区域'),
};

const hints: Record<Brush, string> = {
  inflate: t('沿表面向外鼓起。'),
  shrink: t('让局部向内收。'),
  smooth: t('柔化表面起伏和接缝。'),
  grab: t('按住一个点，朝屏幕上的目标方向拉动。'),
  fuse: t('在两个部件的交界处填平浅缝。'),
  separate: t('在两个部件的交界处压出窄槽。'),
  freeze: t('蓝色区域受保护，后续笔触会避开它。'),
  thaw: t('擦掉蓝色保护区域，保留原有雕刻。'),
};

interface Options {
  viewport: Viewport;
  fused: FusedModel;
  read(): BodySpec;
  figure(): Figure | null;
  shapeMode(): boolean;
  enter(): void;
  save(spec: BodySpec): void;
  warn(message: string): void;
  ray(e: PointerEvent): Raycaster | null;
  pick(point: V3): string | null;
}

interface Drag {
  pointer: number;
  original: BodySpec;
  kind: Brush;
  radius: number;
  strength: number;
  mirror: boolean;
  path: V3[];
  plane: Plane;
  delta?: V3;
}

export function sculptPanel(o: Options) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const panel = get('sculptTools');
  const select = get<HTMLSelectElement>('brushKind');
  const button = get<HTMLButtonElement>('btnBrush');
  const radius = get<HTMLInputElement>('brushRadius');
  const power = get<HTMLInputElement>('brushPower');
  const mirror = get<HTMLInputElement>('brushMirror');
  const kind = () => select.value as Brush;
  for (const id of BRUSHES) select.add(new Option(labels[id], id));
  const { viewport, fused } = o;
  const dom = viewport.renderer.domElement;
  const layer = document.createElement('div');
  layer.className = 'brushTrail';
  layer.hidden = true;
  layer.setAttribute('aria-hidden', 'true');
  const cursor = document.createElement('i');
  cursor.hidden = true;
  layer.append(cursor);
  dom.parentElement!.append(layer);
  let active = false;
  let drag: Drag | null = null;
  const allowed = () => o.shapeMode() && o.read().meshMode === 'fused' && o.read().bodyStyle !== 'character' && !o.read().wholeFreeze;
  function cancel() {
    if (drag && dom.hasPointerCapture(drag.pointer)) dom.releasePointerCapture(drag.pointer);
    drag = null;
    layer.replaceChildren(cursor);
    cursor.hidden = true;
  }
  function settings() {
    get('brushRadiusOut').textContent = radius.value + ' cm';
    get('brushPowerOut').textContent = power.value + '%';
    get('brushHint').textContent = hints[kind()];
    power.disabled = kind() === 'freeze' || kind() === 'thaw';
    if (power.disabled) get('brushPowerOut').textContent = '100%';
  }
  function sync() {
    const spec = o.read();
    panel.hidden = spec.meshMode !== 'fused' || spec.bodyStyle === 'character';
    button.disabled = !allowed();
    if (button.disabled) active = false;
    if (!active || (drag && drag.original !== spec)) cancel();
    panel.classList.toggle('active', active);
    dom.parentElement!.classList.toggle('sculpting', active);
    button.textContent = active ? t('退出雕刻') : t('开始雕刻');
    button.setAttribute('aria-pressed', String(active));
    layer.hidden = get('brushSettings').hidden = !active;
    const count = spec.sculpt?.length ?? 0;
    get('brushHistory').hidden = !count;
    get('brushCount').textContent = t('{n} 笔', { n: count });
    for (const id of ['brushUndo', 'brushClear']) get<HTMLButtonElement>(id).disabled = button.disabled;
    settings();
    fused.showMask(active);
  }
  function stop() {
    if (!active) return;
    active = false;
    sync();
  }
  button.addEventListener('click', () => {
    if (active) return stop();
    if (!allowed()) return;
    o.enter();
    active = true;
    sync();
  });
  for (const input of [select, radius, power]) input.addEventListener('input', settings);
  for (const id of ['brushUndo', 'brushClear']) get(id).addEventListener('click', () => {
    const spec = o.read();
    if (!allowed() || !spec.sculpt?.length) return;
    cancel();
    const { sculpt, ...rest } = spec;
    o.save(id === 'brushClear' || sculpt.length === 1 ? rest : { ...rest, sculpt: sculpt.slice(0, -1) });
  });

  function ring(e: PointerEvent, at: Vector3, r: number, trail: boolean) {
    const rect = dom.getBoundingClientRect();
    const right = new Vector3().setFromMatrixColumn(viewport.camera.matrixWorld, 0);
    const edge = at.clone().addScaledVector(right, r).project(viewport.camera);
    const size = Math.abs(edge.x - at.clone().project(viewport.camera).x) * rect.width;
    cursor.hidden = false;
    cursor.style.width = cursor.style.height = size + 'px';
    cursor.style.left = e.clientX - rect.left + 'px';
    cursor.style.top = e.clientY - rect.top + 'px';
    if (trail) layer.append(cursor.cloneNode());
  }

  const hit = (ray: Raycaster) => ray.intersectObject(fused.sculptTarget, false)[0]?.point;
  function take(e: PointerEvent) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  dom.addEventListener('pointerdown', (e) => {
    if (!active || !allowed() || e.button !== 0) return;
    if (drag) return take(e);
    const ray = o.ray(e);
    const point = ray && hit(ray);
    if (!point) return;
    take(e);
    if (!fused.caughtUp || !fused.root.visible || !fused.root.parent?.visible) {
      o.warn(t('网格正在更新，请稍后再画。'));
      return;
    }
    const brush = e.shiftKey ? 'smooth' : kind();
    const normal = viewport.camera.getWorldDirection(new Vector3());
    drag = {
      pointer: e.pointerId, original: o.read(), kind: brush, radius: Number(radius.value) / 100,
      strength: brush === 'freeze' || brush === 'thaw' ? 1 : Number(power.value) / 100, mirror: mirror.checked,
      path: [point.toArray()], plane: new Plane().setFromNormalAndCoplanarPoint(normal, point),
    };
    dom.setPointerCapture(e.pointerId);
    ring(e, point, drag.radius, true);
  }, true);

  function trace(e: PointerEvent, d: Drag) {
    const ray = o.ray(e);
    if (!ray) return;
    if (d.kind === 'grab') {
      const target = ray.ray.intersectPlane(d.plane, new Vector3());
      if (!target) return;
      d.delta = sub(target.toArray(), d.path[0]);
      ring(e, target, d.radius, false);
      return;
    }
    const point = hit(ray);
    if (!point) return;
    const from = d.path[d.path.length - 1];
    const to: V3 = point.toArray();
    const dist = len(sub(to, from));
    if (dist < d.radius * 0.16) return;
    // 跨过轮廓或跳到背后的另一条肢体时不在中间补点。
    const steps = dist > d.radius * 1.5 ? 1 : Math.ceil(dist / (d.radius * 0.32));
    for (let i = 1; i <= steps && d.path.length <= MAX_DABS; i++) d.path.push(lerp(from, to, i / steps));
    ring(e, point, d.radius, layer.childElementCount < 240);
  }
  dom.addEventListener('pointermove', (e) => {
    if (!active) return;
    if (drag) {
      take(e);
      if (e.pointerId === drag.pointer) trace(e, drag);
    } else if (!e.buttons) ring(e, viewport.controls.target, Number(radius.value) / 100, false);
    else cursor.hidden = true;
  }, true);
  dom.addEventListener('pointerleave', () => { cursor.hidden = true; });
  dom.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    take(e);
    const d = drag;
    trace(e, d);
    cancel();
    const figure = o.figure();
    if (!figure || !allowed() || d.original !== o.read() || (d.kind === 'grab' && (!d.delta || len(d.delta) < 0.0005))) return;
    const stroke = makeStroke(figure, o.pick, d.kind, d.radius, d.strength, d.path, d.mirror, d.delta);
    if (!stroke.points.length) return o.warn(t('请在融合的身体表面落笔。'));
    const next = addStroke(d.original, stroke);
    if (next === d.original) return o.warn(t('笔迹点数达到上限，请缩短这一笔或移除旧笔迹。'));
    o.save(next);
  }, true);
  for (const event of ['pointercancel', 'lostpointercapture'] as const) dom.addEventListener(event, (e) => {
    if (drag?.pointer === e.pointerId) cancel();
  }, true);
  window.addEventListener('blur', cancel);
  return { sync, stop, get active() { return active; } };
}
