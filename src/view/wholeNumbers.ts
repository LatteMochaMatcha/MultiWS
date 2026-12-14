import { t } from '../i18n';
import { PLACE_LIMITS } from '../model/scene';
import { type Axis, type WholeTool, type PlacementValue, placementNumber } from '../scene/wholeMove';

/** 三行共用同一份场景值。编辑中不重建输入框，避免焦点和未输完的负号丢失。 */
export function wholeNumbers(host: HTMLElement, edit: (axis: Axis, n: number) => void) {
  const rows = (['x', 'y', 'z'] as const).map(axis => {
    const name = axis.toUpperCase();
    const row = document.createElement('div');
    const label = document.createElement('label');
    const input = document.createElement('input');
    const unit = document.createElement('span');
    label.textContent = name;
    input.type = 'number';
    input.id = 'wholeValue' + name;
    label.htmlFor = input.id;
    input.step = '0.1';
    input.autocomplete = 'off';
    let current = 0;
    const reset = () => { input.value = String(current); };
    const apply = () => {
      const v = input.valueAsNumber;
      if (Number.isFinite(v) && v !== current) edit(axis, v);
      reset();
    };
    input.addEventListener('change', apply);
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { reset(); input.blur(); }
      else if (e.key === 'Enter') { e.preventDefault(); apply(); input.blur(); }
    });
    const nudge = (step: number) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = step < 0 ? '−' : '+';
      b.setAttribute('aria-label', name + (step < 0 ? ' −0.1' : ' +0.1'));
      b.onclick = () => edit(axis, current + step);
      return b;
    };
    row.append(label, nudge(-0.1), input, unit, nudge(0.1));
    host.append(row);
    return (state: PlacementValue, tool: WholeTool) => {
      const [lo, hi] = PLACE_LIMITS[axis];
      const rotation = tool === 'rotate';
      input.min = String(rotation ? -180 : lo * 100);
      input.max = String(rotation ? 180 : hi * 100);
      unit.textContent = rotation ? '°' : 'cm';
      input.setAttribute('aria-label', (rotation ? t('旋转') : t('移动')) + ' ' + name + ' (' + unit.textContent + ')');
      const v = placementNumber(state, tool, axis);
      if (current !== v || document.activeElement !== input) {
        current = v;
        reset();
      }
    };
  });
  return (state: PlacementValue, tool: WholeTool) => rows.forEach(sync => sync(state, tool));
}
