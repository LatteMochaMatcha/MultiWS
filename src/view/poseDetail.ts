import { t } from '../i18n';
import { angles, type DetailSettings, fixedPivot, limbOwners, type LinkTarget, type Pivot } from '../pose/detail';
import type { Handle } from '../pose/handles';
import type { PoseState } from '../pose/rig';
import { lockedBone } from '../pose/solve';
import type { Solver } from '../pose/solver';
import '../style/poseDetail.css';

interface Controls {
  rebuild(): void;
  pick(h: Handle): void;
  angle(axis: number, value: number): void;
  copy(): void;
  lock(names: string[], on: boolean): void;
  correct(strength: number): void;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}
function button(label: string, run: () => void, active?: boolean) {
  const b = node('button', label, 'btn');
  b.type = 'button';
  b.onclick = run;
  if (active !== undefined) b.setAttribute('aria-pressed', String(active));
  return b;
}
function check(label: string, value: boolean, run: (on: boolean) => void) {
  const el = node('label', '', 'check');
  const input = node('input');
  input.type = 'checkbox';
  input.checked = value;
  input.onchange = () => run(input.checked);
  el.append(input, label);
  return el;
}
function number(label: string, value: number, run: (v: number) => void, min = -180, max = 180) {
  const input = node('input');
  input.type = 'number';
  input.setAttribute('aria-label', label);
  input.min = String(min);
  input.max = String(max);
  input.step = 'any';
  const reset = () => { input.value = String(Math.round(value * 10) / 10); };
  reset();
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') reset();
    if (e.key === 'Enter' || e.key === 'Escape') input.blur();
  };
  input.onchange = () => {
    if (!Number.isFinite(input.valueAsNumber)) return reset();
    value = Math.max(min, Math.min(max, input.valueAsNumber));
    reset();
    run(value);
  };
  return input;
}
function row(...items: (Node | string)[]) {
  const el = node('div', '', 'detail-row');
  el.append(...items);
  return el;
}

/** 只按实际父子关系展开，未提供控制点的过渡骨不占一层。 */
function boneTree(solver: Solver, handles: Handle[], picked: Handle | undefined, pick: Controls['pick']) {
  const root = node('div', '', 'bone-tree');
  const byBone = new Map<number, Handle>();
  for (const h of handles) if (!byBone.has(h.turn)) byBone.set(h.turn, h);
  const children = new Map<number, Handle[]>();
  for (const [j, h] of byBone) {
    let p = solver.rig.parent[j];
    while (p >= 0 && !byBone.has(p)) p = solver.rig.parent[p];
    if (!children.has(p)) children.set(p, []);
    children.get(p)!.push(h);
  }
  const append = (parent: HTMLElement, j: number) => {
    for (const h of children.get(j) ?? []) {
      const b = button(h.label, () => pick(h), h.turn === picked?.turn);
      b.title = solver.rig.names[h.turn];
      b.dataset.bone = b.title;
      if (!children.has(h.turn)) { parent.append(b); continue; }
      const branch = node('details');
      const title = node('summary');
      title.append(b);
      branch.append(title);
      append(branch, h.turn);
      branch.open = h.turn === solver.rig.hips || !!branch.querySelector('[aria-pressed=true]');
      parent.append(branch);
    }
  };
  append(root, -1);
  return root;
}

