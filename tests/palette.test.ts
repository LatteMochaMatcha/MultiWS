import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tokens } from '../src/view/palette';

describe('自定义 Material 配色', () => {
  const css = readFileSync('src/style/color.css', 'utf8');

  it.each(['#0d7883', '#3a66d0', '#6750a4', '#c2477f', '#b3651a', '#3d7d3a'])('输入预设色 %s，深浅两套和静态表一致', (seed) => {
    expect(css.includes(tokens(seed, false))).toBe(true);
    expect(css.includes(tokens(seed, true))).toBe(true);
  });

  it.each([
    ['#ff0000', '255,0,0', '#000000'],
    ['#880000', '136,0,0', '#ffffff'],
    ['#ffffff', '255,255,255', '#000000'],
    ['#000000', '0,0,0', '#ffffff'],
    ['#999999', '153,153,153', '#000000'],
    ['#00ffee', '0,255,238', '#000000'],
  ])('自定义 %s 保留原色，深浅两套文字和图标都清楚', (seed, rgb, foreground) => {
    const light = tokens(seed, false, 'custom'), dark = tokens(seed, true, 'custom');
    expect(light).not.toBe(dark);
    for (const sheet of [light, dark]) {
      expect(sheet).not.toMatch(/NaN|undefined/);
      expect(sheet).toContain(`--md-primary:${seed};`);
      expect(sheet).toContain(`--md-primary-rgb:${rgb};`);
      expect(sheet).toContain(`--md-on-primary:${foreground};`);
      expect(sheet).toMatch(/--md-primary-ink:#[0-9a-f]{6};/);
      const check = sheet.match(/--md-img-check:url\("([^"]+)"\)/)?.[1] ?? '';
      expect(decodeURIComponent(check)).toContain(`stroke='${foreground}'`);
      expect(sheet).toMatch(/--stage-top:#[0-9a-f]{6};/);
      expect(sheet).toMatch(/--md-on-surface:#[0-9a-f]{6};/);
    }
  });
});
