import { MATERIAL_MAX_CHARS } from './grounding';
import { BadRequestException, Controller, Optional, Post, Get, Body, UseGuards, UseInterceptors, Request, Headers, Res, HttpCode } from '@nestjs/common';
import { AiConcurrencyInterceptor } from './ai-concurrency.interceptor';
import { aiTextLabel, labelAiGeneratedText } from '../../common/ai-content-label';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AIService } from './ai.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AiAllowanceService } from './ai-allowance.service';
import { AI_HOLD_TOKENS } from './ai-holds';
import { normalizeIdempotencyKey } from '../system/usage.service';
import { ComplianceService, globalReviewHint } from './compliance.service';
import { ProvenanceService } from '../../common/provenance/provenance.service';
import { planCoverCarousel } from './cover-carousel';
import { aiClipPlan, asrPlan, slideVideoPlan } from './media-plan';
import { ContentPackService } from './content-pack.service';
import { skillGuidanceForPrompt } from '../growth/skills/skill-guidance';

@ApiTags('ai')
@UseInterceptors(AiConcurrencyInterceptor)
@Controller('ai')
export class AIController {
  constructor(
    private readonly aiService: AIService,
    private readonly allowance: AiAllowanceService,
    private readonly compliance: ComplianceService,
    // Optional so modules that build the controller without provenance (older tests) keep working: no signing then.
    @Optional() private readonly provenance?: ProvenanceService,
    @Optional() private readonly contentPack?: ContentPackService,
  ) {}

  @Get('usage')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取今日 AI 成本预算与预警' })
  async getUsage(@Request() req: any) {
    return this.aiService.getTenantDailyBudgetUsage(req.user.tenantId);
  }

