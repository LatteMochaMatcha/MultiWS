# 界面换成 Material 3 Expressive（2026-12-13）

整个前端的样子照 Material Design 3 Expressive 重写了一遍。只动了样式、`index.html` 里八个开关的类名、「⋯」菜单里的主题和配色；功能、每样东西在哪、`phone.ts` 管的那几个记号都没变。素体、融合算法（`src/anime/`、`src/sdf/`、`src/geometry/`）没碰。

## 怎么做的

- **手写样式，不引入 `@material/web`**：那套组件要 Lit，旧 WebView（83、110）跑不了，也不想多一个依赖。图标还是原来的线条 SVG，字体只用系统字体。
- **颜色**：`tools/md3-colors.mjs` 用谷歌的 `material-color-utilities` 照 2025 版配色规范，从一个种子色算出全部颜色角色（`--md-primary`、`--md-surface-container` ……），写成 `src/style/color.css`。那个库只在生成时用，不进项目依赖：
  ```powershell
  $env:MCU = "<material-color-utilities 的 index.js>"; node tools/md3-colors.mjs
  ```
  加一套配色、改种子色：改脚本里的 `SCHEMES`，重跑，再把 `src/view/scheme.ts` 的 `SEEDS` 对上。
- **配色和深浅**：`<html>` 上三个记号。`data-theme`（`light` / `dark`，跟随系统时不写）是原来就有的；`data-scheme` 是哪套配色（缺省的青绿不写）；`data-dark` 是现在实际是不是深色，由 `src/view/scheme.ts` 写，别的几套配色的深色靠它。
- **样式文件**：`src/style.css` 只剩一串 `@import`，内容在 `src/style/` 里：

| 文件 | 管什么 |
|---|---|
| `color.css` | 生成的颜色（别手改） |
| `tokens.css` | 圆角、动效曲线、阴影、控件尺寸；旧变量名（`--bg`、`--accent` ……）在这里指到新颜色上 |
| `controls.css` | 按钮、选项组、加减号、滑块、勾选框、开关、输入框、对话框、焦点环、按下和悬停的状态层 |
| `panel.css` | 设定面板里的东西：栏目、部件卡片、色块、微调、导出、「⋯」菜单、更新日志、新手引导 |
| `stage.css` | 3D 视图上的浮层：模式切换、视角条、提示、场景条 |
| `features.css` | 场景清单、道具、AI 窗口 |
| `touch.css` | 手指操作时放大的零碎 |
| `desktop.css` | 电脑版面（宽屏、横屏） |
| `phone.css` | 手机竖屏版面 |

## 几条写样式时的规矩

- 底色一律写 `background-color`，别写 `background` 简写：悬停、按下的那层半透明是用 `background-image` 叠上去的，简写会把它冲掉。每种控件把自己的文字色写在 `--st`（「r,g,b」）里，状态层照它上色。
- 按钮的圆角写成具体数值（`--ctl-r`，高度的一半），按下去变成 `--md-sm`，这样才有「圆角收一下」的过渡；写 `999px` 过渡不出来。
- 控件高度用 `--ctl`（鼠标 32、手指 40），别写死。
- 滑块是纯样式做的（把手的 `border-image` 画出两段轨道），没有脚本；Firefox 是同一个办法写在 `::-moz-range-thumb` 上。
- 切换按钮组（`.seg`，还有顶上的 `.mode`）是用户点名要的例外，不照 M3E 的「连在一起的按钮组」：整排是一道下凹的槽（`tokens.css` 的 `--groove*`，深色靠 `data-dark`），没选的几格透明、中间隔一道细线，选中的那格是 `::before` 画的一颗凸起的主色药丸（四边缩进 2px）。别的控件都还是 M3E 的样子，别把下凹式用到别处。
- 滑块旁边的数字框是 `src/view/sliderBox.ts` 统一加的：各处照旧往 `<output>` 里写字，它把 `<output>` 藏起来，照那行字摆出「前面的字 + 数字框 + 后面的字」。新加滑块照 `.slider > label + input[type=range] + output` 写就自动有；启动之后才现做的滑块要自己再调一次 `installSliderBoxes(那一块)`。
- 要兼顾 Chrome 80～83：不用 `:is()`、`:where()`、`color-mix()`、`inset`、媒体查询的 `<=` 写法；`:has()` 只能单独一条规则或者包在 `@supports selector(:has(a))` 里（混在逗号列表里整条都会失效）。

## 验过什么

- `npx tsc --noEmit`、`npx vitest run tests/i18n.test.ts`、`node tools/i18n-keys.mjs`（不缺译文）。
- 无界面 Chrome 154 和 121 截图逐栏看过：电脑（1440×900、900×700）、手机竖屏（390×844）、矮横屏（844×390）、平板竖屏（768×1024），造型和摆姿势各栏、「⋯」菜单、导出、导出 VRM 的对话框、AI 窗口、新手引导，浅色和深色，六套配色里的三套，中、英、日文。

## 没验的

- Chromium 83（上次用的那份已经不在了，重新下载要先问）；真机、打包后的 exe 和 apk。
- Firefox 里滑块的样子。
- 3D 视图里的颜色（选中部件的青色、关节圆点）没跟着配色换，还是原来的。
