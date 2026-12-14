/**
 * 配色：界面用哪一套 Material 3 颜色。
 *
 * 每一套的全部颜色都在 src/style/color.css 里（tools/md3-colors.mjs 照种子色算出来的），
 * 这里只管往 <html> 上写两个记号：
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
const root = document.documentElement;
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

let scheme: Scheme = SCHEMES[0];
try {
  const saved = localStorage.getItem(KEY) as Scheme | null;
  if (saved && SCHEMES.includes(saved)) scheme = saved;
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
  const buttons = SCHEMES.map((name) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.style.backgroundColor = SEEDS[name];
    button.title = LABEL[name];
    button.setAttribute('aria-label', LABEL[name]);
    button.addEventListener('click', () => {
      scheme = name;
      try {
        localStorage.setItem(KEY, scheme);
      } catch {
        // 存不了也照样换
      }
      apply();
      sync();
    });
    host.append(button);
    return button;
  });
  const sync = () => {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(SCHEMES[i] === scheme)));
  };
  sync();
}

// 旧内核的 MediaQueryList 没有 addEventListener，只有 addListener
if (systemDark.addEventListener) systemDark.addEventListener('change', apply);
else systemDark.addListener(apply);
apply();
