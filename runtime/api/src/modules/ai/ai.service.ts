import { currentDatePromptLine } from './current-date';
import { openRouterHeaderValue } from '../../common/http-header';
import { splitArticleAndVisualPrompts } from './visual-prompts';
import { CLAIMS_NOTICE_EN, CLAIMS_NOTICE_ZH, findUnverifiedClaims } from './unverified-claims';
import { GROUNDING_NOTICE_EN, GROUNDING_NOTICE_ZH, Grounding, groundClaims, materialPromptBlock } from './grounding';
import { isGlobalMarket, hasCjk } from '../../common/i18n/market-text';
import { BadGatewayException, BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { parseGeneratedTitles, resolveRequestedTitleCount, titleLimitFor } from './title-parser';
import { checkGeneratedTitles, type TitleComplianceItem } from './title-compliance';
import { applyViralCompliance, parseViralAnalysis, VIRAL_MAX_TOKENS, viralLengthHint, viralReviewHint } from './viral-analysis';
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { evaluateInternationalContent } from '../../common/international-content-compliance';
import { estimateImageCost, estimateTextCost, estimateTtsCost } from './model-pricing';
import { resolveMinimaxConfig, minimaxImage, minimaxTts, MinimaxError, type MinimaxConfig } from './minimax-provider';
import { resolveTtsVoiceId, ttsProviderPlan } from './media-plan';
import { resolveCnImageTestProvider, parseOpenRouterImage, openRouterCostUsd, OPENROUTER_IMAGE_URL, type CnImageTestConfig } from './cn-image-test-provider';
import { persistGeneratedImageBuffer, persistGeneratedImageOrKeep } from '../../common/object-persist';
import { aigcProviderCode } from '../../common/ai-content-label';
import { stripMarkdownStars } from '../../common/strip-markdown-stars';
import { DOMESTIC_PLAIN_MATH_PROMPT, sanitizeDomesticPlainMath } from './plain-math';
import { chinaDayStart } from '../../common/china-period';
import {
  assertDomesticProviderConfigured,
  isDomesticMarket,
  OPENROUTER_CHAT_URL,
  resolveOpenRouterUrl,
  resolveTextProvider,
} from './market-routing';
import { localAiStubEnabled, localStubCompletion } from './local-ai-stub';
import {
  decodeRecognizeImage,
  IMAGE_RECOGNIZE_GLOBAL_ONLY,
  IMAGE_RECOGNIZE_UNAVAILABLE,
  localStubRecognizeResult,
  moderateRecognizeHint,
  moderateRecognizeRemote,
  QWEN_VL_DEFAULT_MODEL,
  recognizeImageWithMinimax,
  recognizeImageWithQwen,
  resolveMinimaxVisionConfig,
  type RecognizeImageInput,
  type RecognizeImageResult,
} from './image-recognize';
import { PromptResultCache, promptCacheKey } from './prompt-result-cache';
import {
  chatBody,
  FENFAXIA_ARK_IMAGE,
  FENFAXIA_ARK_VIDEO,
  FENFAXIA_DASHSCOPE_VIDEO,
  FENFAXIA_MODELS,
  isDomesticHttpUrl,
  resolveFenfaxiaKeys,
  textCandidates,
  type FenfaxiaTextRoute,
} from './domestic-model-router';
import { DOMESTIC_VIDEO_CNY_PER_SECOND } from './model-pricing';
import { fetchWithRetry, retryPolicyFrom } from './ai-retry';
import { AiCircuitBreaker, CircuitOpenError, flagFrom, numberFrom } from './ai-guard';

interface AIResponse {
  content: string;
  model: string;
  provider: 'openrouter' | 'deepseek' | 'qwen' | 'ark' | 'local';
  latency_ms: number;
  cost_amount: number | null;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface TitlesResponse {
  titles: string[];
  /** 国内版：每个标题的合规结论。国际版不附中文状态。 */
  titleCompliance?: TitleComplianceItem[];
  usage: AIResponse['usage'];
  model: string;
  provider: AIResponse['provider'];
  latency_ms: number;
  cost_amount: number | null;
}

export interface ContentSource {
  title: string;
  url: string;
  publisher: string;
  verifiedAt: string;
  freshnessStatus?: 'current' | 'review-required';
}

export interface QualityBreakdown {
  accuracy: number;
  professionalism: number;
  platformFit: number;
  citation: number;
  safety: number;
  total: number;
  suggestions: string[];
}

const PLATFORM_KNOWLEDGE: Record<string, ContentSource[]> = {
  douyin: [{ title: '抖音开放平台协议与平台规范入口', url: 'https://open.douyin.com/platform/resource/docs/operation-standard/agreement-protocol', publisher: '抖音', verifiedAt: '2026-07-30' }],
  linkedin: [{ title: 'LinkedIn Professional Community Policies', url: 'https://www.linkedin.com/legal/professional-community-policies', publisher: 'LinkedIn', verifiedAt: '2026-07-30' }],
  tiktok: [{ title: 'TikTok Community Guidelines', url: 'https://www.tiktok.com/community-guidelines/en/', publisher: 'TikTok', verifiedAt: '2026-07-30' }],
};

export function sourcesForPlatform(platform: string, now = new Date(), maxAgeDays = 30): ContentSource[] {
  return (PLATFORM_KNOWLEDGE[platform.toLowerCase()] || []).map((source) => {
    const ageMs = now.getTime() - new Date(`${source.verifiedAt}T00:00:00Z`).getTime();
    const current = Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= maxAgeDays * 86400000;
    return { ...source, freshnessStatus: current ? 'current' as const : 'review-required' as const };
  }).filter((source) => source.freshnessStatus === 'current');
}

export function sanitizeTitles(raw: string, count: number): string[] {
  const explanation = /^(以下|说明|理由|技巧|note:|here are|why\b)/i;
  return raw.split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)、．])\s*/, '').replace(/^[`"'“”]+|[`"'“”]+$/g, '').trim())
    .filter((line) => line.length >= 4 && line.length <= 100 && !explanation.test(line) && !/^[（(].*[）)]$/.test(line))
    .slice(0, Math.max(1, Math.min(count, 20)));
}

export function scoreContent(content: string, sources: ContentSource[], locale: 'zh-CN' | 'en' = 'en'): QualityBreakdown {
  const structured = /[\n#]|[。.!?]\s/.test(content);
  const cited = sources.some((source, index) => content.includes(`[${index + 1}]`) || content.includes(source.publisher) || content.includes(source.url));
  const accuracy = sources.length ? 26 : 20;
  const professionalism = structured ? 23 : 18;
  const platformFit = content.length >= 80 ? 18 : 14;
  const citation = cited ? 14 : sources.length ? 8 : 4;
  const safety = 10;
  const suggestions: string[] = [];
  if (!sources.length) suggestions.push(locale === 'en' ? 'Add an authoritative source for factual claims.' : '请为事实性陈述补充权威来源。');
  else if (!cited) suggestions.push(locale === 'en' ? 'Connect factual claims to the numbered sources in the draft.' : '请将事实性陈述与编号来源对应。');
  return { accuracy, professionalism, platformFit, citation, safety, total: accuracy + professionalism + platformFit + citation + safety, suggestions };
}

/** 境内供应商的 OpenAI 兼容对话接口。地址写死，不从环境变量读。 */
/**
 * 只配了 DEEPSEEK_API_KEY、又没指定 DEEPSEEK_MODEL 时用的模型名。
 * 原来是 deepseek-chat：DeepSeek 官方更新日志（2026-04-24 条目，https://api-docs.deepseek.com/zh-cn/updates/）
 * 称 deepseek-chat / deepseek-reasoner「将于 2026-07-24 停止使用」，现行定价页只列 deepseek-flash 与
 * deepseek-v4-pro（2026-10-10 核对）。继续用旧名，调用会失败。
 */
export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash';
/**
 * 通义千问默认模型。阿里云百炼官方价目页（https://help.aliyun.com/zh/model-studio/model-pricing ，2026-10-13 核对）
 * 已不再列出 qwen-turbo，第三方转售方 2026-10-11 公告其随官方下线；现行轻量模型是 qwen-flash。
 */
export const QWEN_DEFAULT_MODEL = 'qwen-flash';

/**
 * 国内版模型不可用时给用户的话。原来抛普通 Error（「AI API error: qwen:503」之类），
 * 经全局过滤器后只剩「服务暂时出错，请稍后重试」，用户分不清是 AI 不可用还是自己操作有问题。
 * 供应商返回的细节只写日志，不带给前端。
 */
export const AI_UNAVAILABLE_MESSAGE = 'AI 服务暂不可用，请稍后再试';
/** 国际版（OpenRouter 路径）用的英文提示；国际版界面不能出现中文。 */
export const AI_UNAVAILABLE_MESSAGE_EN = 'The AI service is temporarily unavailable. Please try again in a moment.';
export const AI_NOT_CONFIGURED_MESSAGE = 'AI 服务暂未开通，请联系工作区管理员';
export const AI_IMAGE_UNAVAILABLE_MESSAGE = '封面生成服务暂不可用，请稍后再试';

function aiUnavailable(message: string, code: string) {
  return new ServiceUnavailableException({ message, error: code });
}

/** 国内文生图每次 HTTP 请求的上限。轮询次数另有 DASHSCOPE_IMAGE_POLL_ATTEMPTS。 */
export const DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS = 30_000;

export const DOMESTIC_CHAT_ENDPOINTS = {
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
} as const;

/** 通义万相文生图（DashScope 异步任务）。 */
export const DASHSCOPE_IMAGE_SYNTHESIS = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis';
export const DASHSCOPE_TASKS = 'https://dashscope.aliyuncs.com/api/v1/tasks/';

export const MAX_SCRIPT_SCENES = 12;

export function buildScriptPrompt(topic: string, type: string, platform: string): string {
  if (isGlobalMarket()) {
    return [
      `Write a storyboard script for a short "${type}" video on ${platform}. Topic: ${topic}`,
      '',
      'Requirements:',
      `1. 4-${MAX_SCRIPT_SCENES} scenes, 30-90 seconds in total`,
      '2. "visual" drives video generation: a concrete, visual description (setting, subject, camera, lighting), never abstract concepts',
      '3. "subtitle" is the spoken line or caption for the scene, conversational',
      '4. "time" is the scene length in whole seconds',
      '5. English only',
      '',
      'Output JSON only, no markdown code fence, in this format:',
      '{"title":"Title","scenes":[{"visual":"What we see","subtitle":"Caption","time":6}]}',
    ].join('\n');
  }
  return [
    `为「${platform}」平台创作一条「${type}」类短视频的分镜脚本，主题：${topic}`,
    '',
    '要求：',
    `1. 分镜 4–${MAX_SCRIPT_SCENES} 个，总时长 30–90 秒`,
    '2. visual 用于驱动视频生成，必须是具体可视化的画面描述（场景、主体、镜头、光线），不要写抽象概念',
    '3. subtitle 是该分镜的口播/字幕文案，口语化',
    '4. time 是该分镜时长（秒，整数）',
    '',
    '只输出 JSON，不要 markdown 代码块，格式：',
    '{"title":"标题","scenes":[{"visual":"画面描述","subtitle":"字幕","time":6}]}',
  ].join('\n');
}

/** 模型有时会裹上 ```json 代码块或加前后缀，这里做一次容错提取。 */
export function parseScriptJson(raw: string): any {
  const cleaned = String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* fall through to salvage */ }
    }
    return salvageScriptJson(cleaned);
  }
}

