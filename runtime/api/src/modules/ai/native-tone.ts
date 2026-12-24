/**
 * 国内版「去 AI 味重写」与「平台原生语感评分」。
 * 纯规则处理，不额外调用模型、不扣额度。重写后仍保留显式 AI 标识。
 * 不宣称可以绕过平台检测，也不删除或隐藏人工智能生成标识。
 */
import { AI_TEXT_LABEL, labelAiGeneratedText } from '../../common/ai-content-label';
import { canonicalPlatform } from '../../common/platform-canonical';
import { adaptBodyForPlatform, platformRule } from './platform-adaptation';

function tonePlatform(platform: string): string {
  return canonicalPlatform(platform) || 'xhs';
}

export const NATIVE_TONE_PLATFORMS = ['xhs', 'douyin', 'bilibili', 'wechat_mp', 'weixin'] as const;
export type NativeTonePlatform = (typeof NATIVE_TONE_PLATFORMS)[number];

const AI_CLICHES: Array<{ pattern: RegExp; replace: string; label: string }> = [
  { pattern: /在当今社会[，,]?/g, replace: '', label: '在当今社会' },
  { pattern: /随着[^。！？\n]{0,24}的(?:不断)?发展[，,]?/g, replace: '', label: '随着……的发展' },
  { pattern: /众所周知[，,]?/g, replace: '', label: '众所周知' },
  { pattern: /不可否认[，,]?/g, replace: '', label: '不可否认' },
  { pattern: /综上所述[，,]?/g, replace: '', label: '综上所述' },
  { pattern: /总而言之[，,]?/g, replace: '', label: '总而言之' },
  { pattern: /值得注意的是[，,]?/g, replace: '', label: '值得注意的是' },
  { pattern: /毋庸置疑[，,]?/g, replace: '', label: '毋庸置疑' },
  { pattern: /本文将从[一二三四五六七八九十\d]+个方面/g, replace: '下面直接说重点', label: '本文将从几个方面' },
  { pattern: /接下来我将为你详细介绍/g, replace: '直接说结论', label: '接下来我将为你详细介绍' },
  { pattern: /让我们一起(?:来)?看看/g, replace: '先看这一点', label: '让我们一起看看' },
  { pattern: /深度剖析/g, replace: '拆开讲', label: '深度剖析' },
  { pattern: /全方位/g, replace: '各方面', label: '全方位' },
  { pattern: /一站式/g, replace: '一次做完', label: '一站式' },
  { pattern: /赋能/g, replace: '帮助', label: '赋能' },
  { pattern: /助力/g, replace: '帮助', label: '助力' },
  { pattern: /打造/g, replace: '做成', label: '打造' },
  { pattern: /闭环/g, replace: '完整流程', label: '闭环' },
  { pattern: /抓手/g, replace: '办法', label: '抓手' },
  { pattern: /底层逻辑/g, replace: '原因', label: '底层逻辑' },
  { pattern: /颗粒度/g, replace: '细节', label: '颗粒度' },
];

const MECHANICAL_OPENERS = /^(?:首先|其次|再次|最后|第一[，,、]|第二[，,、]|第三[，,、]|总之)[，,、：:]?/;

export interface NativeToneDimension {
  id: string;
  name: string;
  score: number;
  max: number;
  suggestion: string;
}

export interface NativeToneScore {
  platform: string;
  platformName: string;
  total: number;
  dimensions: NativeToneDimension[];
  suggestions: string[];
  aiLabelPresent: boolean;
}

export interface NativeToneRewriteResult {
  originalScore: NativeToneScore;
  variants: Array<{
    platform: string;
    platformName: string;
    title: string;
    body: string;
    score: NativeToneScore;
    notes: string[];
  }>;
  aiLabel: string;
  notice: string;
}

export function listAiCliches(text: string): string[] {
  const found: string[] = [];
  for (const item of AI_CLICHES) {
    item.pattern.lastIndex = 0;
    if (item.pattern.test(text) && !found.includes(item.label)) found.push(item.label);
  }
  return found;
}

