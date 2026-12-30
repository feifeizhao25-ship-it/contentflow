/**
 * 爆款诊断规则引擎。
 * 未配置境内大模型、测试环境或本地桩时，只走这里的确定性中文分析，不请求外部接口。
 */
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { inspectPublishCompliance } from '../growth/skills/publish-gate';

export const VIRAL_LAB_PLATFORMS = [
  { id: 'xhs', label: '小红书图文' },
  { id: 'douyin', label: '抖音口播' },
  { id: 'wechat_mp', label: '公众号长文' },
  { id: 'bilibili', label: 'B站脚本' },
  { id: 'kuaishou', label: '快手短文案' },
  { id: 'weixin', label: '视频号' },
  { id: 'zhihu', label: '知乎回答' },
] as const;

export type ViralLabPlatform = (typeof VIRAL_LAB_PLATFORMS)[number]['id'];

export const RULE_ENGINE_LABEL = '规则引擎离线分析';
export const MODEL_ENGINE_LABEL = '境内模型辅助分析';

const HOOK_WORDS = ['为什么', '千万别', '一定要', '注意', '第一', '竟然', '别再', '关键', '记住', '其实', '错了', '马上', '三步', '真相'];
const TITLE_HOOKS = ['为什么', '别再', '一定要', '注意', '清单', '步骤', '对比', '避坑'];

export interface ViralMetrics {
  views?: number;
  likes?: number;
  comments?: number;
  saves?: number;
  completionRate?: number;
}

export interface ViralDiagnoseInput {
  title: string;
  body: string;
  metrics?: ViralMetrics | null;
}

export interface DimensionScore {
  key: string;
  label: string;
  score: number;
  comment: string;
}

export interface PlatformFitScore {
  platform: ViralLabPlatform;
  label: string;
  score: number;
  comment: string;
}

export interface ComplianceHint {
  rule: string;
  severity: 'block' | 'review' | 'gate';
  reason: string;
  matchedTerms: string[];
  source: string;
  sourceUrl: string;
  suggestion: string;
  review_status: '待审核';
}

export interface ViralDiagnosisReport {
  overallScore: number;
  hookScore: number;
  titleScore: number;
  structureScore: number;
  dimensions: DimensionScore[];
  platformFit: PlatformFitScore[];
  compliance: {
    passed: boolean;
    risk_level: '低' | '中' | '高';
    review_status: '待审核';
    hits: ComplianceHint[];
    suggestion: string;
    disclaimer: string;
    basis: Array<{ title: string; url: string; excerpt: string; review_status: '待审核' }>;
  };
  actions: string[];
  engine: 'rule' | 'model';
  engineLabel: string;
  metricsUsed: boolean;
  radar: Array<{ axis: string; score: number }>;
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, Math.round(n)));
}

function compact(text: string): string {
  return String(text ?? '').replace(/\s+/g, '');
}

function firstChunk(text: string, size: number): string {
  return compact(text).slice(0, size);
}