/**
 * 模型输出被截断 / 夹带多余字符时（I-06：偶发 500），把已经完整的分镜对象捡回来，而不是整条丢弃。
 * 一个完整分镜都捡不到时抛出普通错误，由调用方重试一次后以 502 AI_BAD_OUTPUT 返回。
 */
export function salvageScriptJson(text: string): { title?: string; scenes: any[] } {
  const scenes: any[] = [];
  const re = /\{[^{}]*?"visual"\s*:\s*"(?:[^"\\]|\\.)*"[^{}]*?\}/g;
  for (const m of text.matchAll(re)) {
    try { scenes.push(JSON.parse(m[0])); } catch { /* skip this fragment */ }
  }
  if (!scenes.length) throw new Error('模型未返回可解析的 JSON');
  const t = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  let title: string | undefined;
  if (t) { try { title = JSON.parse(`"${t[1]}"`); } catch { title = t[1]; } }
  return { title, scenes };
}

const EN_PLATFORM_NAMES: Record<string, string> = {
  instagram: 'Instagram', tiktok: 'TikTok', x: 'X (Twitter)', twitter: 'X (Twitter)', linkedin: 'LinkedIn',
  youtube: 'YouTube', facebook: 'Facebook', pinterest: 'Pinterest', threads: 'Threads', reddit: 'Reddit', blog: 'a blog',
  // domestic keys an international tenant may still send: map to the nearest international format
  xhs: 'Instagram', douyin: 'TikTok', wechat: 'LinkedIn', zhihu: 'Quora',
};

