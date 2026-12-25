import { BadRequestException, Body, Controller, Headers, Optional, Post, Request, UseGuards, UseInterceptors } from '@nestjs/common';
import { AiConcurrencyInterceptor } from './ai-concurrency.interceptor';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ContentPackService } from './content-pack.service';
import { GenerateContentPackDto } from './dto/generate-content-pack.dto';
import { normalizeIdempotencyKey } from '../system/usage.service';
import { adaptOnePlatform, retoneText, type VariantTone } from './variant-edit';
import { platformRule, platformTitleLimit } from './platform-adaptation';
import { textRewriteConfigured } from './compliance-fix';
import { AiAllowanceService } from './ai-allowance.service';
import { AIService } from './ai.service';
import { AI_HOLD_TOKENS } from './ai-holds';
import { labelAiGeneratedText } from '../../common/ai-content-label';
import { sanitizeDomesticPlainMath } from './plain-math';
import { scoreTitles } from './title-scores';
import { matchPlatformImage } from './platform-images';
import { ComplianceService } from './compliance.service';

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@UseInterceptors(AiConcurrencyInterceptor)
@Controller('content-pack')
export class ContentPackController {
    constructor(
        private readonly contentPackService: ContentPackService,
        @Optional() private readonly allowance?: AiAllowanceService,
        @Optional() private readonly ai?: AIService,
        @Optional() private readonly compliance?: ComplianceService,
    ) { }

    @Post('generate')
    @ApiOperation({ summary: '生成完整内容包 (标题x10 + 脚本)' })
    @ApiResponse({ status: 201, description: '生成成功' })
    @ApiResponse({ status: 403, description: '额度不足' })
    async generate(@Request() req: any, @Body() dto: GenerateContentPackDto, @Headers('idempotency-key') idempotencyKey?: string) {
        return this.contentPackService.generatePack(req.user.tenantId, dto, req.user.sub, normalizeIdempotencyKey(idempotencyKey));
    }

    @Post('generate-images')
    @ApiOperation({ summary: '按平台生成适配配图' })
    generateImages(@Request() req: any, @Body() body: { topic?: string; script?: string; platforms?: string[] }) {
        return this.contentPackService.generateImages(req.user.tenantId, body ?? {});
    }

    @Post('title-scores')
    @ApiOperation({ summary: '按规则给最多 5 个标题评分，不承诺流量' })
    titleScores(@Body() body: { titles?: string[]; platform?: string }) {
        const titles = (body?.titles ?? []).map((title) => String(title)).filter((title) => title.trim());
        if (titles.length < 5) throw new BadRequestException('请一次提供 5 个标题');
        return scoreTitles(titles, typeof body?.platform === 'string' ? body.platform : undefined);
    }

    @Post('adapt')
    @ApiOperation({ summary: '按平台规则改写正文（不调用模型，不扣额度）' })
    async adapt(@Body() body: { body?: string; platforms?: string[]; topic?: string; title?: string }) {
        const text = String(body?.body ?? '').slice(0, 20000);
        if (!text.trim()) throw new BadRequestException('请先准备正文');
        const platforms = Array.isArray(body?.platforms) && body.platforms.length ? body.platforms.map(String).slice(0, 10) : ['xhs'];
        const title = String(body?.title ?? '');
        const topic = String(body?.topic ?? '');
        const base = [...new Set(platforms)].map((platform) => adaptOnePlatform(text, platform, topic, undefined, title));
        const imageSet = await this.contentPackService.previewImages(topic, text, platforms);
        const variants = imageSet
            ? base.map((variant) => {
                const image = matchPlatformImage(imageSet.images, variant.platform);
                return image?.url ? { ...variant, cover_image: image.url, aspect_ratio: image.aspectRatio, ai_generated_label: image.aiGeneratedLabel } : variant;
            })
            : base;
        return {
            variants,
            ...(imageSet ? { images: imageSet.images, coverImageUrl: imageSet.coverImageUrl } : {}),
            chargedTokens: 0,
            notice: '改写规则不是平台官方规则',
        };
    }

    @Post('regenerate-platform')
    @ApiOperation({ summary: '只重写一个平台。模型未配置时按规则改写且不扣额度' })
    async regenerate(
        @Request() req: any,
        @Body() body: { body?: string; platform?: string; topic?: string; tone?: VariantTone; requestId?: string },
    ) {
        const text = String(body?.body ?? '').slice(0, 20000);
        const platform = String(body?.platform ?? '').trim();
        if (!text.trim() || !platform) throw new BadRequestException('请提供正文和平台');
        this.compliance?.guardRequest(text, typeof body?.topic === 'string' ? body.topic : undefined);
        const tone = body?.tone === 'colloquial' || body?.tone === 'professional' || body?.tone === 'shorter' ? body.tone : undefined;
        const local = adaptOnePlatform(tone ? retoneText(text, tone) : text, platform, String(body?.topic ?? ''), undefined);
        if (!textRewriteConfigured(process.env) || !this.allowance || !this.ai || !req?.user?.tenantId) {
            return { variant: local, chargedTokens: 0, notice: '待配置' };
        }
        const toneLine = tone === 'colloquial' ? '语气更口语' : tone === 'professional' ? '语气更专业' : tone === 'shorter' ? '更短' : '保持原意';
        const rule = platformRule(platform);
        const titleLimit = platformTitleLimit(platform);
        const limitLine = process.env.MARKET_REGION === 'global'
          ? `Stay within ${rule.maxChars} characters. Do not use ** for bold.`
          : `标题不超过${titleLimit || 50}字，整段正文不超过${rule.maxChars}字。不要使用 ** 做加粗。`;
        const generated = await this.allowance.withReservation({
            tenantId: req.user.tenantId,
            kind: 'platform_variant',
            holdTokens: AI_HOLD_TOKENS.compliance_rewrite,
            idempotencyKey: normalizeIdempotencyKey(body?.requestId),
            run: async () => {
                const result = await this.ai!.generateText({
                    prompt: process.env.MARKET_REGION === 'global'
                      ? `只改写下面这一段，用于${platform}。${toneLine}。${limitLine}不要新增事实、数字或人物。只输出正文。\n${text}`
                      : `只改写下面这一段，用于${platform}。${toneLine}。${limitLine}不要新增事实、数字或人物。严禁输出原生 LaTeX 数学语法，公式请改用 ≥、≤、×、÷、≠ 等纯文本符号。只输出正文。\n${text}`,
                    maxTokens: 800,
                    temperature: 0.3,
                    route: 'bulk',
                });
                const raw = String(result.content ?? '').trim();
                const content = labelAiGeneratedText(process.env.MARKET_REGION === 'global' ? raw : sanitizeDomesticPlainMath(raw));
                if (!content) throw new BadRequestException('没有返回可用正文');
                const chargedTokens = result.usage?.total_tokens ?? 0;
                return {
                  tokens: chargedTokens,
                  response: { text: content, chargedTokens },
                  generation: {
                    userId: req.user.sub,
                    generationType: 'platform_variant',
                    inputParams: { platform, tone },
                    outputContent: content,
                    modelProvider: result.provider,
                    modelName: result.model,
                    tokensInput: result.usage?.prompt_tokens ?? 0,
                    tokensOutput: result.usage?.completion_tokens ?? 0,
                    costAmount: result.cost_amount ?? undefined,
                    status: 'success',
                  },
                };
            },
        });
        return { variant: adaptOnePlatform(generated.text, platform, String(body?.topic ?? '')), chargedTokens: generated.chargedTokens, notice: '' };
    }
}
