/**
 * 配色：界面用哪一套 Material 3 颜色。
 *
 * 预设在 src/style/color.css 里，自定义用同一个算法按需生成。<html> 上两个记号：
 *   data-scheme  用哪一套；缺省那套（第一个）不写
 *   data-dark    现在实际是不是深色。缺省那套的深色靠媒体查询就够，别的几套要靠这个记号，
 *                所以「跟随系统」时系统一换深浅就得重写
 * 记在这台设备上，不进配置。
 */
import { t } from '../i18n';

/** 和 tools/md3-colors.mjs 的 SCHEMES 一一对上：名字、种子色（色块就用它上色） */
const SEEDS = {
  teal: '#0d7883',
  blue: '#3a66d0',
  violet: '#6750a4',
  rose: '#c2477f',
  amber: '#b3651a',
  green: '#3d7d3a',
} as const;

export type Scheme = keyof typeof SEEDS;
export const SCHEMES = Object.keys(SEEDS) as Scheme[];

const LABEL: Record<Scheme, string> = {
  teal: t('青绿'),
  blue: t('蓝'),
  violet: t('紫'),
  rose: t('玫红'),
  amber: t('琥珀'),
  green: t('绿'),
};

const KEY = 'oc-basemesh-scheme';
const CUSTOM_KEY = 'oc-basemesh-custom-color';
type Choice = Scheme | 'custom';

/** 只接收六位 RGB，存储和输入使用同一个入口。 */
function readColor(value: string | null): string | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(value?.trim() ?? '');
  return match ? '#' + match[1].toLowerCase() : null;
}
const root = document.documentElement;
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

let scheme: Choice = SCHEMES[0];
let seed: string = SEEDS.violet;
try {
  const saved = localStorage.getItem(KEY);
  const custom = readColor(localStorage.getItem(CUSTOM_KEY));
  if (custom) seed = custom;
  if (saved === 'custom' && custom) scheme = saved;
  else if (SCHEMES.includes(saved as Scheme)) scheme = saved as Scheme;
} catch {
  // 读不到就用缺省那套
}

/** 主题：跟随系统 / 浅色 / 深色，和 main.ts 里的 Theme 是同一组值 */
type Theme = 'auto' | 'light' | 'dark';
let theme: Theme = 'auto';

function apply() {
  if (scheme === SCHEMES[0]) delete root.dataset.scheme;
  else root.dataset.scheme = scheme;
  const dark = theme === 'dark' || (theme === 'auto' && systemDark.matches);
  if (dark) root.dataset.dark = '';
  else delete root.dataset.dark;
}

/** 主题换了（main.ts 的 applyTheme 调）：深浅记号跟着重写 */
export function syncSchemeTheme(next: Theme) {
  theme = next;
  apply();
}

/** 在 host 里现做一排色块，点哪个用哪套 */
export function installSchemePicker(host: HTMLElement) {
  const picker = document.getElementById('schemeColor') as HTMLInputElement;
  const hex = document.getElementById('schemeHex') as HTMLInputElement;
  const custom = document.getElementById('btnSchemeCustom')!;
  const hint = document.getElementById('schemeHint')!;
  const help = hint.textContent;
  const style = document.createElement('style');
  document.head.append(style);
  let rendered = '';
  let timer = 0;
  function message(error?: string) {
    hint.textContent = error ?? help;
    hint.classList.toggle('error', !!error);
  }
  // 两种深浅一次算好。加载期间切回预设或改了颜色时，丢掉过期结果。
  async function renderColor(color: string) {
    if (rendered === color) return;
    try {
      const { tokens } = await import('./palette');
      if (scheme !== 'custom' || seed !== color) return;
      const selector = 'html:root[data-scheme="custom"]';
      if (rendered === color) return;
      style.textContent = `${selector}{${tokens(color, false, 'custom')}}${selector}[data-dark]{${tokens(color, true, 'custom')}}`;
      rendered = color;
    } catch {
      if (scheme === 'custom' && seed === color) message(t('配色加载失败，请重新选择或切回预设。'));
    }
  }
  function choose(next: Choice, color = seed, source: 'picker' | 'typing' | 'commit' = 'commit') {
    window.clearTimeout(timer);
    scheme = next;
    seed = color;
    hex.removeAttribute('aria-invalid');
    message();
    if (source !== 'picker') {
      try {
        localStorage.setItem(CUSTOM_KEY, color);
        localStorage.setItem(KEY, next);
      } catch {
        // 存不了也照样换
      }
    }
    sync(source === 'typing');
    apply();
    if (next === 'custom') {
      if (source === 'picker') timer = window.setTimeout(() => void renderColor(color), 70);
      else void renderColor(color);
    }
  }
  const buttons = SCHEMES.map((name) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.style.backgroundColor = SEEDS[name];
    button.title = LABEL[name];
    button.setAttribute('aria-label', LABEL[name]);
    button.addEventListener('click', () => choose(name));
    host.append(button);
    return button;
  });
  const sync = (editing = false) => {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(SCHEMES[i] === scheme)));
    custom.setAttribute('aria-pressed', String(scheme === 'custom'));
    if (picker.value !== seed) picker.value = seed;
    if (!editing) hex.value = seed.toUpperCase();
  };
  function commitHex() {
    const color = readColor(hex.value);
    if (!color) {
      hex.setAttribute('aria-invalid', 'true');
      message(t('请输入六位色号，例如 #6750A4。'));
      return;
    }
    choose('custom', color);
  }
  custom.addEventListener('click', commitHex);
  picker.addEventListener('input', () => choose('custom', picker.value, 'picker'));
  picker.addEventListener('change', () => choose('custom', picker.value));
  let before = { scheme, seed };
  hex.addEventListener('focus', () => {
    before = { scheme, seed };
    hex.select();
  });
  // 六位输齐就生效。不要把格式化后的色号写回正在编辑的框，否则光标会跳到末尾。
  hex.addEventListener('input', () => {
    hex.removeAttribute('aria-invalid');
    message();
    const color = readColor(hex.value);
    if (color) choose('custom', color, 'typing');
  });
  hex.addEventListener('change', commitHex);
  hex.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      commitHex();
      before = { scheme, seed };
      hex.select();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      choose(before.scheme, before.seed);
      hex.blur();
    }
  });
  sync();
  if (scheme === 'custom') void renderColor(seed);
}

// 旧内核的 MediaQueryList 没有 addEventListener，只有 addListener
if (systemDark.addEventListener) systemDark.addEventListener('change', apply);
else systemDark.addListener(apply);
apply();
