/**
 * 滑块旁边的数字：改成能直接打字的框。
 *
 * 每个滑块一行（.slider）里原来是「名字 + 滑块 + <output>」，<output> 里的字由各处自己写
 * （「1.00」「29%」「1.62 m」「左 30°」「离地 20 cm」「正前」……）。这里不改那些写法：
 * 把 <output> 藏起来，照它的字现做一份「前面的字 + 数字框 + 后面的字」，它一变就跟着变。
 *
 * 在框里打数字（最多两位小数），回车或点别处就生效：
 * - 框里的数和滑块自己的值差一个倍数（百分比是 100 倍，参考图身高的米和厘米也是），照现在这两个数量出来；
 * - 「左 30°」「地面以下 20 cm」这类方向写在字里的：打的数照现在的方向算，打负数是反过来；
 * - 超出滑块两头的拉回两头；
 * - 输入框和滑块共用同一套精度，把值交给滑块原来的 input、change 处理，
 *   和拖滑块走的是同一条路（撤销、重建模型都照旧）。
 */

/** 字里的第一个数：前面的字、数、后面的字 */
const NUMBER = /^([\s\S]*?)(-?\d+(?:\.\d+)?)([\s\S]*)$/;

/** 倍数只会是这几个（量出来的数带着四舍五入的误差，吸到最近的一个） */
const SCALES = [0.01, 0.1, 1, 10, 100];
const snapScale = (ratio: number) => SCALES.reduce((best, s) => (Math.abs(Math.log(ratio / s)) < Math.abs(Math.log(ratio / best)) ? s : best), 1);

function setup(row: HTMLElement) {
  const range = row.querySelector<HTMLInputElement>('input[type="range"]');
  const out = row.querySelector<HTMLOutputElement>('output');
  if (!range || !out || row.querySelector('.slider-val')) return;

  // 临时改成 any 再还原会把 7.63 吸回 7.6，重载时也一样。保留更细的原步长，
  // 粗步长的小数滑块放到百分位，整度、整厘米、整数百分比仍用整数。
  const step = Number(range.step);
  if (step > 1) range.step = '1';
  else if (step > 0.01 && step < 1) range.step = '0.01';

  const wrap = document.createElement('span');
  wrap.className = 'slider-val';
  const before = document.createElement('span');
  const box = document.createElement('input');
  box.type = 'text';
  box.className = 'slider-num';
  box.inputMode = 'decimal';
  box.autocomplete = 'off';
  box.spellcheck = false;
  box.setAttribute('enterkeyhint', 'done');
  box.setAttribute('aria-label', row.querySelector('label')?.textContent ?? '');
  const after = document.createElement('span');
  wrap.append(before, box, after);
  out.hidden = true;
  out.after(wrap);

  /** 滑块自己的值 ÷ 框里的数；还没量到时是 0 */
  let scale = 0;
  /** 框里现在显示的数（没改就不用动滑块） */
  let shown = '';

  const guess = () => (after.textContent?.includes('%') && Number(range.max) - Number(range.min) <= 4 ? 0.01 : 1);

  /** 照 <output> 里的字重摆；正在框里打字时不动它 */
  const show = (force = false) => {
    box.disabled = range.disabled;
    if (!force && document.activeElement === box) return;
    const text = out.textContent ?? '';
    const m = NUMBER.exec(text);
    const raw = Number(range.value);
    if (m) {
      before.textContent = m[1].trim();
      shown = m[2];
      after.textContent = m[3].trim();
      const num = Number(m[2]);
      if (num !== 0 && raw !== 0) scale = snapScale(Math.abs(raw / num));
    } else {
      // 没有数字的（「正前」「在地上」）：框里是 0，字放后面
      before.textContent = '';
      shown = '0';
      after.textContent = text.trim();
    }
    before.hidden = !before.textContent;
    after.hidden = !after.textContent;
    box.value = shown;
  };

  const commit = () => {
    const typed = box.value.trim().replace(/[，,]/g, '.').replace(/[−－]/g, '-');
    if (typed === shown) return show(true);
    const value = Number(typed);
    if (typed === '' || !Number.isFinite(value)) return show(true);
    const k = scale || guess();
    // 方向写在字里的（框里是正数、滑块是负的）：照现在的方向算
    const sign = Number(range.value) < 0 && Number(shown) > 0 ? -1 : 1;
    const lo = Number(range.min);
    const hi = Number(range.max);
    const next = Math.min(hi, Math.max(lo, (Math.round(value * 100) / 100) * k * sign));
    // 乘完倍数会带出 0.30000000000000004 这样的尾巴
    const clean = Number(next.toFixed(6));
    const raw = Number(range.value);
    range.value = String(clean);
    if (Number(range.value) === raw) return show(true);
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
    show(true);
  };

  // 点框里空着的地方、点单位，也是要打字
  wrap.addEventListener('click', (e) => {
    if (e.target !== box && !box.disabled) box.focus();
  });
  box.addEventListener('focus', () => box.select());
  box.addEventListener('change', commit);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
      box.select();
    } else if (e.key === 'Escape') {
      show(true);
      box.blur();
    }
    // 别让面板的快捷键（撤销、W/E 之类）吃掉框里的按键
    e.stopPropagation();
  });
  box.addEventListener('blur', () => show(true));

  new MutationObserver(() => show()).observe(out, { childList: true, characterData: true, subtree: true });
  new MutationObserver(() => show()).observe(range, { attributes: true, attributeFilter: ['disabled'] });
  show();
}

/** 页面上所有的滑块行都装上数字框（滑块都是启动时建好的，建完调一次） */
export function installSliderBoxes(root: ParentNode = document) {
  for (const row of root.querySelectorAll<HTMLElement>('.slider')) setup(row);
}