  @Post('generate/article')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'AI文章生成' })
  async generateArticle(@Request() req: any, @Body() body: any, @Headers('idempotency-key') idempotencyKey?: string) {
    const { topic, style, platform, keywords } = body;
    const material = typeof body?.material === 'string' ? body.material.slice(0, MATERIAL_MAX_CHARS) : undefined;
    // Refuse prohibited requests before any quota hold (China: 刷单 / 虚假好评 / 虚构证言; global: fake reviews and the international request rules).
    this.compliance.guardRequest(topic, style, material, ...(Array.isArray(keywords) ? keywords.map(String) : [typeof keywords === 'string' ? keywords : undefined]));
    // International /create: brief precheck before any hold or model call (block stops here).
    const global = this.compliance.isGlobal();
    const brief = global
      ? this.compliance.precheckGlobalBrief(topic, style, material, ...(Array.isArray(keywords) ? keywords.map(String) : [typeof keywords === 'string' ? keywords : undefined]))
      : null;
    return this.allowance.withReservation({
      tenantId: req.user.tenantId,
      kind: 'article',
      holdTokens: AI_HOLD_TOKENS.article,
      idempotencyKey: normalizeIdempotencyKey(idempotencyKey),
      run: async () => {
        const refs = !global && this.contentPack
          ? await this.contentPack.generationReferences(req.user.tenantId, typeof body?.personaId === 'string' ? body.personaId : undefined, String(topic ?? ''))
          : { referencedFields: [] as string[], brandCitations: [] as Array<{ chunkId: string; heading: string; excerpt: string }>, promptExtra: '' };
        const skillGuide = !global ? skillGuidanceForPrompt(typeof body?.skillId === 'string' ? body.skillId : undefined) : '';
        const referenceBlock = [refs.promptExtra, skillGuide].filter(Boolean).join('\n');
        const result = await this.aiService.generateArticle({
          topic,
          style: style || 'professional',
          platform: platform || 'xhs',
          keywords,
          material,
          ...(brief ? { complianceHint: globalReviewHint(brief.hits) } : {}),
          ...(referenceBlock ? { referenceBlock } : {}),
        });
        // International: post-check the draft (block withholds it; review flags it for a person).
        const compliance = brief ? this.compliance.postcheckGlobalDraft(result.content, brief) : undefined;
        // 显式标识（《人工智能生成合成内容标识办法》）：正文本身带「AI 生成」，
        // 复制、保存、分发时不会丢；留存的生成记录里也是带标识的版本。
        const labelled = labelAiGeneratedText(result.content);
        return {
          tokens: result.usage.total_tokens,
          attachContentId: 'text' as const,
          response: {
            ...result,
            content: labelled,
            aiGenerated: true,
            aiLabel: aiTextLabel(),
            referenced_fields: refs.referencedFields,
            brand_citations: refs.brandCitations,
            ...(skillGuide ? { skill_notice: '已按所选技能的方法起草。技能里的平台限额仍是待审核，不是已核验。' } : {}),
            ...(compliance ? { compliance } : {}),
          },
          generation: {
            userId: req.user.sub,
            generationType: 'article',
            inputParams: { topic, style, platform, keywords },
            outputContent: labelled,
            modelProvider: result.provider,
            modelName: result.model,
            tokensInput: result.usage.prompt_tokens,
            tokensOutput: result.usage.completion_tokens,
            costAmount: result.cost_amount ?? undefined,
            durationMs: result.latency_ms,
            status: 'success',
          },
        };
      },
    });
  }

  @Post('generate/script')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '短视频分镜脚本生成' })
  async generateScript(@Request() req: any, @Body() body: any, @Headers('idempotency-key') idempotencyKey?: string) {
    const topic = String(body?.topic ?? '').trim().slice(0, 200);
    if (!topic) throw new BadRequestException('请输入创作主题');
    this.compliance.guardRequest(topic, String(body?.type ?? ''));
    const type = String(body?.type ?? '爆款解说').slice(0, 50);
    const platform = String(body?.platform ?? '抖音').slice(0, 20);
    return this.allowance.withReservation({
      tenantId: req.user.tenantId,
      kind: 'script',
      holdTokens: AI_HOLD_TOKENS.script,
      idempotencyKey: normalizeIdempotencyKey(idempotencyKey),
      run: async () => {
        const result = await this.aiService.generateScript({ topic, type, platform });
        return {
          tokens: result.usage.total_tokens,
          attachContentId: 'text' as const,
          response: { title: result.title, scenes: result.scenes, aiGenerated: true, aiLabel: aiTextLabel() },
          generation: {
            userId: req.user.sub,
            generationType: 'script',
            inputParams: { topic, type, platform },
            outputContent: JSON.stringify({ title: result.title, scenes: result.scenes }),
            modelProvider: result.provider,
            modelName: result.model,
            tokensInput: result.usage.prompt_tokens,
            tokensOutput: result.usage.completion_tokens,
            costAmount: result.cost_amount ?? undefined,
            durationMs: result.latency_ms,
            status: 'success',
          },
        };
      },
    });
  }

  @Post('generate/titles')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'AI标题生成' })
  async generateTitles(@Request() req: any, @Body() body: any, @Headers('idempotency-key') idempotencyKey?: string) {
    const { topic, platform, count } = body;
    this.compliance.guardRequest(typeof topic === 'string' ? topic : undefined);
    return this.allowance.withReservation({
      tenantId: req.user.tenantId,
      kind: 'titles',
      holdTokens: AI_HOLD_TOKENS.titles,
      idempotencyKey: normalizeIdempotencyKey(idempotencyKey),
      run: async () => {
        const result = await this.aiService.generateTitlesWithUsage(topic, platform || 'xhs', count || 5);
        return {
          tokens: result.usage.total_tokens,
          attachContentId: 'text' as const,
          response: {
            titles: result.titles,
            ...(result.titleCompliance ? { titleCompliance: result.titleCompliance } : {}),
            aiGenerated: true,
            aiLabel: aiTextLabel(),
          },
          generation: {
            userId: req.user.sub,
            generationType: 'titles',
            inputParams: { topic, platform, count },
            outputContent: JSON.stringify(result.titles),
            tokensInput: result.usage.prompt_tokens,
            tokensOutput: result.usage.completion_tokens,
            modelProvider: result.provider,
            modelName: result.model,
            costAmount: result.cost_amount ?? undefined,
            durationMs: result.latency_ms,
            status: 'success',
          },
        };
      },
    });
  }

  @Post('analyze/viral')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '爆款内容分析' })
  async analyzeViral(@Request() req: any, @Body() body: any, @Headers('idempotency-key') idempotencyKey?: string) {
    const { content } = body;
    this.compliance.guardRequest(typeof content === 'string' ? content : undefined);
    return this.allowance.withReservation({
      tenantId: req.user.tenantId,
      kind: 'viral',
      holdTokens: AI_HOLD_TOKENS.viral,
      idempotencyKey: normalizeIdempotencyKey(idempotencyKey),
      run: async () => {
        const result = await this.aiService.analyzeViralContentWithUsage(content);
        return {
          tokens: result.usage.total_tokens,
          response: { analysis: result.analysis, aiGenerated: true, aiLabel: aiTextLabel() },
          generation: {
            userId: req.user.sub,
            generationType: 'viral_analysis',
            inputParams: { content },
            outputContent: JSON.stringify(result.analysis),
            modelProvider: result.provider,
            modelName: result.model,
            tokensInput: result.usage.prompt_tokens,
            tokensOutput: result.usage.completion_tokens,
            costAmount: result.cost_amount ?? undefined,
            durationMs: result.latency_ms,
            status: 'success',
          },
        };
      },
    });
  }

  @Get('tts/status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '朗读服务是否已开通' })
  ttsStatus() {
    return this.aiService.ttsStatus();
  }

  @Post('tts')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '朗读（国内版 MiniMax 语音合成，返回 mp3）' })
  @HttpCode(200)
  async tts(@Request() req: any, @Body() body: any, @Res() res: any) {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new BadRequestException({ message: '没有可朗读的文字', error: 'AI_TTS_EMPTY' });
    if (text.length > 3000) throw new BadRequestException({ message: '一次最多朗读 3000 字，请分段朗读', error: 'AI_TTS_TOO_LONG' });
    await this.allowance.assertTtsChars(req.user.tenantId, text.length);
    const voice = typeof body?.voice === 'string' ? body.voice : undefined;
    const out = await this.aiService.synthesizeSpeech(req.user.tenantId, text, voice);
    await this.allowance.noteTtsChars(req.user.tenantId, text.length);
    // 直接写二进制，绕过全局 JSON 包装（第一次实测返回了 201 + JSON）。
    res.status(200).set({ 'Content-Type': 'audio/mpeg', 'Content-Length': String(out.buffer.length), 'Cache-Control': 'no-store' }).send(out.buffer);
  }

  @Get('asr/status')
  @ApiOperation({ summary: '语音识别配置（默认 MiniMax asr-1.0，未配置密钥时使用浏览器识别）' })
  asrStatus() {
    return asrPlan(process.env);
  }

  @Get('recognize-image/status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '图片识别是否已开通' })
  recognizeImageStatus() {
    return this.aiService.imageRecognizeStatus();
  }

  @Post('recognize-image')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '拍照或相册图片识别。审核失败或费用达上限时不调用模型' })
  async recognizeImage(@Request() req: any, @Body() body: { imageBase64?: string; mimeType?: string; hint?: string }, @Headers('idempotency-key') idempotencyKey?: string) {
    const hint = typeof body?.hint === 'string' ? body.hint : '';
    this.compliance.guardRequest(hint);
    await this.aiService.assertRecognizeImageAllowed(body ?? {});
    return this.allowance.withReservation({
      tenantId: req.user.tenantId,
      kind: 'image_recognize',
      holdTokens: AI_HOLD_TOKENS.image_recognize,
      idempotencyKey: normalizeIdempotencyKey(idempotencyKey),
      run: async () => {
        const result = await this.aiService.recognizeImage(body ?? {}, req.user.tenantId);
        return {
          tokens: result.usage.total_tokens || AI_HOLD_TOKENS.image_recognize,
          attachContentId: 'text' as const,
          response: {
            summary: result.summary,
            topics: result.topics,
            visibleText: result.visibleText,
            notice: result.notice,
            aiGenerated: true,
            aiLabel: aiTextLabel(),
          },
          generation: {
            userId: req.user.sub,
            generationType: 'image_recognize',
            inputParams: { mimeType: body?.mimeType, hint },
            outputContent: result.summary,
            modelProvider: result.provider,
            modelName: result.model,
            tokensInput: result.usage.prompt_tokens,
            tokensOutput: result.usage.completion_tokens,
            costAmount: result.cost_amount ?? undefined,
            status: 'success',
          },
        };
      },
    });
  }

  @Get('media/plan')
  @ApiOperation({ summary: '图文配音与 5 秒视频的配置状态' })
  mediaPlan() {
    return { slide: slideVideoPlan(process.env), clip: aiClipPlan() };
  }

  @Post('generate/slide-video')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '图文加配音的轻量合成。未启用或没有 FFmpeg 时只返回说明' })
  slideVideo() {
    return slideVideoPlan(process.env);
  }

  @Post('generate/video')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'AI 视频（配额已写入套餐，服务未开通）' })
  async generateVideo() {
    this.allowance.videoUnavailable();
  }

  @Post('generate/carousel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '按平台尺寸生成金句轮播 3 到 9 张。未配置出图时走本地排版，不占额度' })
  async generateCarousel(@Request() req: any, @Body() body: { count?: number; topic?: string; script?: string; platform?: string; quotes?: string[]; title?: string }) {
    const count = Number(body?.count);
    if (!Number.isInteger(count) || count < 3 || count > 9) throw new BadRequestException('轮播需要 3 到 9 张');
    const topic = typeof body?.topic === 'string' ? body.topic : (typeof body?.title === 'string' ? body.title : '');
    const script = typeof body?.script === 'string' ? body.script : '';
    this.compliance.guardRequest(topic, script);
    const configured = this.aiService.imageGenerationConfigured();
    const imageLimit = await this.allowance.imageMonthlyLimit(req.user.tenantId);
    const quotaOk = configured ? await this.allowance.imageQuotaCovers(req.user.tenantId, count) : false;
    if (!topic.trim() && !(Array.isArray(body?.quotes) && body.quotes.length)) {
      return planCoverCarousel(count, configured, quotaOk, imageLimit);
    }
    if (!this.contentPack) throw new BadRequestException('配图服务不可用');
    return this.contentPack.generateCarousel(req.user.tenantId, {
      count,
      topic,
      script,
      platform: typeof body?.platform === 'string' ? body.platform : 'xhs',
      quotes: Array.isArray(body?.quotes) ? body.quotes.map(String) : undefined,
      configured,
      quotaOk,
      imageLimit,
    });
  }

  @Post('generate-images')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '按国内平台比例生成配图' })
  async generatePlatformImages(@Request() req: any, @Body() body: { topic?: string; script?: string; platforms?: string[] }) {
    if (!this.contentPack) throw new BadRequestException('配图服务不可用');
    const topic = typeof body?.topic === 'string' ? body.topic : '';
    const script = typeof body?.script === 'string' ? body.script : '';
    this.compliance.guardRequest(topic, script);
    return this.contentPack.generateImages(req.user.tenantId, body ?? {});
  }

  @Post('generate/image')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'AI图片生成' })
  async generateImage(@Request() req: any, @Body() body: any, @Headers('idempotency-key') idempotencyKey?: string) {
    const { prompt, size, style, seed } = body;
    this.compliance.guardRequest(typeof prompt === 'string' ? prompt : undefined, typeof style === 'string' ? style : undefined);
    await this.allowance.assertImageSlot(req.user.tenantId);
    return this.allowance.withReservation({
      tenantId: req.user.tenantId,
      kind: 'image',
      holdTokens: AI_HOLD_TOKENS.image,
      idempotencyKey: normalizeIdempotencyKey(idempotencyKey),
      run: async () => {
        const generated = await this.aiService.generateImage({ prompt, size, style, seed });
        // EU AI Act Art. 50(2): machine-readable marking. Signs a C2PA manifest into the file and serves that copy
        // (no-op unless C2PA is enabled — on by default for the global edition). Never throws.
        const result = this.provenance
          ? await this.provenance.attachToGeneratedMedia(generated, { mediaType: 'image', model: generated.model, provider: generated.provider })
          : generated;
        const { rememberMediaOwnerFromUrl } = await import('../../common/media-access');
        await rememberMediaOwnerFromUrl(result.url, { tenantId: req.user.tenantId, userId: req.user.sub }).catch(() => undefined);
        return {
          tokens: AI_HOLD_TOKENS.image,
          images: 1,
          attachContentId: 'image' as const,
          response: { ...result, aiGenerated: true, aiLabel: aiTextLabel() },
          generation: {
            userId: req.user.sub,
            generationType: 'image',
            inputParams: { prompt, size, style, seed },
            outputContent: result.url,
            modelProvider: result.provider,
            modelName: result.model,
            costAmount: result.cost_amount ?? undefined,
            status: 'success',
          },
        };
      },
    });
  }
}
