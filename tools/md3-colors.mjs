// node tools/md3-colors.mjs：用和自定义配色相同的算法生成六套预设。
// 0.4.0 部分内部导入省略了 .js，交给项目已有的 Vite 解析，和浏览器端保持一致。
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true }, ssr: { noExternal: ['@material/material-color-utilities'] },
});
const { tokens } = await server.ssrLoadModule('/src/view/palette.ts').finally(() => server.close());

/** 第一套是缺省的（没写 data-scheme 时用它），别的几套在「更多」菜单里挑 */
const SCHEMES = {
  teal: '#0d7883',
  blue: '#3a66d0',
  violet: '#6750a4',
  rose: '#c2477f',
  amber: '#b3651a',
  green: '#3d7d3a',
};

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