function englishArticleLead(platform: string, topic: string, style: string): string {
  const name = EN_PLATFORM_NAMES[String(platform || '').toLowerCase()] ?? (platform || 'social media');
  const form = /tiktok|youtube/i.test(name) ? 'a short-video script' : /linkedin|blog|quora/i.test(name) ? 'an in-depth article' : 'an engaging post';
  return `Write ${form} for ${name}. Topic: ${topic}. Style: ${style}.`;
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private readonly qwenApiKey: string;
  private readonly deepseekApiKey: string;
  private readonly arkApiKey: string;
  private readonly klingAccessKey: string;
  private readonly klingSecretKey: string;
  private readonly falApiKey: string;
  private readonly cnImageTest: CnImageTestConfig;
  private readonly minimax: MinimaxConfig;
  private readonly openRouterApiKey: string;
  private readonly openRouterUrl: string;
  private readonly marketRegion: string;
  private openRouterFailures = 0;
  /** P0-01：覆盖所有文本上游的熔断，默认关闭（见 ai-guard.ts）。 */
  private readonly aiBreaker = new AiCircuitBreaker();
  private openRouterOpenUntil = 0;
  private localStub = false;
  private readonly promptCache = new PromptResultCache();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.marketRegion = this.configService.get('MARKET_REGION', '');
    const read = (name: string) => String(this.configService.get(name, '') ?? '');
    // 国内版封面与朗读默认 MiniMax。密钥优先 MINIMAX_CN_API_KEY，其次 MINIMAX_API_KEY。
    // 未配 DashScope 但已配 MiniMax 国内密钥时，封面和朗读仍可直接开通。
    this.minimax = isDomesticMarket(this.marketRegion)
      ? resolveMinimaxConfig({
        MARKET_REGION: this.marketRegion || 'cn',
        MINIMAX_CN_API_KEY: read('MINIMAX_CN_API_KEY'),
        MINIMAX_API_KEY: read('MINIMAX_API_KEY'), MINIMAX_API_BASE: read('MINIMAX_API_BASE'),
        CN_IMAGE_PROVIDER: read('CN_IMAGE_PROVIDER'), CN_TTS_PROVIDER: read('CN_TTS_PROVIDER'),
        MINIMAX_IMAGE_MODEL: read('MINIMAX_IMAGE_MODEL'), MINIMAX_TTS_MODEL: read('MINIMAX_TTS_MODEL'), MINIMAX_TTS_VOICE: read('MINIMAX_TTS_VOICE'),
      })
      : resolveMinimaxConfig({
        MARKET_REGION: 'global',
        MINIMAX_INTL_API_KEY: read('MINIMAX_INTL_API_KEY'),
        MINIMAX_API_KEY: read('MINIMAX_API_KEY'),
      });
    const keys = resolveFenfaxiaKeys({
      FENFAXIA_DEEPSEEK_API_KEY: read('FENFAXIA_DEEPSEEK_API_KEY'),
      DEEPSEEK_API_KEY: read('DEEPSEEK_API_KEY'),
      FENFAXIA_DASHSCOPE_API_KEY: read('FENFAXIA_DASHSCOPE_API_KEY'),
      DASHSCOPE_API_KEY: read('DASHSCOPE_API_KEY'),
      QWEN_API_KEY: read('QWEN_API_KEY'),
      FENFAXIA_ARK_API_KEY: read('FENFAXIA_ARK_API_KEY'),
      ARK_API_KEY: read('ARK_API_KEY'),
      FENFAXIA_KLING_ACCESS_KEY: read('FENFAXIA_KLING_ACCESS_KEY'),
      KLING_ACCESS_KEY: read('KLING_ACCESS_KEY'),
      FENFAXIA_KLING_SECRET_KEY: read('FENFAXIA_KLING_SECRET_KEY'),
      KLING_SECRET_KEY: read('KLING_SECRET_KEY'),
    });
    this.qwenApiKey = keys.dashscope;
    this.deepseekApiKey = keys.deepseek;
    this.arkApiKey = keys.ark;
    this.klingAccessKey = keys.klingAccess;
    this.klingSecretKey = keys.klingSecret;
    // 国内栈一律不持有境外图片 key，即使环境里有。国际版仍走原来的 FAL 路径。
    this.falApiKey = isDomesticMarket(this.marketRegion) ? '' : read('FAL_API_KEY');
    // 国内版封面「测试用」OpenRouter 图片通道：默认关闭；生产环境一律关闭（见 cn-image-test-provider.ts）。
    this.cnImageTest = isDomesticMarket(this.marketRegion)
      ? resolveCnImageTestProvider({
        CN_IMAGE_TEST_PROVIDER: read('CN_IMAGE_TEST_PROVIDER'),
        OPENROUTER_API_KEY: read('CN_IMAGE_TEST_PROVIDER') ? read('OPENROUTER_API_KEY') : '',
        CN_IMAGE_TEST_MODEL: read('CN_IMAGE_TEST_MODEL'),
        NODE_ENV: this.configService.get('NODE_ENV', process.env.NODE_ENV ?? ''),
      })
      : { enabled: false, apiKey: '', model: '' };
    if (this.cnImageTest.enabled) {
      this.logger.warn(`启动检查：国内版封面使用测试通道 OpenRouter（${this.cnImageTest.model}，境外服务，仅限测试环境，上线前须关闭或由负责人决定）`);
    }
    // 国内栈一律不持有这把 key，**即使环境里有**。
    // 边界写在代码里而不是只靠 compose：compose 删掉了，下一个人
    // 加回来就又出境了，而且不会有任何报错。
    this.openRouterApiKey = isDomesticMarket(this.marketRegion)
      ? ''
      : read('OPENROUTER_API_KEY');
    // 国内栈没有任何境内 key 时，在启动阶段就说清楚，
    // 而不是等第一个用户点了生成才报。
    this.openRouterUrl = resolveOpenRouterUrl({
      OPENROUTER_BASE_URL: this.configService.get('OPENROUTER_BASE_URL', ''),
      NODE_ENV: this.configService.get('NODE_ENV', process.env.NODE_ENV ?? ''),
    });
    if (!isDomesticMarket(this.marketRegion) && this.openRouterUrl !== OPENROUTER_CHAT_URL) {
      this.logger.warn(`启动检查：境外文本供应商地址被 OPENROUTER_BASE_URL 覆盖为 ${new URL(this.openRouterUrl).origin}（仅用于测试环境）`);
    }
    this.localStub = localAiStubEnabled({
      NODE_ENV: this.configService.get('NODE_ENV', process.env.NODE_ENV ?? ''),
      AI_LOCAL_STUB: this.configService.get('AI_LOCAL_STUB', ''),
    });
    assertDomesticProviderConfigured({
      marketRegion: this.marketRegion,
      qwenApiKey: this.qwenApiKey,
      deepseekApiKey: this.deepseekApiKey,
      localStub: this.localStub,
    });
    // 隐式标识要求写入服务提供者编码（GB 45438-2025）。不编造：没配就留空，并在启动时说清楚。
    if (isDomesticMarket(this.marketRegion) && !aigcProviderCode()) {
      this.logger.warn('启动检查：未配置 AIGC_PROVIDER_CODE（服务提供者编码，如统一社会信用代码），AI 生成内容隐式标识中的 provider_code 将为空，上线前请补齐');
    }
  }

  async generateText(params: {
    prompt: string;
    model?: string;
    maxTokens?: number;
    temperature?: number;
    /** 文档 12：bulk 长文、title 标题、review 评审。不传则保持原来的千问优先顺序。 */
    route?: FenfaxiaTextRoute;
  }): Promise<AIResponse> {
    const maxTokens = Math.min(4000, Math.max(1, params.maxTokens || 2000));
    const key = promptCacheKey({
      market: String(this.marketRegion ?? ''),
      stub: this.localStub,
      prompt: params.prompt,
      model: params.model,
      maxTokens,
      temperature: params.temperature ?? 0.7,
      route: params.route,
    });
    const hit = this.promptCache.read(key);
    if (hit) {
      return {
        content: hit.content,
        model: hit.model,
        provider: hit.provider as AIResponse['provider'],
        latency_ms: 0,
        cost_amount: hit.cost_amount,
        usage: hit.usage,
      };
    }
    const result = await this.guardedUpstream(() => this.generateTextUncached(params));
    this.promptCache.storeResult(key, {
      content: result.content,
      model: result.model,
      provider: result.provider,
      cost_amount: result.cost_amount,
      usage: result.usage,
    });
    return result;
  }

  private configGet(): (key: string, fallback?: unknown) => unknown {
    return (key, fallback) => this.configService.get(key, fallback as never);
  }

  /** 熔断（默认关闭）：连续 N 次「重试用尽仍不可用」后短时间内快速失败，不再打上游。 */
  private async guardedUpstream<T>(call: () => Promise<T>): Promise<T> {
    const get = this.configGet();
    if (!AiCircuitBreaker.enabled(get)) return call();
    try {
      this.aiBreaker.beforeCall(get);
    } catch (error) {
      if (error instanceof CircuitOpenError) {
        throw isDomesticMarket(this.marketRegion)
          ? aiUnavailable(AI_UNAVAILABLE_MESSAGE, 'AI_UNAVAILABLE')
          : aiUnavailable(AI_UNAVAILABLE_MESSAGE_EN, 'AI_UNAVAILABLE');
      }
      throw error;
    }
    try {
      const result = await call();
      this.aiBreaker.recordSuccess();
      return result;
    } catch (error) {
      const upstreamDown = error instanceof ServiceUnavailableException
        && (error.getResponse() as { error?: string })?.error === 'AI_UNAVAILABLE';
      if (upstreamDown) {
        if (this.aiBreaker.recordFailure(get)) this.logger.warn('AI circuit opened: upstream kept failing after retries');
      } else {
        this.aiBreaker.releaseTrial();
      }
      throw error;
    }
  }

  private async generateTextUncached(params: {
    prompt: string;
    model?: string;
    maxTokens?: number;
    temperature?: number;
    route?: FenfaxiaTextRoute;
  }): Promise<AIResponse> {
    const startedAt = Date.now();
    const maxTokens = Math.min(4000, Math.max(1, params.maxTokens || 2000));
    const decision = resolveTextProvider({
      marketRegion: this.marketRegion,
      openRouterApiKey: this.openRouterApiKey,
      requestedModel: params.model,
      offshoreDefaultModel: this.configService.get<string>(
        'OPENROUTER_MODEL_FAST',
        'qwen/qwen3-30b-a3b-instruct-2507',
      ),
    });
    const model: string = decision.model;
    if (decision.useOpenRouter) {
      if (Date.now() < this.openRouterOpenUntil) {
        throw new Error('OpenRouter circuit is open; retry after cooldown');
      }
      const models = [
        model,
        ...this.configService.get<string>('OPENROUTER_FALLBACK_MODELS', 'deepseek/deepseek-v3.2,google/gemini-2.5-flash-lite')
          .split(',').map((item: string) => item.trim()).filter(Boolean),
      ];
      const openRouterTimeoutMs = Math.max(1000, Number(this.configService.get('OPENROUTER_TIMEOUT_MS', 60000)) || 60000);
      let response: Response;
      try {
        // 重试在这一层做；只有重试用尽后才登记一次熔断失败，避免一次抖动就把线路熔断。
        response = await this.upstreamFetch('openrouter', () => fetch(this.openRouterUrl, {
          signal: AbortSignal.timeout(openRouterTimeoutMs),
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.openRouterApiKey}`, 'HTTP-Referer': this.configService.get('OPENROUTER_SITE_URL', 'https://fenfa.ai'), 'X-Title': openRouterHeaderValue('Fenfa AI') },
          body: JSON.stringify({ models, messages: [{ role: 'user', content: params.prompt }], max_tokens: maxTokens, temperature: params.temperature ?? 0.7, provider: { data_collection: 'deny', zdr: true, require_parameters: true } }),
        }));
      } catch (error) {
        this.registerOpenRouterFailure();
        this.logger.error(`OpenRouter request failed after retries: ${error instanceof Error ? error.name : 'error'}`);
        throw aiUnavailable(AI_UNAVAILABLE_MESSAGE_EN, 'AI_UNAVAILABLE');
      }
      if (!response.ok) {
        this.registerOpenRouterFailure();
        // 供应商返回的原文只写日志状态码，不带给前端。
        this.logger.error(`OpenRouter API error after retries: ${response.status}`);
        throw aiUnavailable(AI_UNAVAILABLE_MESSAGE_EN, 'AI_UNAVAILABLE');
      }
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        this.registerOpenRouterFailure();
        this.logger.error('OpenRouter returned empty content');
        throw aiUnavailable(AI_UNAVAILABLE_MESSAGE_EN, 'AI_UNAVAILABLE');
      }
      this.openRouterFailures = 0;
      this.openRouterOpenUntil = 0;
      return {
        content,
        model: String(data.model || model),
        provider: 'openrouter',
        latency_ms: Date.now() - startedAt,
        cost_amount: Number.isFinite(Number(data.usage?.cost)) ? Number(data.usage.cost) : null,
        usage: { prompt_tokens: data.usage?.prompt_tokens || 0, completion_tokens: data.usage?.completion_tokens || 0, total_tokens: data.usage?.total_tokens || 0 },
      };
    }
    return this.generateDomesticText(params, model, maxTokens, startedAt);
  }

  /**
   * 境内直连：通义千问（DashScope 兼容模式）与 DeepSeek。
   *
   * 2026-09-21 之前这里有两处让国内版的文本生成**一次也成功不了**：
   *  1. 千问的地址写成 `https://dashscope.aliyuncs.com/api/v1/chat/completions` ——
   *     DashScope 没有这个路径（OpenAI 兼容接口在 `/compatible-mode/v1`），永远 404；
   *  2. 未指定模型时一律用 `qwen-turbo`：只配了 DEEPSEEK_API_KEY 的部署
   *     （compose 写的是「两把至少要有一把」）每次都报「QWEN key 未配置」，
   *     从来不会去用已经配好的 DeepSeek。
   * 现在：调用方指定了模型就只用那一家；否则按已配置的 key 依次尝试，
   * 前一家失败换下一家。
   */
  private async generateDomesticText(
    params: { prompt: string; model?: string; temperature?: number; route?: FenfaxiaTextRoute },
    model: string,
    maxTokens: number,
    startedAt: number,
  ): Promise<AIResponse> {
    if (this.localStub) {
      const stub = localStubCompletion(params.prompt);
      this.logger.log('AI generation completed via local stub (no provider call)');
      return {
        content: stub.content,
        model: 'local-stub',
        provider: 'local',
        latency_ms: Date.now() - startedAt,
        cost_amount: 0,
        usage: stub.usage,
      };
    }
    if (params.route && !params.model) {
      return this.generateRoutedText(params.route, params, maxTokens, startedAt);
    }
    const candidates: Array<{ provider: 'qwen' | 'deepseek'; model: string; key: string }> = [];
    if (params.model) {
      const provider = model.includes('deepseek') ? 'deepseek' : 'qwen';
      candidates.push({ provider, model, key: provider === 'deepseek' ? this.deepseekApiKey : this.qwenApiKey });
    } else {
      if (this.qwenApiKey) candidates.push({ provider: 'qwen', model: this.configService.get('QWEN_MODEL', QWEN_DEFAULT_MODEL), key: this.qwenApiKey });
      if (this.deepseekApiKey) candidates.push({ provider: 'deepseek', model: this.configService.get('DEEPSEEK_MODEL', DEEPSEEK_DEFAULT_MODEL), key: this.deepseekApiKey });
    }
    const usable = candidates.filter((c) => c.key);
    if (!usable.length) {
      this.logger.error(`${(candidates[0]?.provider ?? 'qwen').toUpperCase()} API key is not configured`);
      throw aiUnavailable(AI_NOT_CONFIGURED_MESSAGE, 'AI_NOT_CONFIGURED');
    }

    const failures: string[] = [];
    for (const candidate of usable) {
      try {
        const response = await this.upstreamFetch(candidate.provider, () => fetch(DOMESTIC_CHAT_ENDPOINTS[candidate.provider], {
          signal: AbortSignal.timeout(30000),
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candidate.key}` },
          body: JSON.stringify({
            model: candidate.model,
            messages: [{ role: 'user', content: params.prompt }],
            max_tokens: maxTokens,
            temperature: params.temperature ?? 0.7,
          }),
        }));
        if (!response.ok) {
          failures.push(`${candidate.provider}:${response.status}`);
          continue;
        }
        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
          failures.push(`${candidate.provider}:empty`);
          continue;
        }
        const usage = {
          prompt_tokens: data.usage?.prompt_tokens,
          completion_tokens: data.usage?.completion_tokens,
          total_tokens: data.usage?.total_tokens,
        };
        // 不把缺失、字符串或负数用量归零后报告成功，避免免费生成和错误成本统计。
        if (!Number.isSafeInteger(usage.prompt_tokens) || usage.prompt_tokens < 0 ||
            !Number.isSafeInteger(usage.completion_tokens) || usage.completion_tokens < 0 ||
            !Number.isSafeInteger(usage.total_tokens) || usage.total_tokens <= 0 ||
            usage.total_tokens < usage.prompt_tokens || usage.total_tokens < usage.completion_tokens) {
          failures.push(`${candidate.provider}:invalid_usage`);
          continue;
        }
        this.logger.log(`AI generation completed via ${candidate.provider}: ${usage.total_tokens} tokens`);
        // 境内接口只回 token 数、不回金额：按集中价目表折算，否则每日预算永远统计为 0。
        const cost = estimateTextCost(candidate.model, usage.prompt_tokens, usage.completion_tokens);
        if (!cost.known) this.logger.warn(`模型 ${candidate.model} 不在价目表中，已按最高单价计费，请补充 model-pricing.ts`);
        return { content, model: candidate.model, provider: candidate.provider, latency_ms: Date.now() - startedAt, cost_amount: cost.cny, usage };
      } catch (error) {
        failures.push(`${candidate.provider}:${error instanceof Error ? error.name : 'error'}`);
      }
    }
    // 不把供应商返回的原文带出去（可能含账户信息），只记失败摘要。
    this.logger.error(`Domestic AI providers all failed: ${failures.join(', ')}`);
    throw aiUnavailable(AI_UNAVAILABLE_MESSAGE, 'AI_UNAVAILABLE');
  }

  /** 文档 12 路由。评审没有写稿模型可退；长文在 DeepSeek 与方舟都没配时才用千问。 */
  private async generateRoutedText(
    route: FenfaxiaTextRoute,
    params: { prompt: string; temperature?: number },
    maxTokens: number,
    startedAt: number,
  ): Promise<AIResponse> {
    const overrides: { bulk?: string; bulkFallback?: string; title?: string; review?: string } = {};
    const bulk = String(this.configService.get('FENFAXIA_BULK_MODEL', '') ?? '').trim();
    const bulkFallback = String(this.configService.get('FENFAXIA_BULK_FALLBACK_MODEL', '') ?? '').trim();
    const title = String(this.configService.get('FENFAXIA_TITLE_MODEL', '') ?? '').trim();
    const review = String(this.configService.get('FENFAXIA_REVIEW_MODEL', '') ?? '').trim();
    if (bulk) overrides.bulk = bulk;
    if (bulkFallback) overrides.bulkFallback = bulkFallback;
    if (title) overrides.title = title;
    if (review) overrides.review = review;
    const usable = textCandidates(route, {
      deepseek: this.deepseekApiKey,
      dashscope: this.qwenApiKey,
      ark: this.arkApiKey,
      klingAccess: '',
      klingSecret: '',
    }, overrides);
    if (!usable.length) {
      this.logger.error(route === 'review' ? 'review route requires DASHSCOPE_API_KEY (deprecated alias QWEN_API_KEY)' : 'routed text has no domestic key');
      throw aiUnavailable(AI_NOT_CONFIGURED_MESSAGE, 'AI_NOT_CONFIGURED');
    }
    const failures: string[] = [];
    for (const candidate of usable) {
      try {
        const response = await this.upstreamFetch(candidate.provider, () => fetch(candidate.endpoint, {
          signal: AbortSignal.timeout(30000),
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candidate.key}` },
          body: JSON.stringify(chatBody(candidate, params.prompt, maxTokens, params.temperature ?? 0.7)),
        }));
        if (!response.ok) {
          failures.push(`${candidate.provider}:${response.status}`);
          continue;
        }
        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
          failures.push(`${candidate.provider}:empty`);
          continue;
        }
        const usage = {
          prompt_tokens: data.usage?.prompt_tokens,
          completion_tokens: data.usage?.completion_tokens,
          total_tokens: data.usage?.total_tokens,
        };
        if (!Number.isSafeInteger(usage.prompt_tokens) || usage.prompt_tokens < 0 ||
            !Number.isSafeInteger(usage.completion_tokens) || usage.completion_tokens < 0 ||
            !Number.isSafeInteger(usage.total_tokens) || usage.total_tokens <= 0 ||
            usage.total_tokens < usage.prompt_tokens || usage.total_tokens < usage.completion_tokens) {
          failures.push(`${candidate.provider}:invalid_usage`);
          continue;
        }
        this.logger.log(`AI generation completed via ${candidate.provider}: ${usage.total_tokens} tokens`);
        const cost = estimateTextCost(candidate.model, usage.prompt_tokens, usage.completion_tokens);
        if (!cost.known) this.logger.warn(`模型 ${candidate.model} 不在价目表中，已按最高单价计费，请补充 model-pricing.ts`);
        return { content, model: candidate.model, provider: candidate.provider, latency_ms: Date.now() - startedAt, cost_amount: cost.cny, usage };
      } catch (error) {
        failures.push(`${candidate.provider}:${error instanceof Error ? error.name : 'error'}`);
      }
    }
    this.logger.error(`Routed domestic providers all failed (${route}): ${failures.join(', ')}`);
    throw aiUnavailable(AI_UNAVAILABLE_MESSAGE, 'AI_UNAVAILABLE');
  }

  /** 模型上游调用统一经过这里：瞬时故障（网络、超时、408/409/425/429/5xx）按指数退避重试。 */
  private upstreamFetch(provider: string, attempt: () => Promise<Response>): Promise<Response> {
    const policy = retryPolicyFrom((key, fallback) => this.configService.get(key, fallback as never));
    return fetchWithRetry(attempt, policy, ({ attempt: n, reason, delayMs }) =>
      this.logger.warn(`模型上游 ${provider} 瞬时故障（${reason}），${Math.round(delayMs)}ms 后第 ${n} 次重试`));
  }

  private registerOpenRouterFailure() {
    this.openRouterFailures += 1;
    const threshold = Math.max(1, this.configService.get<number>('OPENROUTER_CIRCUIT_FAILURES', 3));
    if (this.openRouterFailures >= threshold) {
      const cooldownMs = Math.max(1000, this.configService.get<number>('OPENROUTER_CIRCUIT_COOLDOWN_MS', 60000));
      this.openRouterOpenUntil = Date.now() + cooldownMs;
      this.logger.warn(`OpenRouter circuit opened for ${cooldownMs}ms after ${this.openRouterFailures} failures`);
    }
  }

  /**
   * generateText plus the international edition's English-only contract: if the model answers in
   * Chinese although nothing the user typed was Chinese, ask once more in plain English; if it
   * still does not, fail with a clear English error instead of leaking Chinese to the client.
   */
  async generateTextForMarket(params: Parameters<AIService['generateText']>[0] & { userText?: string }): Promise<AIResponse> {
    const { userText = '', ...request } = params;
    const first = await this.generateText(request);
    if (!isGlobalMarket() || hasCjk(userText) || !hasCjk(first.content)) return first;
    const at = first.content.search(/[\u3400-\u9fff]/);
    this.logger.warn(`International generation came back with Chinese text (${(first.content.match(/[\u3400-\u9fff]/g) || []).length} chars, near: ${JSON.stringify(first.content.slice(Math.max(0, at - 40), at + 40))}); retrying once in English`);
    const second = await this.generateText({
      ...request,
      prompt: `${request.prompt}\n\nIMPORTANT: Your previous answer contained Chinese. Answer again in English only, with no Chinese characters at all.`,
    });
    if (hasCjk(second.content)) {
      throw new BadGatewayException({ message: 'The AI did not answer in English. Please try again.', error: 'AI_LANGUAGE_MISMATCH' });
    }
    return {
      ...second,
      latency_ms: first.latency_ms + second.latency_ms,
      cost_amount: first.cost_amount === null && second.cost_amount === null ? null : (first.cost_amount ?? 0) + (second.cost_amount ?? 0),
      usage: {
        prompt_tokens: first.usage.prompt_tokens + second.usage.prompt_tokens,
        completion_tokens: first.usage.completion_tokens + second.usage.completion_tokens,
        total_tokens: first.usage.total_tokens + second.usage.total_tokens,
      },
    };
  }

  async generateArticle(params: {
    topic: string;
    style: string;
    platform: string;
    keywords?: string[];
    /** 用户提供的品牌/产品资料；具体数据和品牌名只能来自这里。 */
    material?: string;
    /** International only: extra instruction when the brief matched review-level compliance rules. */
    complianceHint?: string;
    /** 已核对过的人设字段和品牌资料。空字符串不改变提示词。 */
    referenceBlock?: string;
  }): Promise<{ content: string; visualPrompts?: string[]; unverifiedClaims?: string[]; claimsNotice?: string | null; grounding?: Grounding & { notice: string }; model: string; provider: string; latency_ms: number; cost_amount: number | null; usage: AIResponse['usage'] }> {
    // 根据平台构建不同的提示词
    const platformPrompts: Record<string, string> = {
      xhs: `请为小红书创作一篇爆款笔记，主题：${params.topic}，风格：${params.style}`,
      douyin: `请为抖音创作一个短视频脚本，主题：${params.topic}，风格：${params.style}`,
      wechat: `请为微信公众号创作一篇深度文章，主题：${params.topic}，风格：${params.style}`,
      zhihu: `请为知乎创作一篇专业回答/文章，主题：${params.topic}，风格：${params.style}`,
    };

    const basePrompt = platformPrompts[params.platform] || 
      `请创作一篇关于${params.topic}的内容，风格：${params.style}`;

    const result = await this.generateTextForMarket({
      prompt: isGlobalMarket()
        ? `${englishArticleLead(params.platform, params.topic, params.style)}
Keywords: ${params.keywords?.join(', ') || params.topic}

Requirements:
1. Open with a strong hook
2. Give the reader real value
3. Close with a clear call to action

Do not state specific figures, percentages, prices, ingredients, brand or product names, or medical/performance claims unless they appear in the topic or keywords above; describe benefits in general terms instead.

Write in English only. At the very end, output 3 English prompts for AI image generation (Visual Prompts), one per line, after a line containing ---${materialPromptBlock(params.material, true)}${params.complianceHint ?? ''}`
        : `${basePrompt}
关键词：${params.keywords?.join('、') || params.topic}

要求：
1. 开头要有吸引力
2. 内容要有价值
3. 结尾要有引导
4. 不要写出题目和关键词里没有出现过的具体数字、百分比、价格、成分、品牌或产品名，也不要写功效承诺；没有依据时用概括性的说法
5. ${DOMESTIC_PLAIN_MATH_PROMPT}
6. 不要使用 Markdown 加粗，不要写出 **

请在回答最后输出3个用于AI生图的中文提示词（生图提示词），每个占一行，先单独一行写“生图提示词”，用---分隔；提示词全部用中文描述画面（场景、主体、构图、光线），不要出现英文${materialPromptBlock(params.material, false)}${params.referenceBlock || ''}`,
      maxTokens: 3000,
      route: 'bulk',
      userText: [params.topic, params.style, ...(params.keywords ?? [])].join(' '),
    });

    // 解析视觉提示词（见 visual-prompts.ts）：正文与提示词块分离，保留 3 条完整提示词
    const split = splitArticleAndVisualPrompts(result.content);

    const userText = [params.topic, params.style, ...(params.keywords ?? [])].join(' ');
    const grounding = groundClaims(split.content, userText, params.material);
    const unverifiedClaims = grounding.unverified;

    return {
      content: isGlobalMarket() ? split.content : sanitizeDomesticPlainMath(stripMarkdownStars(split.content)),
      visualPrompts: split.visualPrompts,
      unverifiedClaims,
      claimsNotice: unverifiedClaims.length ? (isGlobalMarket() ? CLAIMS_NOTICE_EN : CLAIMS_NOTICE_ZH) : null,
      grounding: { ...grounding, notice: isGlobalMarket() ? GROUNDING_NOTICE_EN : GROUNDING_NOTICE_ZH },
      model: result.model,
      provider: result.provider,
      latency_ms: result.latency_ms,
      cost_amount: result.cost_amount,
      usage: result.usage,
    };
  }

  async analyzeViralContent(content: string): Promise<any> {
    return (await this.analyzeViralContentWithUsage(content)).analysis;
  }

  async analyzeViralContentWithUsage(content: string): Promise<{ analysis: any } & Omit<AIResponse, 'content'>> {
    const english = isGlobalMarket();
    const screen = english ? evaluateInternationalContent(String(content ?? '')) : evaluateDomesticContent(String(content ?? ''));
    // 先对要分析的文案跑一遍合规筛查（不调模型）。
    if (screen.hits.some((hit) => hit.severity === 'block')) {
      // 命中拦截级规则时不调模型：模型写出的任何评分或「可复制」写法都可能藏在任意字段或截断文本里，只返回确定性的筛查结果。
      // 只命中复核级规则时照常分析，评分在 applyViralCompliance 里压到上限。
      return {
        analysis: applyViralCompliance({}, screen, english),
        model: 'compliance-screen', provider: 'local', latency_ms: 0, cost_amount: 0,
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      };
    }
    const result = await this.generateTextForMarket({
      userText: content,
      prompt: (english
        ? `Analyse what makes the following content go viral:

${content}

Cover these dimensions and answer in JSON with English keys and English text:
1. Headline appeal score and techniques
2. Opening hook analysis
3. Structure of the content
4. Emotional triggers
5. A reusable template`
        : `分析以下内容的爆款要素：

${content}

请从以下维度分析（JSON格式）：
1. 标题吸引力评分和技巧
2. 开头钩子分析
3. 内容结构特点
4. 情绪触发点
5. 可复制的模板`) + viralReviewHint(screen, english) + viralLengthHint(english),
      // 原来 1500，真实测试 4/4 次被截断。预留额度 AI_HOLD_TOKENS.viral=4000，仍够。
      maxTokens: VIRAL_MAX_TOKENS,
    });

    const parsed = parseViralAnalysis(result.content, { completionTokens: result.usage?.completion_tokens, maxTokens: VIRAL_MAX_TOKENS, english });
    const analysis = applyViralCompliance(parsed.analysis, screen, english);
    return { analysis, model: result.model, provider: result.provider, latency_ms: result.latency_ms, cost_amount: result.cost_amount, usage: result.usage };
  }

  /**
   * 每产品（所有租户合计）每日成本上限。开关 AI_PRODUCT_DAILY_COST_CAP_ENABLED 默认关闭；
   * 金额 AI_PRODUCT_DAILY_COST_CAP 默认留空（留空 = 不限制）。超出就拒绝调用模型。
   */
  async assertProductDailyCap(): Promise<void> {
    const get = this.configGet();
    if (!flagFrom(get, 'AI_PRODUCT_DAILY_COST_CAP_ENABLED')) return;
    const cap = numberFrom(get, 'AI_PRODUCT_DAILY_COST_CAP');
    if (cap === undefined) {
      this.logger.warn('AI_PRODUCT_DAILY_COST_CAP_ENABLED is on but AI_PRODUCT_DAILY_COST_CAP is empty: no product cap enforced');
      return;
    }
    const aggregate = await this.prisma.aIGeneration.aggregate({
      where: { status: { in: ['success', 'compliance_blocked'] }, created_at: { gte: chinaDayStart() } },
      _sum: { cost_amount: true },
    });
    const spent = Number(aggregate._sum.cost_amount || 0);
    if (spent >= cap) {
      this.logger.warn(`AI product daily cost cap reached (${spent.toFixed(4)}/${cap})`);
      const domestic = isDomesticMarket(this.marketRegion);
      throw new ServiceUnavailableException({
        message: domestic ? '今日 AI 服务已达产品级用量上限，请明天再试' : 'The AI service has reached its daily limit. Please try again tomorrow.',
        error: 'AI_PRODUCT_DAILY_LIMIT',
      });
    }
  }

  async assertTenantDailyBudget(tenantId: string): Promise<void> {
    await this.assertProductDailyCap();
    const usage = await this.getTenantDailyBudgetUsage(tenantId);
    if (usage.limit > 0 && usage.spent >= usage.limit) {
      // 原来抛英文 Error，经全局过滤器后只剩「服务暂时出错」，用户不知道是额度用完了。
      this.logger.warn(`AI tenant daily budget exceeded (${usage.spent.toFixed(4)}/${usage.limit.toFixed(2)} ${usage.currency}) tenant=${tenantId}`);
      throw new HttpException(
        { message: '今日 AI 用量已达上限，请明天再试', error: 'AI_DAILY_LIMIT' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * 租户每日 AI 成本预算。
   * - 国内版：成本记录（cost_amount）是人民币（见 model-pricing.ts），预算读 AI_TENANT_DAILY_BUDGET_CNY，
   *   默认 140 元——与原来「20 美元 × 折算 7」的效果相同，只是不再经过没有出处的汇率；具体额度需运营确认。
   * - 国际版：沿用美元（境外聚合通道直接返回美元金额）与 AI_TENANT_DAILY_BUDGET_USD，行为不变。
   */
  async getTenantDailyBudgetUsage(tenantId: string) {
    const domestic = isDomesticMarket(this.marketRegion);
    const currency: 'CNY' | 'USD' = domestic ? 'CNY' : 'USD';
    const budget = Math.max(0, Number(domestic
      ? this.configService.get<number>('AI_TENANT_DAILY_BUDGET_CNY', 140)
      : this.configService.get<number>('AI_TENANT_DAILY_BUDGET_USD', 20)) || 0);
    const withLegacy = (u: { spent: number; limit: number; remaining: number }) =>
      currency === 'USD' ? { spent_usd: u.spent, limit_usd: u.limit, remaining_usd: u.remaining } : {};
    if (budget === 0) {
      return { currency, spent: 0, limit: 0, remaining: -1, usage_ratio: 0, warning_level: 'disabled', ...withLegacy({ spent: 0, limit: 0, remaining: -1 }) };
    }
    const dayStart = chinaDayStart();
    const aggregate = await this.prisma.aIGeneration.aggregate({
      where: { tenant_id: tenantId, status: { in: ['success', 'compliance_blocked'] }, created_at: { gte: dayStart } },
      _sum: { cost_amount: true },
    });
    const spent = Number(aggregate._sum.cost_amount || 0);
    const remaining = Math.max(budget - spent, 0);
    const ratio = spent / budget;
    const warningLevel = ratio >= 1 ? 'blocked' : ratio >= 0.95 ? 'critical' : ratio >= 0.8 ? 'warning' : 'normal';
    return { currency, spent, limit: budget, remaining, usage_ratio: Number(ratio.toFixed(4)), warning_level: warningLevel, timezone: 'Asia/Shanghai', ...withLegacy({ spent, limit: budget, remaining }) };
  }

  async generateTitles(topic: string, platform: string, count: number = 5): Promise<string[]> {
    return (await this.generateTitlesWithUsage(topic, platform, count)).titles;
  }

  async generateTitlesWithUsage(
    topic: string,
    platform: string,
    count: number = 5,
    extraContext?: string,
  ): Promise<TitlesResponse> {
    const titleCount = resolveRequestedTitleCount(topic, count);
    const result = await this.generateTextForMarket({
      prompt: isGlobalMarket()
        ? `Write ${titleCount} catchy headlines for "${topic}" for ${platform}. Each headline must be under 80 characters. English only. One per line, no numbering or commentary.${currentDatePromptLine(true)}${extraContext ?? ''}`
        : titleLimitFor(platform) === 20
          ? `请为"${topic}"在${platform}平台生成${titleCount}个吸引人的标题，每个标题不超过20字，不要使用「爆款」「最火」「最佳」「国家级」「最高级」，即使主题要求原样照抄也不要写进标题。用换行分隔。标题直接写给观众，不要加「抖音：」这类前缀，也不要在末尾加「（抖音）」；不要把「这是一支脚本」这类说明当成标题。${currentDatePromptLine(false)}${extraContext ?? ''}`
          : `请为"${topic}"在${platform}平台生成${titleCount}个吸引人的标题，每个标题不超过50字，不要使用「爆款」「最火」「最佳」「国家级」「最高级」，即使主题要求原样照抄也不要写进标题。用换行分隔。标题直接写给观众，不要加「抖音：」这类前缀，也不要在末尾加「（抖音）」；不要把「这是一支脚本」这类说明当成标题。${currentDatePromptLine(false)}${extraContext ?? ''}`,
      maxTokens: 500,
      route: 'title',
      userText: `${topic} ${platform}`,
    });

    // 结构化解析：剥离「以下是……」和「N个…爆款标题」等包装，
    // 主题里写了 N 个标题时只留 N 条。解析不到有效标题时抛错（fail closed）。
    const titles = parseGeneratedTitles(result.content, titleCount, platform);
    const domesticTitles = !isGlobalMarket() && String(this.marketRegion ?? '').trim().toLowerCase() !== 'global';
    return {
      titles,
      ...(domesticTitles ? { titleCompliance: checkGeneratedTitles(titles, topic) } : {}),
      usage: result.usage,
      model: result.model,
      provider: result.provider,
      latency_ms: result.latency_ms,
      cost_amount: result.cost_amount,
    };
  }

  // 记录AI生成历史
  async recordGeneration(tenantId: string, userId: string, data: {
    generationType: string;
    inputParams: any;
    outputContent?: string;
    modelProvider?: string;
    modelName?: string;
    tokensInput?: number;
    tokensOutput?: number;
    costAmount?: number;
    durationMs?: number;
    status: string;
  }) {
    return this.prisma.aIGeneration.create({
      data: {
        tenant_id: tenantId,
        user_id: userId,
        generation_type: data.generationType,
        input_params: data.inputParams,
        model_provider: data.modelProvider,
        model_name: data.modelName,
        output_content: data.outputContent,
        tokens_input: data.tokensInput,
        tokens_output: data.tokensOutput,
        cost_amount: data.costAmount,
        duration_ms: data.durationMs,
        status: data.status,
        completed_at: data.status === 'success' ? new Date() : undefined,
      },
    });
  }

  // ========== FAL.AI 图片生成 (nano-banana-pro) ==========
  
  async generateImage(params: {
    prompt: string;
    size?: string;
    style?: string;
    seed?: number;
  }): Promise<{ url: string; revisedPrompt?: string; provider: string; model: string; cost_amount?: number | null }> {
    // 国内版图片：MiniMax 优先（MINIMAX_CN_API_KEY 或 MINIMAX_API_KEY），
    // 其次方舟，再次通义万相。不论环境里有没有 FAL_API_KEY，都不走境外 fal.ai。
    if (isDomesticMarket(this.marketRegion)) {
      if (this.minimax.imageEnabled) return this.persistDomesticImage(await this.generateImageMinimax(params));
      if (!this.arkApiKey && !this.qwenApiKey && this.cnImageTest.enabled) {
        return this.persistDomesticImage(await this.generateImageCnTest(params));
      }
      try {
        if (this.arkApiKey) {
          try {
            return this.persistDomesticImage(await this.generateImageArk(params));
          } catch (arkError) {
            const detail = arkError instanceof Error ? arkError.message : 'error';
            this.logger.warn(`Seedream image generation failed: ${detail}`);
            if (!this.qwenApiKey) throw arkError;
          }
        }
        return this.persistDomesticImage(await this.generateImageDashScope(params));
      } catch (error) {
        if (error instanceof HttpException) throw error;
        const detail = error instanceof Error ? error.message : 'error';
        this.logger.error(`DashScope image generation failed: ${detail}`);
        // 通义万相的内容安全拦截是用户能处理的原因，单独说清楚
        if (/DataInspectionFailed/.test(detail)) {
          throw new BadRequestException({ message: '封面描述没有通过内容安全检查，请修改主题或描述后重试', error: 'AI_IMAGE_INSPECTION_FAILED' });
        }
        throw (this.qwenApiKey || this.arkApiKey)
          ? aiUnavailable(AI_IMAGE_UNAVAILABLE_MESSAGE, 'AI_IMAGE_UNAVAILABLE')
          : aiUnavailable(AI_NOT_CONFIGURED_MESSAGE, 'AI_NOT_CONFIGURED');
      }
    }
    if (!this.falApiKey) {
      throw new Error('FAL_API_KEY not configured');
    }

    // 解析尺寸
    const sizeMap: Record<string, { width: number; height: number }> = {
      '256x256': { width: 256, height: 256 },
      '512x512': { width: 512, height: 512 },
      '1024x1024': { width: 1024, height: 1024 },
      '1280x720': { width: 1280, height: 720 },
      '720x1280': { width: 720, height: 1280 },
    };
    const { width, height } = sizeMap[params.size || '1024x1024'] || { width: 1024, height: 1024 };

    // 增强提示词
    const styleEnhancements: Record<string, string> = {
      professional: 'Professional, clean, minimal, high quality, commercial photography style',
      humorous: 'Fun, vibrant, colorful, cartoon illustration style',
      xhs_influencer: 'Aesthetic, Instagram style, trendy, high saturation, warm tones',
      emotional: 'Warm, emotional, soft lighting, heartfelt',
      storytelling: 'Cinematic, storytelling, dramatic lighting, narrative scene',
      casual: 'Casual, lifestyle, natural light, relaxed atmosphere',
    };
    const enhancedPrompt = params.style && styleEnhancements[params.style]
      ? `${params.prompt}, ${styleEnhancements[params.style]}, 8k, high detail, masterpiece`
      : `${params.prompt}, high quality, 8k, masterpiece`;

    try {
      this.logger.log('Generating image with fal.ai nano-banana-pro...');

      // fal.ai 使用异步队列模式，先提交任务
      const submitResponse = await fetch('https://fal.run/fal-ai/nano-banana-pro', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Key ${this.falApiKey}`,
        },
        body: JSON.stringify({
          prompt: enhancedPrompt,
          image_size: { width, height },
          seed: params.seed || Math.floor(Math.random() * 1000000),
          num_images: 1,
        }),
      });

      if (!submitResponse.ok) {
        const error = await submitResponse.text();
        throw new Error(`fal.ai submit error: ${error}`);
      }

      const submitData = await submitResponse.json();
      const requestId = submitData.request_id;

      this.logger.log(`fal.ai request submitted: ${requestId}`);

      // 轮询获取结果
      let result = null;
      const maxAttempts = 60; // 最多等待30秒
      for (let i = 0; i < maxAttempts; i++) {
        await new Promise(resolve => setTimeout(resolve, 500)); // 等待0.5秒

        const statusResponse = await fetch(`https://fal.run/fal-ai/nano-banana-pro/requests/${requestId}`, {
          headers: {
            'Authorization': `Key ${this.falApiKey}`,
          },
        });

        if (!statusResponse.ok) {
          continue;
        }

        const statusData = await statusResponse.json();
        
        if (statusData.status === 'completed') {
          result = statusData;
          break;
        } else if (statusData.status === 'failed') {
          throw new Error(`fal.ai generation failed: ${statusData.error}`);
        }
      }

      if (!result) {
        throw new Error('fal.ai generation timeout');
      }

      // 获取生成的图片URL
      const imageUrl = result.images?.[0]?.url || result.image?.url;
      
      this.logger.log(`fal.ai image generated: ${imageUrl}`);

      return {
        url: imageUrl,
        revisedPrompt: enhancedPrompt,
        provider: 'fal.ai',
        model: 'nano-banana-pro',
      };
    } catch (error) {
      this.logger.error('fal.ai image generation failed:', error);
      throw error;
    }
  }

  /** 通义万相文生图：提交异步任务，轮询到 SUCCEEDED 取结果地址（结果地址约 24 小时有效）。 */
  /** MiniMax image-01 出图 → 写入本地媒体目录 → 返回 /api/v1/ai/media/ 地址（不把供应商临时链接给前端）。 */
  private async generateImageMinimax(params: { prompt: string; size?: string }): Promise<{ url: string; revisedPrompt?: string; provider: string; model: string; cost_amount: number }> {
    let image: { mimeType: string; buffer: Buffer };
    try {
      image = await minimaxImage(this.minimax, params.prompt, params.size);
    } catch (error) {
      const e = error instanceof MinimaxError ? error : null;
      this.logger.error(`MiniMax 出图失败：${error instanceof Error ? error.message : 'error'}`);
      if (e?.insufficientBalance) throw aiUnavailable('图片服务余额不足，已停止生成封面', 'AI_IMAGE_UNAVAILABLE');
      if (e?.code === 1026 || e?.code === 1027) throw new BadRequestException({ message: '封面描述没有通过内容安全检查，请修改主题或描述后重试', error: 'AI_IMAGE_INSPECTION_FAILED' });
      throw aiUnavailable(AI_IMAGE_UNAVAILABLE_MESSAGE, 'AI_IMAGE_UNAVAILABLE');
    }
    const stored = await persistGeneratedImageBuffer(image.buffer, image.mimeType, { env: process.env });
    return { url: stored.url, revisedPrompt: params.prompt, provider: 'minimax', model: this.minimax.imageModel, cost_amount: estimateImageCost(this.minimax.imageModel, 1).cny };
  }

  /** 国内版出图后把供应商临时外链转存到 OSS 或本地持久化目录。失败时保留原地址，不让生成崩溃。 */
  private async persistDomesticImage<T extends { url: string }>(generated: T): Promise<T> {
    const next = await persistGeneratedImageOrKeep(generated.url, { env: process.env });
    if (next !== generated.url) this.logger.log(`国内配图已持久化 host=${(() => { try { return new URL(generated.url).host; } catch { return 'local'; } })()}`);
    else if (/^https:\/\//i.test(generated.url)) this.logger.warn('国内配图持久化未完成，暂时保留供应商地址');
    return { ...generated, url: next };
  }

  /** 封面出图是否已配置。未配置时轮播走本地排版回退，不占额度。 */
  imageGenerationConfigured(): boolean {
    if (isDomesticMarket(this.marketRegion)) {
      return this.minimax.imageEnabled || Boolean(this.arkApiKey || this.qwenApiKey);
    }
    return Boolean(this.falApiKey);
  }

  /** 朗读是否已开通（界面据此显示中文提示）。 */
  ttsStatus() {
    const plan = ttsProviderPlan(process.env);
    const enabled = plan.provider === 'minimax' ? this.minimax.ttsEnabled : plan.cosyvoiceConfigured;
    return { enabled, provider: plan.provider, model: enabled ? (plan.provider === 'minimax' ? this.minimax.ttsModel : plan.model) : null, voices: plan.voices, message: plan.message };
  }

  /** MiniMax 同步语音合成，返回 mp3；按 usage_characters 与官方单价记成本台账（人民币）。 */
  async synthesizeSpeech(tenantId: string, text: string, voice?: string): Promise<{ buffer: Buffer; costCny: number; characters: number }> {
    const plan = ttsProviderPlan(process.env);
    if (plan.provider === 'cosyvoice') {
      throw aiUnavailable(plan.cosyvoiceConfigured ? '阿里云 CosyVoice 已预留配置，当前版本仍使用 MiniMax 朗读。' : '待填入：阿里云 CosyVoice 密钥。未配置时不调用该服务。', 'AI_TTS_NOT_CONFIGURED');
    }
    if (!this.minimax.ttsEnabled) throw aiUnavailable('朗读服务未开通：管理员还没有配置语音服务密钥。', 'AI_TTS_NOT_CONFIGURED');
    const voiceId = resolveTtsVoiceId(process.env, voice);
    let out: { buffer: Buffer; characters: number };
    try {
      out = await minimaxTts({ ...this.minimax, voiceId }, text);
    } catch (error) {
      const e = error instanceof MinimaxError ? error : null;
      this.logger.error(`MiniMax 朗读失败：${error instanceof Error ? error.message : 'error'}`);
      throw aiUnavailable(e?.insufficientBalance ? '朗读服务余额不足，已停止朗读' : '朗读服务暂时不可用，请稍后再试', 'AI_TTS_UNAVAILABLE');
    }
    const characters = out.characters || text.length;
    const costCny = estimateTtsCost(this.minimax.ttsModel, characters).cny;
    try {
      await (this.prisma as any).costLedger?.create?.({ data: { tenant_id: tenantId, source: 'tts', tokens_used: 0, cost_est_usd: 0, cost_est_cny: costCny, model_name: this.minimax.ttsModel } });
    } catch (error) {
      this.logger.warn(`朗读成本记账失败：${error instanceof Error ? error.message : 'error'}`);
    }
    return { buffer: out.buffer, costCny, characters };
  }

  /** 测试通道：OpenRouter 出图 → 写入本地媒体目录 → 返回 /api/v1/ai/media/ 地址（不把境外临时链接给前端）。 */
  private async generateImageCnTest(params: { prompt: string; size?: string }): Promise<{ url: string; revisedPrompt?: string; provider: string; model: string; cost_amount: number | null }> {
    const res = await fetch(OPENROUTER_IMAGE_URL, {
      signal: AbortSignal.timeout(120000),
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.cnImageTest.apiKey}` },
      body: JSON.stringify({
        model: this.cnImageTest.model,
        modalities: ['image', 'text'],
        usage: { include: true },
        messages: [{ role: 'user', content: `为中文社交平台内容生成一张封面图（${params.size || '1024x1024'}，画面里不要出现文字）：${params.prompt}` }],
      }),
    });
    if (res.status === 402) {
      throw aiUnavailable('测试图片服务余额不足，已停止生成封面', 'AI_IMAGE_UNAVAILABLE');
    }
    if (!res.ok) {
      this.logger.error(`测试图片通道失败：HTTP ${res.status}`);
      throw aiUnavailable(AI_IMAGE_UNAVAILABLE_MESSAGE, 'AI_IMAGE_UNAVAILABLE');
    }
    const json = await res.json();
    const image = parseOpenRouterImage(json);
    const stored = await persistGeneratedImageBuffer(image.buffer, image.mimeType, { env: process.env });
    const usd = openRouterCostUsd(json);
    this.logger.log(`测试图片通道出图：${this.cnImageTest.model}，${image.buffer.length} 字节，费用（美元，供应商回报）${usd ?? '未回报'}`);
    // cost_amount 记人民币；供应商只回报美元，这里不自行换算，记 null，费用另在测试报告里按美元记录。
    return { url: stored.url, revisedPrompt: params.prompt, provider: 'openrouter-test', model: this.cnImageTest.model, cost_amount: null };
  }

  private async generateImageDashScope(params: { prompt: string; size?: string; seed?: number }): Promise<{ url: string; revisedPrompt?: string; provider: string; model: string; cost_amount: number }> {
    if (!this.qwenApiKey) {
      throw new Error('国内版图片生成使用通义万相，需要配置 DASHSCOPE_API_KEY（已废弃别名 QWEN_API_KEY）');
    }
    const sizes: Record<string, string> = {
      '256x256': '512*512', '512x512': '512*512', '1024x1024': '1024*1024',
      '1280x720': '1280*720', '720x1280': '720*1280',
    };
    const size = sizes[params.size || '1024x1024'] ?? '1024*1024';
    const model = this.configService.get('DASHSCOPE_IMAGE_MODEL', FENFAXIA_MODELS.imageWan);
    const submit = await fetch(DASHSCOPE_IMAGE_SYNTHESIS, {
      signal: AbortSignal.timeout(DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.qwenApiKey}`,
        'X-DashScope-Async': 'enable',
      },
      body: JSON.stringify({
        model,
        input: { prompt: params.prompt },
        parameters: { size, n: 1, ...(params.seed ? { seed: params.seed } : {}) },
      }),
    });
    if (!submit.ok) throw new Error(`通义万相提交失败：${submit.status}`);
    const taskId = (await submit.json())?.output?.task_id;
    if (!taskId) throw new Error('通义万相未返回任务编号');

    const attempts = Math.max(1, Number(this.configService.get('DASHSCOPE_IMAGE_POLL_ATTEMPTS', 60)));
    const intervalMs = Math.max(0, Number(this.configService.get('DASHSCOPE_IMAGE_POLL_INTERVAL_MS', 1000)));
    for (let i = 0; i < attempts; i += 1) {
      if (intervalMs) await new Promise((resolve) => setTimeout(resolve, intervalMs));
      const res = await fetch(`${DASHSCOPE_TASKS}${encodeURIComponent(taskId)}`, {
        signal: AbortSignal.timeout(DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS),
        headers: { Authorization: `Bearer ${this.qwenApiKey}` },
      });
      if (!res.ok) continue;
      const output = (await res.json())?.output;
      if (output?.task_status === 'SUCCEEDED') {
        const url = output?.results?.find((r: any) => r?.url)?.url;
        if (!url) throw new Error('通义万相未返回图片地址');
        return { url, revisedPrompt: output?.results?.[0]?.actual_prompt ?? params.prompt, provider: 'dashscope', model, cost_amount: estimateImageCost(model, 1).cny };
      }
      if (output?.task_status === 'FAILED' || output?.task_status === 'CANCELED') {
        throw new Error(`通义万相生成失败：${output?.code ?? output?.task_status}`);
      }
    }
    throw new Error('通义万相生成超时');
  }

  /** 方舟 Seedream。失败时由 generateImage 退回通义万相，不调用境外图片接口。 */
  private async generateImageArk(params: { prompt: string }): Promise<{ url: string; revisedPrompt?: string; provider: string; model: string; cost_amount: number }> {
    const model = String(this.configService.get('ARK_IMAGE_MODEL', FENFAXIA_MODELS.image) || FENFAXIA_MODELS.image);
    const response = await fetch(FENFAXIA_ARK_IMAGE, {
      signal: AbortSignal.timeout(DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS),
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.arkApiKey}` },
      body: JSON.stringify({ model, prompt: params.prompt, size: '2K', response_format: 'url', watermark: false }),
    });
    if (!response.ok) throw new Error(`Seedream 提交失败：${response.status}`);
    const url = (await response.json())?.data?.[0]?.url;
    if (!url) throw new Error('Seedream 未返回图片地址');
    return { url, revisedPrompt: params.prompt, provider: 'ark', model, cost_amount: estimateImageCost(model, 1).cny };
  }

  /**
   * 国内短视频：Seedance，其次可灵（仅当 FENFAXIA_KLING_API_BASE 已配置），再通义万相。
   * 都不可用时只返回脚本，不调用 FAL。可灵的鉴权细节文档标为待核实，这里只在基址已填写时发送。
   */
  async generateDomesticVideo(params: { prompt: string; seconds?: number }): Promise<{
    mode: 'task' | 'script_only';
    provider: string;
    model: string;
    taskId: string;
    fallback: boolean;
    cost_amount: number | null;
  }> {
    const empty = { mode: 'script_only' as const, provider: '', model: '', taskId: '', fallback: true, cost_amount: null };
    if (!isDomesticMarket(this.marketRegion)) return empty;
    const seconds = Math.max(4, Math.min(15, Math.round(Number(params.seconds) || 10)));
    if (this.arkApiKey) {
      try {
        const model = String(this.configService.get('ARK_VIDEO_MODEL', FENFAXIA_MODELS.video) || FENFAXIA_MODELS.video);
        const response = await fetch(FENFAXIA_ARK_VIDEO, {
          signal: AbortSignal.timeout(DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS),
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.arkApiKey}` },
          body: JSON.stringify({ model, content: [{ type: 'text', text: params.prompt }], resolution: '720p', ratio: '9:16', duration: seconds }),
        });
        if (!response.ok) throw new Error(`seedance ${response.status}`);
        const data = await response.json();
        const taskId = String(data?.id || data?.data?.id || '');
        if (!taskId) throw new Error('seedance missing task');
        return { mode: 'task', provider: 'ark', model, taskId, fallback: false, cost_amount: (DOMESTIC_VIDEO_CNY_PER_SECOND[model] ?? null) === null ? null : DOMESTIC_VIDEO_CNY_PER_SECOND[model] * seconds };
      } catch (error) {
        this.logger.warn(`Seedance video submit failed: ${error instanceof Error ? error.name : 'error'}`);
      }
    }
    const klingBase = String(this.configService.get('FENFAXIA_KLING_API_BASE', '') ?? '').trim();
    if (klingBase && this.klingAccessKey && this.klingSecretKey && isDomesticHttpUrl(klingBase)) {
      try {
        const response = await fetch(`${klingBase.replace(/\/$/, '')}/v1/videos/text2video`, {
          signal: AbortSignal.timeout(DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS),
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.klingAccessKey}` },
          body: JSON.stringify({ model: 'kling-v3', prompt: params.prompt, duration: seconds, mode: '720p' }),
        });
        if (!response.ok) throw new Error(`kling ${response.status}`);
        const data = await response.json();
        const taskId = String(data?.data?.task_id || data?.task_id || '');
        if (!taskId) throw new Error('kling missing task');
        return { mode: 'task', provider: 'kling', model: 'kling-v3', taskId, fallback: true, cost_amount: DOMESTIC_VIDEO_CNY_PER_SECOND['kling-v3'] * seconds };
      } catch (error) {
        this.logger.warn(`Kling video submit failed: ${error instanceof Error ? error.name : 'error'}`);
      }
    }
    if (this.qwenApiKey) {
      try {
        const model = String(this.configService.get('DASHSCOPE_VIDEO_MODEL', FENFAXIA_MODELS.videoWan) || FENFAXIA_MODELS.videoWan);
        const response = await fetch(FENFAXIA_DASHSCOPE_VIDEO, {
          signal: AbortSignal.timeout(DOMESTIC_IMAGE_REQUEST_TIMEOUT_MS),
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.qwenApiKey}`,
            'X-DashScope-Async': 'enable',
          },
          body: JSON.stringify({ model, input: { prompt: params.prompt }, parameters: { resolution: '720P', duration: seconds } }),
        });
        if (!response.ok) throw new Error(`wan ${response.status}`);
        const taskId = String((await response.json())?.output?.task_id || '');
        if (!taskId) throw new Error('wan missing task');
        return { mode: 'task', provider: 'dashscope', model, taskId, fallback: true, cost_amount: (DOMESTIC_VIDEO_CNY_PER_SECOND[model] ?? null) === null ? null : DOMESTIC_VIDEO_CNY_PER_SECOND[model] * seconds };
      } catch (error) {
        this.logger.warn(`Wan video submit failed: ${error instanceof Error ? error.name : 'error'}`);
      }
    }
    this.logger.warn('国内视频供应商都不可用，只保留脚本');
    return empty;
  }

  /**
   * 短视频分镜脚本。原来在 web-cn 的 Next 路由里直连 openrouter.ai（境外）；
   * 现在由后端按市场选择供应商（国内版只走境内），并记预算与生成记录。
   */
  async generateScript(input: { topic: string; type?: string; platform?: string }): Promise<{
    title: string;
    scenes: Array<{ visual: string; subtitle: string; time: number }>;
  } & Omit<AIResponse, 'content'>> {
    const prompt = buildScriptPrompt(input.topic, input.type || (isGlobalMarket() ? 'viral explainer' : '爆款解说'), input.platform || (isGlobalMarket() ? 'TikTok' : '抖音'));
    const attempt = async (extra: string, maxTokens: number) => {
      const generated = await this.generateTextForMarket({
        userText: `${input.topic} ${input.type ?? ''} ${input.platform ?? ''}`,
        prompt: prompt + extra,
        maxTokens,
        temperature: 0.8,
        route: 'bulk',
      });
      try {
        const parsed = parseScriptJson(generated.content);
        const scenes = (Array.isArray(parsed?.scenes) ? parsed.scenes : [])
          .slice(0, MAX_SCRIPT_SCENES)
          .map((scene: any) => ({
            visual: String(scene?.visual ?? '').trim(),
            subtitle: String(scene?.subtitle ?? '').trim(),
            time: Math.min(30, Math.max(1, Math.round(Number(scene?.time) || 6))),
          }))
          .filter((scene: { visual: string; subtitle: string }) => scene.visual || scene.subtitle);
        return scenes.length ? { generated, parsed, scenes } : null;
      } catch {
        return null;
      }
    };
    // 解析失败（常见原因：输出被截断）：再试一次，要求更短、只输出 JSON，并放宽长度上限。
    const ok = (await attempt('', 2000)) ?? (await attempt(isGlobalMarket()
      ? '\n\nKeep it to 5 short scenes. Output the JSON object only.'
      : '\n\n请控制在 5 个简短分镜以内，只输出 JSON 对象。', 3000));
    if (!ok) {
      throw new BadGatewayException(isGlobalMarket()
        ? { message: 'The AI returned a script in an unreadable format. Please try again.', error: 'AI_BAD_OUTPUT' }
        : { message: 'AI 返回的分镜格式无法读取，请重试', error: 'AI_BAD_OUTPUT' });
    }
    const { generated: result, parsed, scenes } = ok;
    const { content: _content, ...meta } = result;
    return { title: String(parsed?.title || input.topic), scenes, ...meta };
  }

  private minimaxVisionConfig() {
    const read = (name: string) => String(this.configService.get(name, '') ?? '');
    return resolveMinimaxVisionConfig({
      MARKET_REGION: this.marketRegion || 'cn',
      MINIMAX_CN_API_KEY: read('MINIMAX_CN_API_KEY'),
      MINIMAX_API_KEY: read('MINIMAX_API_KEY'),
      MINIMAX_API_BASE: read('MINIMAX_API_BASE'),
      MINIMAX_VISION_API_BASE: read('MINIMAX_VISION_API_BASE'),
      MINIMAX_VISION_MODEL: read('MINIMAX_VISION_MODEL'),
    });
  }

  private imageRecognizeConfigured(): boolean {
    return this.minimaxVisionConfig().enabled || Boolean(this.qwenApiKey);
  }

  imageRecognizeStatus() {
    if (!isDomesticMarket(this.marketRegion) && this.marketRegion) {
      return { available: false, notice: IMAGE_RECOGNIZE_GLOBAL_ONLY };
    }
    if (this.localStub) return { available: true, notice: '当前为本地联调，识别结果不会调用外部模型。' };
    if (!this.imageRecognizeConfigured()) return { available: false, notice: IMAGE_RECOGNIZE_UNAVAILABLE };
    return { available: true, notice: '可拍摄或从相册选择图片，识别画面内容并给出可写主题。' };
  }

  /** 识别前审核。失败或不可达时抛错，调用方不得再占额度或调模型。 */
  async assertRecognizeImageAllowed(input: RecognizeImageInput): Promise<void> {
    if (!isDomesticMarket(this.marketRegion) && this.marketRegion) {
      throw new BadRequestException(IMAGE_RECOGNIZE_GLOBAL_ONLY);
    }
    let image;
    try {
      image = decodeRecognizeImage(input);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '图片无法识别');
    }
    const hint = String(input.hint ?? '').slice(0, 200);
    const hintModeration = moderateRecognizeHint(hint);
    if (hintModeration.blocked) {
      throw new BadRequestException({
        message: hintModeration.message,
        error: hintModeration.unreachable ? 'IMAGE_MODERATION_UNREACHABLE' : 'IMAGE_MODERATION_BLOCKED',
      });
    }
    const remote = await moderateRecognizeRemote(
      image,
      String(this.configService.get('IMAGE_RECOGNIZE_MODERATION_URL', '') ?? ''),
    );
    if (remote.blocked) {
      throw new BadRequestException({
        message: remote.message,
        error: remote.unreachable ? 'IMAGE_MODERATION_UNREACHABLE' : 'IMAGE_MODERATION_BLOCKED',
      });
    }
  }

  /**
   * 国内版拍照/图片识别。先过内容审核；审核失败或不可达时不调用模型。
   * 每日费用上限由接口层 withReservation / assertTenantDailyBudget 在调用本方法前拦住。
   * 视觉模型优先 MiniMax（MINIMAX_CN_API_KEY，其次 MINIMAX_API_KEY）；没有 MiniMax 密钥时才回退通义千问。
   */
  async recognizeImage(input: RecognizeImageInput, tenantId?: string): Promise<RecognizeImageResult> {
    await this.assertRecognizeImageAllowed(input);
    if (tenantId) await this.assertTenantDailyBudget(tenantId);
    const image = decodeRecognizeImage(input);
    const hint = String(input.hint ?? '').slice(0, 200);
    if (this.localStub) return localStubRecognizeResult();
    const vision = this.minimaxVisionConfig();
    if (!vision.enabled && !this.qwenApiKey) {
      throw new ServiceUnavailableException({ message: IMAGE_RECOGNIZE_UNAVAILABLE, error: 'AI_NOT_CONFIGURED' });
    }
    try {
      if (vision.enabled) {
        return await recognizeImageWithMinimax({
          image,
          hint,
          apiKey: vision.apiKey,
          model: vision.model,
          endpoint: vision.endpoint,
        });
      }
      return await recognizeImageWithQwen({
        image,
        hint,
        apiKey: this.qwenApiKey,
        model: String(this.configService.get('QWEN_VL_MODEL', QWEN_VL_DEFAULT_MODEL) || QWEN_VL_DEFAULT_MODEL),
        endpoint: DOMESTIC_CHAT_ENDPOINTS.qwen,
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const status = typeof error === 'object' && error && 'status' in error ? Number((error as { status?: unknown }).status) : 0;
      const message = error instanceof Error ? error.message : '图片识别服务暂不可用，请稍后再试';
      if (status === 400) throw new BadRequestException({ message, error: 'IMAGE_MODERATION_BLOCKED' });
      this.logger.error(`图片识别失败：${error instanceof Error ? error.message : 'unknown'}`);
      throw new ServiceUnavailableException({ message, error: status === 502 ? 'AI_BAD_OUTPUT' : 'AI_UNAVAILABLE' });
    }
  }
}