function paragraphs(text: string): string[] {
  return String(text ?? '')
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function scoreHook(title: string, body: string): DimensionScore {
  const opening = firstChunk(`${title}${body}`, 36);
  let score = 38;
  const notes: string[] = [];
  const hits = HOOK_WORDS.filter((word) => opening.includes(word));
  if (hits.length) {
    score += Math.min(24, hits.length * 8);
    notes.push(`开头出现「${hits.slice(0, 2).join('、')}」，更容易让人停下来`);
  }
  if (/[？?]/.test(opening)) {
    score += 12;
    notes.push('前几句抛出问题，适合做停留');
  }
  if (/\d/.test(opening)) {
    score += 10;
    notes.push('开头有具体数字，信息更可核对');
  }
  if (opening.length >= 10) score += 8;
  else notes.push('黄金前 3 秒信息偏少，建议先给结论或冲突');
  if (/大家好|今天给大家|哈喽|hello/i.test(opening)) {
    score -= 10;
    notes.push('开场寒暄偏多，建议把结论提前');
  }
  if (!notes.length) notes.push('开头信息完整，但仍可再补一句可核对的结果');
  return { key: 'hook', label: '黄金前 3 秒钩子', score: clamp(score), comment: notes.join('；') };
}

function scoreTitle(title: string): DimensionScore {
  const text = compact(title);
  let score = 36;
  const notes: string[] = [];
  if (text.length >= 8 && text.length <= 22) {
    score += 22;
    notes.push('标题长度适合信息流扫读');
  } else if (text.length < 8) {
    score += 6;
    notes.push('标题偏短，建议补上对象和结果');
  } else {
    score += 10;
    notes.push('标题偏长，建议压到 22 字以内');
  }
  if (/\d/.test(text)) {
    score += 12;
    notes.push('标题含数字，承诺更具体');
  }
  if (TITLE_HOOKS.some((word) => text.includes(word)) || /[？?]/.test(text)) {
    score += 12;
    notes.push('标题带问题或避坑语气');
  }
  if (/国家级|最佳|第一品牌|稳赚|根治/.test(text)) {
    score -= 18;
    notes.push('标题含绝对化或功效承诺，发布前必须改掉');
  }
  if (!notes.length) notes.push('标题可用，建议再补一个具体对象');
  return { key: 'title', label: '标题吸引力', score: clamp(score), comment: notes.join('；') };
}

function scoreStructure(body: string): DimensionScore {
  const text = String(body ?? '').trim();
  const parts = paragraphs(text);
  const length = compact(text).length;
  let score = 34;
  const notes: string[] = [];
  if (parts.length >= 3) {
    score += 16;
    notes.push('正文已分段，节奏更容易跟上');
  } else {
    notes.push('正文分段偏少，建议拆成起因、做法、结果');
  }
  if (/^[0-9一二三四五六七八九十]+[、.．]|首先|其次|最后|第一步|第二步/m.test(text)) {
    score += 12;
    notes.push('有步骤或序号，适合收藏复看');
  }
  if (length >= 80 && length <= 1200) {
    score += 16;
    notes.push('篇幅适中，适合先读完再决定是否转发');
  } else if (length < 80) {
    notes.push('正文偏短，建议补一个具体例子');
  } else {
    score += 8;
    notes.push('正文偏长，建议把结论提前并删掉重复句');
  }
  if (/收藏|评论|关注|转发|留言/.test(text)) {
    score += 8;
    notes.push('结尾有互动提示');
  }
  return { key: 'structure', label: '结构节奏', score: clamp(score), comment: notes.join('；') };
}

function scorePlatform(platform: ViralLabPlatform, title: string, body: string): PlatformFitScore {
  const meta = VIRAL_LAB_PLATFORMS.find((item) => item.id === platform)!;
  const length = compact(`${title}${body}`).length;
  const spoken = /我|你|咱们|先说|记住/.test(body);
  let score = 48;
  let comment = '可按该平台习惯再改一版结构和语气。';
  if (platform === 'xhs') {
    score += length >= 80 && length <= 800 ? 22 : 8;
    if (paragraphs(body).length >= 3) score += 10;
    comment = '小红书更吃分段图文、封面标题和可收藏清单。';
  } else if (platform === 'douyin') {
    score += spoken ? 18 : 6;
    score += compact(body).length <= 280 ? 16 : 6;
    comment = '抖音口播要把结论放进前 3 秒，句子尽量短。';
  } else if (platform === 'wechat_mp') {
    score += length >= 300 ? 22 : 8;
    score += paragraphs(body).length >= 4 ? 10 : 4;
    comment = '公众号长文需要小标题、论据和可核对出处。';
  } else if (platform === 'bilibili') {
    score += /步骤|原理|注意|章节/.test(body) ? 20 : 8;
    score += length >= 180 ? 12 : 6;
    comment = 'B 站知识区适合章节化脚本，先讲问题再讲做法。';
  } else if (platform === 'kuaishou') {
    score += compact(body).length <= 220 ? 20 : 8;
    score += spoken ? 12 : 4;
    comment = '快手更适合口语短句和直接利益点。';
  } else if (platform === 'weixin') {
    score += spoken ? 16 : 8;
    score += compact(body).length <= 320 ? 12 : 6;
    comment = '视频号适合熟人语气口播，结尾引导到评论区交流。';
  } else if (platform === 'zhihu') {
    score += /因为|所以|首先|总结|依据/.test(body) ? 20 : 8;
    score += length >= 200 ? 12 : 6;
    comment = '知乎回答先给结论，再补依据和适用边界。';
  }
  return { platform, label: meta.label, score: clamp(score), comment };
}

function metricBoost(metrics?: ViralMetrics | null): { used: boolean; score: number; comment: string } {
  if (!metrics) return { used: false, score: 0, comment: '' };
  const views = Number(metrics.views);
  const likes = Number(metrics.likes);
  const comments = Number(metrics.comments);
  const saves = Number(metrics.saves);
  const completion = Number(metrics.completionRate);
  const hasAny = [views, likes, comments, saves, completion].some((n) => Number.isFinite(n) && n > 0);
  if (!hasAny) return { used: false, score: 0, comment: '' };
  let score = 50;
  const notes: string[] = [];
  if (Number.isFinite(views) && views > 0) {
    const engage = ((Number.isFinite(likes) ? likes : 0) + (Number.isFinite(comments) ? comments : 0) + (Number.isFinite(saves) ? saves : 0)) / views;
    if (engage >= 0.08) {
      score += 22;
      notes.push('互动率较高，说明选题已被验证');
    } else if (engage >= 0.03) {
      score += 12;
      notes.push('互动尚可，可继续放大有效钩子');
    } else {
      score += 4;
      notes.push('曝光已有但互动偏低，优先改开头和标题');
    }
  }
  if (Number.isFinite(completion) && completion > 0) {
    const rate = completion > 1 ? completion / 100 : completion;
    if (rate >= 0.45) {
      score += 16;
      notes.push('完播率较好，结构可以复用');
    } else {
      score += 4;
      notes.push('完播率偏低，建议压缩铺垫');
    }
  }
  return { used: true, score: clamp(score), comment: notes.join('；') || '已计入实际发布数据' };
}

function collectCompliance(title: string, body: string): ViralDiagnosisReport['compliance'] {
  const text = `${title}\n${body}`;
  const domestic = evaluateDomesticContent(text);
  const gate = inspectPublishCompliance(text);
  const hits: ComplianceHint[] = [];
  for (const hit of domestic.hits) {
    hits.push({
      rule: hit.ruleId,
      severity: hit.severity,
      reason: hit.reason,
      matchedTerms: [...hit.matchedTerms],
      source: hit.source,
      sourceUrl: hit.sourceUrl,
      suggestion: hit.severity === 'block'
        ? '删掉或改写命中表达后重新诊断。这不是法律意见。'
        : '发布前人工核对这处表达，不要把它写成已审核结论。',
      review_status: '待审核',
    });
  }
  for (const hit of gate.hits) {
    if (hits.some((item) => item.rule === hit || item.matchedTerms.includes(hit))) continue;
    hits.push({
      rule: hit,
      severity: 'gate',
      reason: `增长合规闸命中「${hit}」`,
      matchedTerms: [hit],
      source: gate.basis[0]?.title || '增长合规闸登记资料',
      sourceUrl: gate.basis[0]?.url || '',
      suggestion: gate.suggestion,
      review_status: '待审核',
    });
  }
  const high = !domestic.passed || gate.risk_level === '高';
  const mid = hits.length > 0 || gate.risk_level === '中';
  return {
    passed: domestic.passed && gate.passed,
    risk_level: high ? '高' : mid ? '中' : '低',
    review_status: '待审核',
    hits,
    suggestion: hits.length ? (gate.suggestion || '按命中项改写后重新诊断，引用资料保持待审核。') : gate.suggestion,
    disclaimer: domestic.disclaimer,
    basis: gate.basis.map((item) => ({ ...item, review_status: '待审核' as const })),
  };
}

function buildActions(report: {
  hook: DimensionScore;
  title: DimensionScore;
  structure: DimensionScore;
  platforms: PlatformFitScore[];
  compliance: ViralDiagnosisReport['compliance'];
  metricsComment: string;
}): string[] {
  const actions: string[] = [];
  if (report.compliance.hits.length) {
    actions.push(`先处理合规风险：${report.compliance.suggestion}`);
  }
  if (report.hook.score < 70) actions.push('把结论、冲突或具体数字提前到黄金前 3 秒，删掉寒暄开场。');
  if (report.title.score < 70) actions.push('重写标题：补上对象、结果或数字，并控制在 8 到 22 字。');
  if (report.structure.score < 70) actions.push('把正文拆成起因、做法、结果三段，并补一个可收藏的步骤清单。');
  const weakest = [...report.platforms].sort((a, b) => a.score - b.score)[0];
  if (weakest) actions.push(`针对「${weakest.label}」单独改结构：${weakest.comment}`);
  if (report.metricsComment) actions.push(`结合已发布数据：${report.metricsComment}。下一稿先复用表现最好的钩子，再换平台语气。`);
  if (actions.length < 3) {
    actions.push('保留当前有效信息，按目标平台重写开头和结尾互动，避免多端原文搬运。');
    actions.push('复刻后先进入草稿箱，由你确认标题、封面和合规提示后再人工发布。');
  }
  return actions.slice(0, 5);
}

export function diagnoseViralContent(input: ViralDiagnoseInput): ViralDiagnosisReport {
  const title = String(input.title ?? '').trim();
  const body = String(input.body ?? '').trim();
  const hook = scoreHook(title, body);
  const titleScore = scoreTitle(title);
  const structure = scoreStructure(body);
  const platformFit = VIRAL_LAB_PLATFORMS.map((item) => scorePlatform(item.id, title, body));
  const platformAvg = platformFit.reduce((sum, item) => sum + item.score, 0) / platformFit.length;
  const metrics = metricBoost(input.metrics);
  const compliance = collectCompliance(title, body);
  let overall = hook.score * 0.28 + titleScore.score * 0.24 + structure.score * 0.24 + platformAvg * 0.24;
  if (metrics.used) overall = overall * 0.72 + metrics.score * 0.28;
  if (compliance.risk_level === '高') overall = Math.min(overall, 42);
  else if (compliance.risk_level === '中') overall = Math.min(overall, 68);
  const overallScore = clamp(overall);
  const actions = buildActions({
    hook,
    title: titleScore,
    structure,
    platforms: platformFit,
    compliance,
    metricsComment: metrics.comment,
  });
  return {
    overallScore,
    hookScore: hook.score,
    titleScore: titleScore.score,
    structureScore: structure.score,
    dimensions: [hook, titleScore, structure, {
      key: 'platform',
      label: '平台适配度',
      score: clamp(platformAvg),
      comment: '已分别评估小红书、抖音、公众号、B 站、快手、视频号和知乎。',
    }],
    platformFit,
    compliance,
    actions,
    engine: 'rule',
    engineLabel: RULE_ENGINE_LABEL,
    metricsUsed: metrics.used,
    radar: [
      { axis: '综合潜力', score: overallScore },
      { axis: '前3秒钩子', score: hook.score },
      { axis: '标题吸引', score: titleScore.score },
      { axis: '结构节奏', score: structure.score },
      { axis: '平台适配', score: clamp(platformAvg) },
    ],
  };
}

export function mergeModelDiagnosis(
  base: ViralDiagnosisReport,
  model: Partial<Pick<ViralDiagnosisReport, 'overallScore' | 'hookScore' | 'titleScore' | 'structureScore' | 'actions'>>,
): ViralDiagnosisReport {
  const blend = (left: number, right: unknown) => {
    const n = Number(right);
    return Number.isFinite(n) ? clamp(left * 0.55 + n * 0.45) : left;
  };
  const next: ViralDiagnosisReport = {
    ...base,
    overallScore: blend(base.overallScore, model.overallScore),
    hookScore: blend(base.hookScore, model.hookScore),
    titleScore: blend(base.titleScore, model.titleScore),
    structureScore: blend(base.structureScore, model.structureScore),
    engine: 'model',
    engineLabel: MODEL_ENGINE_LABEL,
    actions: Array.isArray(model.actions) && model.actions.length
      ? model.actions.map((item) => String(item)).filter(Boolean).slice(0, 5)
      : base.actions,
  };
  if (base.compliance.risk_level === '高') next.overallScore = Math.min(next.overallScore, 42);
  else if (base.compliance.risk_level === '中') next.overallScore = Math.min(next.overallScore, 68);
  next.dimensions = next.dimensions.map((item) => {
    if (item.key === 'hook') return { ...item, score: next.hookScore };
    if (item.key === 'title') return { ...item, score: next.titleScore };
    if (item.key === 'structure') return { ...item, score: next.structureScore };
    return item;
  });
  next.radar = [
    { axis: '综合潜力', score: next.overallScore },
    { axis: '前3秒钩子', score: next.hookScore },
    { axis: '标题吸引', score: next.titleScore },
    { axis: '结构节奏', score: next.structureScore },
    { axis: '平台适配', score: next.dimensions.find((item) => item.key === 'platform')?.score ?? 0 },
  ];
  if (next.actions.length < 3) next.actions = base.actions;
  return next;
}

export function isViralLabPlatform(value: string): value is ViralLabPlatform {
  return VIRAL_LAB_PLATFORMS.some((item) => item.id === value);
}
