/** 和六套预设共用 2025 版的 Material 颜色算法，自定义配色首次使用时才加载。 */
import {
  Hct, DynamicScheme, MaterialDynamicColors, Variant, TonalPalette, Blend,
  argbFromHex, hexFromArgb, redFromArgb, greenFromArgb, blueFromArgb, xyzFromArgb,
} from '@material/material-color-utilities';

/** 另给一份「r,g,b」的角色：状态层（鼠标移上去 8%、按下 12%）和半透明的遮罩要拿它拼 rgba() */
const RGB = new Set([
  'primary', 'on_primary', 'on_surface', 'on_surface_variant', 'on_secondary_container', 'on_primary_container',
  'on_tertiary_container', 'inverse_on_surface', 'on_error', 'error', 'secondary', 'on_secondary', 'surface', 'outline',
  'on_error_container',
]);

/** 自己加的颜色（规范里没有的角色）：警告，文字识别明细里的三种底色。色相往主色靠一点，深浅照容器色的规矩取 */
const CUSTOM = { warn: '#b26a00', tag: '#c99a2e', keyword: '#7b61c4', measure: '#5d8f3a' };

const rgb = (argb: number) => `${redFromArgb(argb)},${greenFromArgb(argb)},${blueFromArgb(argb)}`;
const colors = new MaterialDynamicColors().allColors.filter((c) => !/palette_key|fixed|background/.test(c.name));
/** 样式里当图片用的小图标：颜色只能写死在地址里，所以跟着色值一起生成 */
const svg = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`)}")`;

export function tokens(seedHex: string, isDark: boolean, mode: 'preset' | 'custom' = 'preset') {
  const exact = mode === 'custom';
  const seed = argbFromHex(seedHex);
  const gray = redFromArgb(seed) === greenFromArgb(seed) && greenFromArgb(seed) === blueFromArgb(seed);
  // Y 的范围是 0～100。比较黑字和白字的对比度，选更清楚的那一个。
  const y = xyzFromArgb(seed)[1];
  const foreground = (y + 5) / 5 >= 105 / (y + 5) ? 0xff000000 : 0xffffffff;
  const scheme = new DynamicScheme({
    sourceColorHct: Hct.fromInt(seed),
    variant: exact && gray ? Variant.MONOCHROME : Variant.TONAL_SPOT,
    contrastLevel: 0,
    isDark,
    specVersion: '2025',
    platform: 'phone',
  });
  const out = [];
  const hex: Record<string, string> = {};
  for (const c of colors) {
    const name = c.name.replace(/_/g, '-');
    let argb = c.getArgb(scheme);
    // 自定义时填充色用原值，面板上的小字、焦点环仍用适合当前深浅的颜色。
    if (exact && name === 'primary') {
      out.push(`--md-primary-ink:${hexFromArgb(argb)}`);
      argb = seed;
    }
    if (exact && name === 'on-primary') argb = foreground;
    hex[name] = hexFromArgb(argb);
    out.push(`--md-${name}:${hex[name]}`);
    if (RGB.has(c.name)) out.push(`--md-${name}-rgb:${rgb(argb)}`);
  }
  for (const [name, custom] of Object.entries(CUSTOM)) {
    const p = TonalPalette.fromInt(Blend.harmonize(argbFromHex(custom), seed));
    if (name === 'warn') {
      const t = isDark ? [80, 20, 30, 90] : [40, 100, 90, 10];
      out.push(`--md-warn:${hexFromArgb(p.tone(t[0]))}`, `--md-on-warn:${hexFromArgb(p.tone(t[1]))}`,
        `--md-warn-container:${hexFromArgb(p.tone(t[2]))}`, `--md-on-warn-container:${hexFromArgb(p.tone(t[3]))}`);
    } else out.push(`--md-mark-${name}:${hexFromArgb(p.tone(isDark ? 30 : 88))}`);
  }
  // 3D 舞台的底色：白模是浅灰的，背景要比面板深一截才衬得出来
  const n = scheme.neutralVariantPalette;
  out.push(`--stage-top:${hexFromArgb(n.tone(isDark ? 17 : 92))}`, `--stage-bot:${hexFromArgb(n.tone(isDark ? 5 : 77))}`);
  // 勾选框里的勾、开关里的勾、下拉框的小箭头
  out.push(`--md-img-check:${svg(`<path stroke='${hex['on-primary']}' d='m5 12.5 4.5 4.5L19 7.5'/>`)}`);
  out.push(`--md-img-check-dim:${svg(`<path stroke='${hex['on-secondary-container']}' d='m5 12.5 4.5 4.5L19 7.5'/>`)}`);
  out.push(`--md-img-dash:${svg(`<path stroke='${hex['on-primary']}' d='M6 12h12'/>`)}`);
  out.push(`--md-img-caret:${svg(`<path stroke='${hex['on-surface-variant']}' stroke-width='2' d='m7 10 5 5 5-5'/>`)}`);
  return out.join(';') + ';';
}