export function stripAiCliches(text: string): string {
  let next = String(text ?? '');
  for (const item of AI_CLICHES) {
    item.pattern.lastIndex = 0;
    next = next.replace(item.pattern, item.replace);
  }
  return next
    .split('\n')
    .map((line) => line.replace(MECHANICAL_OPENERS, '').replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[，,。.\s]+/, '')
    .trim();
}

function sentencesOf(text: string): string[] {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split(/(?<=[。！？!?\n])/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function reshapeForPlatform(text: string, platform: string): string {
  const sentences = sentencesOf(text);
  if (!sentences.length) return text;
  if (platform === 'douyin' || platform === 'weixin') {
    const spoken = sentences.map((sentence) => sentence.replace(/[；;]/g, '。')).join('');
    const conclusion = conclusionSentence(sentences);
    const rest = sentences
      .filter((sentence) => sentence.replace(/[。！？!?]+$/g, '').replace(/^先说结论[:：]\s*/, '').trim() !== conclusion)
      .join('');
    const closing = /[？?]/.test(spoken) ? '' : '你平时会怎么做？评论区说说。';
    const lead = conclusion ? `先说结论：${conclusion.replace(/[。！？!?]+$/, '')}。` : '';
    return [lead, rest, closing].filter(Boolean).join('\n');
  }
  if (platform === 'xhs') {
    return sentences.map((sentence) => sentence.replace(/。/g, '。\n').trim()).filter(Boolean).join('\n');
  }
  if (platform === 'bilibili') {
    const chunks: string[] = [];
    for (let i = 0; i < sentences.length; i += 2) {
      const block = sentences.slice(i, i + 2).join('');
      chunks.push(i === 0 ? `先看结论\n${block}` : `补充说明\n${block}`);
    }
    return chunks.join('\n\n');
  }
  if (platform === 'wechat_mp') {
    const usable = sentences
      .map((sentence) => sentence.replace(/^(?:开头摘要|正文|小结)[:：\s]*/g, '').trim())
      .filter((sentence) => sentence && !/^(?:开头摘要|正文|小结)$/.test(sentence));
    const summary = usable[0] || '';
    const body = usable.slice(1).join('\n\n');
    const close = usable.length ? '把上面能马上用的一点先做起来。' : '';
    return [summary, body, close].filter(Boolean).join('\n\n');
  }
  return sentences.join('\n');
}

function conclusionSentence(sentences: string[]): string {
  for (const sentence of sentences) {
    const core = sentence.replace(/[。！？!?]+$/g, '').replace(/^先说结论[:：]\s*/, '').trim();
    if ([...core].length >= 4) return core;
  }
  return '';
}

function clampScore(value: number, max: number): number {
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function scoreNativeTone(text: string, platform = 'xhs'): NativeToneScore {
  platform = tonePlatform(platform);
  const rule = platformRule(platform);
  const body = String(text ?? '');
  const cliches = listAiCliches(body);
  const mechanical = (body.match(/首先|其次|再次|综上所述|总而言之|第一[，,、]|第二[，,、]|第三[，,、]/g) ?? []).length;
  const paragraphs = body.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const avgLen = paragraphs.length ? paragraphs.reduce((sum, line) => sum + [...line].length, 0) / paragraphs.length : 0;
  const aiLabelPresent = /AI\s*生成|人工智能生成|本内容由\s*AI/.test(body);
  const hasQuestion = /[？?]/.test(body);
  const spoken = /你|咱们|先说结论|评论区/.test(body);

  const clicheScore = clampScore(20 - cliches.length * 4, 20);
  const structureScore = clampScore(20 - mechanical * 4, 20);
  let platformScore = 12;
  if (platform === 'xhs') platformScore = avgLen > 0 && avgLen <= 42 && paragraphs.length >= 2 ? 20 : 12;
  else if (platform === 'douyin' || platform === 'weixin') platformScore = spoken && [...body].length <= 360 ? 20 : 11;
  else if (platform === 'bilibili') platformScore = paragraphs.length >= 3 ? 20 : 12;
  else if (platform === 'wechat_mp') platformScore = paragraphs.length >= 3 ? 20 : 12;
  const voiceScore = platform === 'douyin' || platform === 'weixin' || platform === 'xhs' ? (spoken ? 20 : 10) : (/你|我们/.test(body) ? 16 : 12);
  const closeScore = hasQuestion || /评论区|收藏|转发/.test(body) ? 10 : 5;
  const labelScore = aiLabelPresent ? 10 : 0;

  const dimensions: NativeToneDimension[] = [
    {
      id: 'cliche',
      name: '套话密度',
      score: clicheScore,
      max: 20,
      suggestion: cliches.length ? `删掉或改写这些套话：${cliches.slice(0, 4).join('、')}。` : '没有发现常见套话，保持具体事实和场景。',
    },
    {
      id: 'structure',
      name: '结构自然度',
      score: structureScore,
      max: 20,
      suggestion: mechanical ? '把「首先、其次、综上所述」改成直接叙事，不要机械总分总。' : '结构比较自然，继续用完整句子推进。',
    },
    {
      id: 'platform',
      name: '平台语感匹配',
      score: platformScore,
      max: 20,
      suggestion: platform === 'xhs'
        ? '小红书更适合短句分段，先写体验和结论，结尾给出可保存的要点。'
        : platform === 'douyin' || platform === 'weixin'
          ? `${rule.name}更适合口播短句，开头三秒给出结论，结尾留一个互动问题。`
          : platform === 'wechat_mp'
            ? '公众号适合开头摘要、中间分节、结尾小结。'
            : 'B站图文可以分小节，信息密度高一些，但仍要口语可读。',
    },
    {
      id: 'voice',
      name: '口语或书面匹配',
      score: voiceScore,
      max: 20,
      suggestion: spoken ? '人称和语气已经比较贴近读者。' : '改成直接对读者说话，少用说明书口吻。',
    },
    {
      id: 'close',
      name: '互动收束',
      score: closeScore,
      max: 10,
      suggestion: hasQuestion ? '结尾已有互动，发布前再确认问题具体。' : '结尾补一个具体问题，方便读者留言。',
    },
    {
      id: 'label',
      name: '人工智能生成标识',
      score: labelScore,
      max: 10,
      suggestion: aiLabelPresent ? '已保留显式 AI 标识，发布时不要删掉。' : '正文缺少显式 AI 标识，发布前必须补上，不能隐藏。',
    },
  ];
  const total = dimensions.reduce((sum, item) => sum + item.score, 0);
  return {
    platform,
    platformName: rule.name,
    total,
    dimensions,
    suggestions: dimensions.filter((item) => item.score < item.max).map((item) => item.suggestion),
    aiLabelPresent,
  };
}

export function rewriteNativeTone(input: { text: string; platforms?: string[]; topic?: string; title?: string }): NativeToneRewriteResult {
  const source = String(input.text ?? '').trim();
  const platforms = (input.platforms?.length ? input.platforms : [...NATIVE_TONE_PLATFORMS])
    .map((item) => tonePlatform(String(item)))
    .filter((item, index, list) => list.indexOf(item) === index);
  const cleaned = stripAiCliches(source);
  const originalScore = scoreNativeTone(source, platforms[0] || 'xhs');
  const variants = platforms.map((platform) => {
    const reshaped = reshapeForPlatform(cleaned, platform);
    const adapted = adaptBodyForPlatform(labelAiGeneratedText(reshaped), platform, input.topic || '', '', {
      titles: input.title ? [input.title] : undefined,
    });
    const labelled = labelAiGeneratedText(adapted.body);
    return {
      platform,
      platformName: platformRule(platform).name,
      title: adapted.title,
      body: labelled,
      score: scoreNativeTone(labelled, platform),
      notes: [
        ...adapted.notes,
        '已去掉常见套话和机械总分总结构，并按该平台语感重排。',
        '重写结果仍保留显式 AI 标识，发布前请人工确认。这不是法律意见。',
      ],
    };
  });
  return {
    originalScore,
    variants,
    aiLabel: AI_TEXT_LABEL,
    notice: '已按平台输出语感不同的重写稿。所有版本都保留人工智能生成标识，不能用于隐藏 AI 成分，也不代表可以绕过平台检测。',
  };
}
