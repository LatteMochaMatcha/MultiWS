import { getSupportedThinkingLevels, type Model } from '@earendil-works/pi-ai';
import { t } from '../i18n';
import type { WorkshopModel } from './catalog';
import { THINKING, type Thinking } from './settings';

/** 用 pi 的模型表作准，再去掉实际请求里没有区别的档位。 */
function levelsFor(model: WorkshopModel): Thinking[] {
  if (!model.reasoning) return ['off'];
  let levels = getSupportedThinkingLevels(model);
  if (model.api === 'google-generative-ai' && model.thinkingSource !== 'provider') {
    const id = model.id;
    // 2.5 Pro 的最低预算为 128。手填和列表里新出现的型号可能没有 pi 的档位表。
    if (/^gemini-2\.5-pro\b/.test(id)) levels = levels.filter((v) => v !== 'off');
    if (id === 'gemini-pro-latest' || /^gemini-(?:3(?:\.\d+)?-pro|4-)\b/.test(id)) {
      levels = levels.filter((v) => v !== 'off' && v !== 'minimal');
    }
    if (/^gemini-3-pro\b/.test(id)) levels = levels.filter((v) => v !== 'medium');
    if (/^gemini-(?:3(?:\.\d+)?-flash|flash(?:-lite)?-latest)\b/.test(id)) levels = levels.filter((v) => v !== 'off');
  }
  if (model.api === 'openai-completions') {
    const compat = (model as Model<'openai-completions'>).compat;
    const format = compat?.thinkingFormat;
    if (format === 'qwen-chat-template' || format === 'chat-template' || format === 'string-thinking' ||
        (compat?.supportsReasoningEffort === false && format && ['deepseek', 'qwen', 'zai', 'together'].includes(format))) {
      const on = levels.includes('high') ? 'high' : levels.find((v) => v !== 'off');
      return levels.filter((v) => v === 'off' || v === on);
    }
  }
  const wire = (v: Thinking) => model.thinkingLevelMap?.[v] ?? v;
  return levels.filter((v, i) => levels.findIndex((other) => wire(other) === wire(v)) === i);
}

/** 设置页、对话、测试连接共用。保留偏好，换回原模型时仍能用原档位。 */
export function thinkingPlan(model: WorkshopModel, wanted: Thinking) {
  const levels = levelsFor(model);
  const level = levels.find((v) => THINKING.indexOf(v) >= THINKING.indexOf(wanted)) ?? levels.at(-1) ?? 'off';
  const reasoning = level === 'off' ? undefined : level;
  // pi 1.5.2 漏认了 Pro 别名，浅、中、深都变成了 thinkingBudget: -1。
  // 保留原型号、工具和其它请求参数，只在 Google SDK 序列化前替换互斥的预算字段。
  const useLevel = model.api === 'google-generative-ai' && (model.id === 'gemini-pro-latest' ||
    (model.thinkingSource === 'provider' && !model.id.startsWith('gemini-2.5-')));
  const onPayload = useLevel && reasoning ? (payload: unknown) => {
    const params = payload as { config: { thinkingConfig?: { includeThoughts?: boolean; thinkingLevel?: string } } };
    params.config.thinkingConfig = { includeThoughts: true, thinkingLevel: reasoning.toUpperCase() };
  } : undefined;
  return { levels, level, reasoning, onPayload };
}

export function thinkingLabel(level: Thinking, levels: Thinking[]): string {
  if (levels.length === 2 && levels[0] === 'off' && level !== 'off') return t('开启思考');
  return {
    off: t('关闭思考'), minimal: t('极浅'), low: t('浅'), medium: t('中等思考'), high: t('深度思考'), xhigh: t('更深'), max: t('最高'),
  }[level];
}
