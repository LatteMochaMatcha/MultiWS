// 照种子色算 Material 3 的色值（2025 版配色规范，Material 3 Expressive 用的那套），写成 src/style/color.css。
//
// 用的是谷歌的 @material/material-color-utilities（只在算色值时用，不进安装包、不进项目的依赖）：
//   在随便一个临时目录里  npm install @material/material-color-utilities
//   （0.4.0 的几个文件 import 时少写了 .js，Node 直接跑会报找不到模块：把那几处补上 .js）
//   然后  $env:MCU = "<临时目录>/node_modules/@material/material-color-utilities/index.js"
//         node tools/md3-colors.mjs
//
// 改种子色、加一套配色：改下面的 SCHEMES，重跑，再把 src/view/scheme.ts 里的清单对上。
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mcuPath = process.env.MCU;
if (!mcuPath) throw new Error('先设环境变量 MCU 指到 material-color-utilities 的 index.js（见文件开头的说明）');
const {
  Hct, DynamicScheme, MaterialDynamicColors, Variant, TonalPalette, Blend,
  argbFromHex, hexFromArgb, redFromArgb, greenFromArgb, blueFromArgb,
} = await import(pathToFileURL(mcuPath).href);

/** 第一套是缺省的（没写 data-scheme 时用它），别的几套在「更多」菜单里挑 */
const SCHEMES = {
  teal: '#0d7883',
  blue: '#3a66d0',
  violet: '#6750a4',
  rose: '#c2477f',
  amber: '#b3651a',
  green: '#3d7d3a',
};

/** 另给一份「r,g,b」的角色：状态层（鼠标移上去 8%、按下 12%）和半透明的遮罩要拿它拼 rgba() */
const RGB = new Set([
  'primary', 'on_primary', 'on_surface', 'on_surface_variant', 'on_secondary_container', 'on_primary_container',
  'on_tertiary_container', 'inverse_on_surface', 'on_error', 'error', 'secondary', 'on_secondary', 'surface', 'outline',
  'on_error_container',
]);

/** 自己加的颜色（规范里没有的角色）：警告，文字识别明细里的三种底色。色相往主色靠一点，深浅照容器色的规矩取 */
const CUSTOM = { warn: '#b26a00', tag: '#c99a2e', keyword: '#7b61c4', measure: '#5d8f3a' };

const rgb = (argb) => `${redFromArgb(argb)},${greenFromArgb(argb)},${blueFromArgb(argb)}`;
const colors = new MaterialDynamicColors().allColors.filter((c) => !/palette_key|fixed|background/.test(c.name));
/** 样式里当图片用的小图标：颜色只能写死在地址里，所以跟着色值一起生成 */
const svg = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`)}")`;

function tokens(seedHex, isDark) {
  const scheme = new DynamicScheme({
    sourceColorHct: Hct.fromInt(argbFromHex(seedHex)),
    variant: Variant.TONAL_SPOT,
    contrastLevel: 0,
    isDark,
    specVersion: '2025',
    platform: 'phone',
  });
  const out = [];
  const hex = {};
  for (const c of colors) {
    const argb = c.getArgb(scheme);
    const name = c.name.replace(/_/g, '-');
    hex[name] = hexFromArgb(argb);
    out.push(`--md-${name}:${hex[name]}`);
    if (RGB.has(c.name)) out.push(`--md-${name}-rgb:${rgb(argb)}`);
  }
  const seed = argbFromHex(seedHex);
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

const names = Object.keys(SCHEMES);
const first = SCHEMES[names[0]];
let css = `/* 这份文件是 tools/md3-colors.mjs 生成的，别手改：改种子色、加配色去改那个脚本再重跑。
   Material 3 的颜色角色（--md-*）。缺省那套（${names[0]} ${first}）浅色写在 :root 上；
   深色跟着系统走，「更多」里选了浅色、深色就照选的（data-theme）。
   别的几套配色（data-scheme）由 src/view/scheme.ts 往 <html> 上写记号，深色靠它写的 data-dark。 */
:root{${tokens(first, false)}color-scheme:light}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]){${tokens(first, true)}color-scheme:dark}
}
:root[data-theme="dark"]{${tokens(first, true)}color-scheme:dark}
`;
for (const name of names.slice(1)) {
  css += `:root[data-scheme="${name}"]{${tokens(SCHEMES[name], false)}}\n`;
  css += `:root[data-scheme="${name}"][data-dark]{${tokens(SCHEMES[name], true)}}\n`;
}
const target = fileURLToPath(new URL('../src/style/color.css', import.meta.url));
writeFileSync(target, css, 'utf8');
console.log(`写好了 ${target}（${(css.length / 1024).toFixed(1)} KB，${names.length} 套配色）`);