export function poseDetailPanel(top: HTMLElement, joint: HTMLElement, controls: Controls) {
  const open = new Set<string>();
  let cache: { solver: Solver; handles: Handle[]; picked?: Handle; state: PoseState; settings: DetailSettings; strength: number } | undefined;
  const fold = (key: string, label: string, ...items: HTMLElement[]) => {
    const d = node('details');
    d.open = open.has(key);
    d.ontoggle = () => {
      if (d.isConnected) d.open ? open.add(key) : open.delete(key);
    };
    d.append(node('summary', label), ...items);
    return d;
  };
  return (solver: Solver, handles: Handle[], picked: Handle | undefined, state: PoseState, settings: DetailSettings, strength: number) => {
    if (cache && cache.solver === solver && cache.handles === handles && cache.picked === picked &&
      cache.state === state && cache.strength === strength && cache.settings === settings) return;
    cache = { solver, handles, picked, state, settings, strength };
    const { mode, fk, sync, targets } = settings;
    const { limbs } = solver;
    const pro = mode === 'pro';
    const modes = { simple: t('简易'), fine: t('精细'), pro: t('专业') };
    top.replaceChildren(row(...(Object.keys(modes) as (keyof typeof modes)[]).map(key =>
      button(modes[key], () => { settings.mode = key; controls.rebuild(); }, mode === key))));
    joint.replaceChildren();
    joint.hidden = !picked || mode === 'simple';
    if (mode === 'simple' && !solver.lockedBones?.size) return;
    if (mode !== 'simple') {
      top.append(check(t('只显示选中肢体的圆点'), settings.focus, on => { settings.focus = on; controls.rebuild(); }));
      top.append(fold('tree', t('骨骼层级'), boneTree(solver, handles, picked, controls.pick)));
    }
    if (mode !== 'simple' && strength >= 0) {
      top.append(row(t('姿势关节修正'), number(t('姿势关节修正'), strength * 100, n => controls.correct(n / 100), 0, 100), '%'));
      top.append(node('p', t('提高数值可分散四肢扭转，修正肩胛和臀腿轮廓。'), 'note'));
    }
    const label = (i: number) => {
      const l = limbs[i];
      return (l.side > 0 ? t('左') : l.side < 0 ? t('右') : t('中')) + ' ' + (l.kind === 'arm' ? t('手臂') : t('腿')) + ' ' + (l.pair + 1);
    };
    const locked = (i: number) => !!solver.lockedBones?.has(limbs[i].end);
    if (limbs.length) {
      const count = limbs.filter((_, i) => locked(i)).length;
      const locks = fold('locks', t('分肢锁定') + (count ? ' · ' + count : ''));
      limbs.forEach((l, i) => {
        const pair = limbs.filter(a => l.kind === a.kind && l.pair === a.pair && l.side && l.side === -a.side);
        const line = row(check(label(i), locked(i), on => controls.lock([l.name], on)));
        if (pair.length && l.side > 0) {
          const both = locked(i) && !!solver.lockedBones?.has(pair[0].end);
          line.append(button(both ? t('解锁这对') : t('锁定这对'), () => controls.lock([l.name, pair[0].name], !both)));
        }
        locks.append(line);
      });
      top.append(locks);
    }
    if (!picked || mode === 'simple') return;
    const i = limbOwners(solver)[picked.turn], l = limbs[i];
    if (pro && l) {
      const toggle = (on: boolean) => { on ? fk.add(l.name) : fk.delete(l.name); controls.rebuild(); };
      joint.append(row(button(t('IK 拖末端'), () => toggle(false), !fk.has(l.name)), button(t('FK 逐节转'), () => toggle(true), fk.has(l.name))));
    }
    if (l?.kind === 'leg' && picked.turn === l.end && !solver.hands.some(hand => hand.bone === l.end)) {
      const pivots = { ankle: t('脚踝'), heel: t('脚跟'), ball: t('前脚掌') };
      joint.append(row(t('支点'), ...(Object.keys(pivots) as Pivot[]).map(k => button(pivots[k], () => {
        settings.pivot.set(l.name, k);
        controls.rebuild();
      }, k === (settings.pivot.get(l.name) ?? 'ankle')))));
    }
    const a = angles(solver, state, picked, settings);
    const axes = node('div', '', 'detail-axes');
    axes.append(node('strong', fixedPivot(solver, picked, settings) ? t('绕支点的脚部角度') : t('局部角度')));
    a.forEach((v, axis) => {
      const name = a.length === 1 ? t('弯曲') : 'XYZ'[axis];
      const edit = (n: number) => controls.angle(axis, n);
      const input = number(name, v, edit);
      input.dataset.axis = String(axis);
      axes.append(row(name, button('−1°', () => edit(v - 1)), input, button('+1°', () => edit(v + 1)), button('0°', () => edit(0))));
    });
    joint.append(axes);
    if (!pro || !l) return;
    const others = limbs.map((_, k) => k).filter(k => k !== i && limbs[k].kind === l.kind && !lockedBone(solver, limbs[k].end));
    if (!others.length) return;
    const links = fold('links', t('复制与同步'));
    const dest = targets.get(l.name) ?? new Map<string, LinkTarget>();
    targets.set(l.name, dest);
    links.append(node('p', t('勾选目标肢体。偏移量加在上臂或大腿的局部 X 轴上。'), 'note'));
    const copy = button(t('复制到所选肢体'), controls.copy);
    const update = () => { copy.disabled = !others.some(k => dest.has(limbs[k].name)); };
    for (const k of others) {
      const other = limbs[k], key = other.name;
      const opt = dest.get(key) ?? { mirror: other.side !== l.side, offset: 0 };
      const target = check(label(k), dest.has(key), on => { on ? dest.set(key, opt) : dest.delete(key); update(); });
      links.append(row(target, check(t('镜像'), opt.mirror, on => { opt.mirror = on; }),
        number(t('偏移角度'), opt.offset, n => { opt.offset = n; }), '°'));
    }
    update();
    links.append(row(copy, check(t('跟随本肢体'), sync.has(l.name), on => { on ? sync.add(l.name) : sync.delete(l.name); })));
    joint.append(links);
  };
}
