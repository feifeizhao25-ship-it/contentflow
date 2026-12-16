/**
 * 单平台改写。语气调整只改已有用词，不新增事实。
 * 模型未配置时走本地规则，额度为 0。
 */
import { adaptBodyForPlatform, platformRule, platformTitleLimit, type PlatformVariant } from './platform-adaptation';

export type VariantTone = 'colloquial' | 'professional' | 'shorter';

const COLLOQUIAL: Array<[RegExp, string]> = [[/因此/g, '所以'], [/然而/g, '不过'], [/此外/g, '另外']];
const PROFESSIONAL: Array<[RegExp, string]> = [[/所以/g, '因此'], [/不过/g, '然而'], [/另外/g, '此外']];

export function retoneText(text: string, tone: VariantTone): string {
  if (tone === 'shorter') {
    const parts = text.split(/(?<=[。！？\n])/);
    if (parts.length < 2) return text.slice(0, Math.max(1, Math.ceil(text.length * 0.6)));
    return parts.slice(0, Math.max(1, Math.ceil(parts.length / 2))).join('').trim();
  }
  const pairs = tone === 'colloquial' ? COLLOQUIAL : PROFESSIONAL;
  return pairs.reduce((current, [pattern, next]) => current.replace(pattern, next), text);
}

export function adaptOnePlatform(body: string, platform: string, topic = '', tone?: VariantTone, title = ''): PlatformVariant & { max_chars: number; max_title: number; tag_limit: number; unofficial: true } {
  const source = tone ? retoneText(body, tone) : body;
  const variant = adaptBodyForPlatform(source, platform, topic);
  const rule = platformRule(platform);
  return { ...variant, title, max_chars: rule.maxChars, max_title: platformTitleLimit(platform), tag_limit: rule.tags, unofficial: true };
}

export function countVariantSignals(body: string) {
  const hashtags = body.match(/#[^\s#]{1,30}/g) ?? [];
  const labelKept = /AI\s*生成|人工智能生成|本内容由 AI 生成/.test(body);
  return { charCount: body.length, hashtagCount: hashtags.length, labelKept };
}
