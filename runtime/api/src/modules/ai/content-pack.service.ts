import { neutralizeNegatedChecklist } from './checklist-negation';
import { BadRequestException, Injectable, Logger, InternalServerErrorException, HttpException, HttpStatus } from '@nestjs/common';
import { AIService } from './ai.service';
import { PROMO_NOTICE_EN, PROMO_NOTICE_ZH, findUnsuppliedPromoClaims, promoPromptLine } from './promo-claims';
import { quotaExceededException } from '../../common/quota-error';
import { UsageService, AiQuotaExceededError, AiRequestInProgressError } from '../system/usage.service';
import { AI_HOLD_TOKENS } from './ai-holds';
import { ComplianceService } from './compliance.service';
import { GenerateContentPackDto } from './dto/generate-content-pack.dto';
import { labelAiGeneratedText, buildAiMediaMetadata, aiTextLabel } from '../../common/ai-content-label';
import { stripMarkdownStars } from '../../common/strip-markdown-stars';
import { DOMESTIC_PLAIN_MATH_PROMPT, sanitizeDomesticPlainMath } from './plain-math';
import { RagPolicyService } from './rag-policy.service';
import { adaptForPlatforms, sanitizePublishableBody } from './platform-adaptation';
import { extractAudienceHook } from './audience-text';
import { sanitizeHashtags } from './hashtags';
import { isGlobalMarket, mt } from '../../common/i18n/market-text';
import { Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { disclosureHint, disclosureLabelFor, isCommercialRelationship, resolveCommercialRelationship, resolveTargetMarket, targetMarketPromptLine } from '../../common/target-market';
import { currentDatePromptLine, dropStaleYearTitles, fixWeekdayDates, WeekdayFix } from './current-date';
import { avoidTermsPromptBlock, dropSentencesWithTerms, redactAvoidTerms, sanitizeAvoidTerms } from './avoid-terms';
import { stripDomesticPlatformMarks } from '../../common/platform-prefix';
import { AiUsageConsumedError } from '../system/usage.service';
import { firstGenerationAvoidanceLine } from '../../common/domestic-content-compliance';
import { buildPositioning } from './positioning';
import { brandPromptBlock, searchBrandChunks } from '../persona/brand-library';
import { GROUNDING_NOTICE_EN, GROUNDING_NOTICE_ZH, groundClaims, materialPromptBlock } from './grounding';
import { skillGuidanceForPrompt } from '../growth/skills/skill-guidance';
import { absoluteMedicalPrecheck, generatePlatformImageSet, matchPlatformImage } from './platform-images';
import { generateQuoteCarousel } from './cover-carousel';
import { checkGeneratedTitles } from './title-compliance';
import {
    PACK_COMPLIANCE_BLOCK_MESSAGE,
    PACK_COMPLIANCE_REWRITE_NOTICE,
    packOutputStillBlocked,
    sanitizeDomesticPackText,
    sanitizeDomesticPackTitles,
} from './pack-output-compliance';

/** 客户端按 hooks / hashtags 计数。钩子取【开场钩子】或第一句面向观众的话，并再滤一遍标签。 */
export function packSurface(script: string, variants: Array<{ hashtags?: string[] }>, avoidTerms: string[] = []): { hooks: string[]; hashtags: string[] } {
  const hook = extractAudienceHook(script);
  const hooks = hook ? [hook.slice(0, 80)] : [];
  const hashtags = sanitizeHashtags(
    variants.flatMap((variant) => variant.hashtags ?? []),
    avoidTerms,
    { ensureAiGenerated: isGlobalMarket() },
  );
  return { hooks, hashtags };
}

function complianceBlocked(error: unknown): error is BadRequestException {
  if (!(error instanceof BadRequestException)) return false;
  const body = error.getResponse();
  if (!body || typeof body !== 'object') return false;
  return (body as { code?: string }).code === 'CONTENT_COMPLIANCE_BLOCKED';
}

function termsFromCompliance(error: unknown): string[] {
  if (!(error instanceof HttpException)) return [];
  const body = error.getResponse();
  if (!body || typeof body !== 'object') return [];
  const hits = (body as { hits?: Array<{ matchedTerms?: string[] }> }).hits ?? [];
  return hits.flatMap((hit) => (Array.isArray(hit?.matchedTerms) ? hit.matchedTerms : []));
}

@Injectable()
export class ContentPackService {
    private readonly logger = new Logger(ContentPackService.name);

    constructor(
        private readonly aiService: AIService,
        private readonly usageService: UsageService,
        private readonly complianceService: ComplianceService,
        private readonly ragPolicyService: RagPolicyService,
        @Optional() private readonly prisma?: PrismaService,
    ) { }

    /** 账号定位：所选人设的配置文字 + 本租户自己得分最高的历史标题。读失败不影响生成，只是不个性化。 */
    private async loadPositioning(tenantId: string, personaId?: string) {
        let persona: { name: string; description: string | null; config: unknown } | null = null;
        let topTitles: Array<{ title: string | null; viral_score: number | null }> = [];
        try {
            if (this.prisma && personaId) {
                persona = await this.prisma.persona.findFirst({
                    where: { id: personaId, OR: [{ tenant_id: tenantId }, { is_system: true }] },
                    select: { name: true, description: true, config: true },
                });
            }
            if (this.prisma) {
                topTitles = await this.prisma.content.findMany({
                    where: { tenant_id: tenantId, viral_score: { not: null }, title: { not: null } },
                    orderBy: { viral_score: 'desc' },
                    take: 5,
                    select: { title: true, viral_score: true },
                });
            }
        } catch (error) {
            this.logger.warn(`positioning lookup failed: ${(error as Error).message}`);
        }
        return buildPositioning({ persona, topTitles }, isGlobalMarket());
    }

    private async brandContext(tenantId: string, query: string) {
        try {
            const findMany = this.prisma?.brandChunk?.findMany;
            if (!findMany) return { citations: [] as Array<{ chunkId: string; heading: string; excerpt: string }>, block: '' };
            const rows = await findMany({
                where: { tenant_id: tenantId },
                select: { id: true, heading: true, content: true, tenant_id: true },
                take: 200,
            });
            const citations = searchBrandChunks(query, rows.map((row: { id: string; tenant_id: string; heading: string; content: string }) => ({
                id: row.id, tenantId: row.tenant_id, heading: row.heading, content: row.content,
            })), tenantId);
            return { citations, block: brandPromptBlock(citations) };
        } catch (error) {
            this.logger.warn(`brand lookup failed: ${(error as Error).message}`);
            return { citations: [] as Array<{ chunkId: string; heading: string; excerpt: string }>, block: '' };
        }
    }

    /** 本次会写进人设提示词的字段，以及检索到的品牌资料。读失败时为空，不编造。 */
    async generationReferences(tenantId: string, personaId: string | undefined, query: string) {
        const positioning = await this.loadPositioning(tenantId, personaId);
        const brand = await this.brandContext(tenantId, query);
        return {
            referencedFields: positioning.referencedFields,
            brandCitations: brand.citations,
            promptExtra: `${positioning.promptBlock}${brand.block}`,
        };
    }

    async generatePack(tenantId: string, dto: GenerateContentPackDto, userId?: string, idempotencyKey?: string) {
        // Refuse prohibited requests before any budget check or token hold.
        // Global: fake reviews, fake followers, hidden AI labels, synthetic endorsements.
        // China: 刷单, 虚假好评, 虚构用户证言, and high-risk illegal topics.
        this.complianceService.guardRequest?.(dto.topic, dto.material);
        if (!isGlobalMarket()) {
            const medical = absoluteMedicalPrecheck([dto.topic, dto.material].filter(Boolean).join('\n'));
            if (medical.blocked) {
                throw new BadRequestException({
                    code: 'CONTENT_COMPLIANCE_BLOCKED',
                    blocked: true,
                    complianceWarning: medical.complianceWarning,
                    phrases: medical.phrases,
                    message: medical.message,
                    compliance: { level: 'violation', mode: '规则库待人工复核', disclaimer: medical.message },
                });
            }
        }
        // 额度闸：先查每日成本预算，再在数据库里占住本月令牌。占住之后才调用模型。
        await this.aiService.assertTenantDailyBudget(tenantId);
        this.logger.log(`Generating content pack for topic: ${dto.topic}`);

        try {
            return await this.usageService.withAiHold({
                tenantId,
                holdTokens: AI_HOLD_TOKENS.content_pack,
                kind: 'content_pack',
                idempotencyKey: idempotencyKey || '',
            }, async () => {
            // 2. Multi-step AI Pipeline
            // Step A: Headlines x 10
            const platformsStr = dto.platforms?.join(',') || mt('全渠道', 'all channels');
            const positioning = await this.loadPositioning(tenantId, dto.personaId);
            const brand = await this.brandContext(tenantId, `${dto.topic}\n${dto.material ?? ''}`);
            if (brand.block) positioning.promptBlock += brand.block;
            // B28：「按建议改写重试」——把上一版被拦下的用语写进提示词，让标题和正文都避开（结果仍要过同一道合规检查）。
            const avoid = sanitizeAvoidTerms(dto.avoidTerms);
            if (!isGlobalMarket()) positioning.promptBlock += firstGenerationAvoidanceLine();
            positioning.promptBlock += avoidTermsPromptBlock(avoid, isGlobalMarket());
            const skillGuide = skillGuidanceForPrompt(dto.skillId);
            if (skillGuide && !isGlobalMarket()) positioning.promptBlock += `\n\n${skillGuide}`;
            const titleResult = positioning.promptBlock
                ? await this.aiService.generateTitlesWithUsage(dto.topic, platformsStr, dto.count ?? 10, positioning.promptBlock)
                : await this.aiService.generateTitlesWithUsage(dto.topic, platformsStr, dto.count ?? 10);
            const targetMarket = isGlobalMarket() ? resolveTargetMarket(dto.targetMarket) : null;
            const relationship = isGlobalMarket() ? resolveCommercialRelationship(dto.commercialRelationship) : null;
            const commercial = isCommercialRelationship(relationship);
            // The ad label for the first line of the post and of every variant. No market chosen: the generic "OTHER" wording.
            const adLabel = commercial ? disclosureLabelFor(targetMarket, relationship) : '';
            const materialBlock = materialPromptBlock(dto.material, isGlobalMarket());
            const rawTitles = titleResult?.titles;
            if (!Array.isArray(rawTitles) || rawTitles.length === 0 ||
                rawTitles.some(title => typeof title !== 'string' || !title.trim())) {
                throw new Error('AI provider did not return usable titles');
            }
            // B22：把「of 2023」这类过期年份标记的标题剔除（今天的日期已经写进提示词，这里是第二道防线）。
            const stale = dropStaleYearTitles(rawTitles);
            // 星期和日期对不上（「this Saturday, November 22」而 2026-11-22 是星期天）时改成真实的星期，并在结果里写明改了什么。
            const weekdayFixes: WeekdayFix[] = [];
            let titles = stale.titles
                .map((title) => { const r = fixWeekdayDates(title); weekdayFixes.push(...r.fixed); return r.text; })
                .map((title) => (isGlobalMarket() ? title : stripDomesticPlatformMarks(title)))
                .map((title) => title.trim())
                .filter(Boolean);
            if (avoid.length) titles = titles.map((title) => redactAvoidTerms(title, avoid).text).map((title) => title.trim()).filter(Boolean);
            let packRewritten = false;
            if (!isGlobalMarket()) {
                const cleanedTitles = sanitizeDomesticPackTitles(titles);
                packRewritten = cleanedTitles.rewritten;
                titles = cleanedTitles.titles;
            }
            if (!titles.length) {
                if (!isGlobalMarket()) {
                    throw new BadRequestException({
                        code: 'CONTENT_COMPLIANCE_BLOCKED',
                        message: PACK_COMPLIANCE_BLOCK_MESSAGE,
                    });
                }
                throw new Error('AI provider did not return usable titles');
            }
            const titleTokens = titleResult?.usage?.total_tokens;
            if (!Number.isSafeInteger(titleTokens) || titleTokens <= 0) {
                throw new Error('AI provider did not return valid title token usage');
            }

            // Step B: Script/Body
            const policySources = await this.ragPolicyService.select(dto.platforms || [], dto.topic);
            // 资料过期时如实告诉用户「合规规则资料需要人工复核」，而不是笼统的「未引用」。
            const freshness = policySources.length ? null : await this.ragPolicyService.freshnessReport?.().catch(() => null);
            const scriptPrompt = isGlobalMarket()
                ? `Write an in-depth script on the topic "${dto.topic}" with the headline "${titles[0]}". Be logical and use plain language. The script is the publishable draft: put the hook, the lead, and each section on their own lines, and do not end on a bare heading. Do not add a pre-publication checklist, a self-check list, or notes for an editor. Do not quote forbidden or sensitive terms. Write in English only.${promoPromptLine(true)}${currentDatePromptLine(true)}${targetMarket ? ` ${targetMarketPromptLine(targetMarket, relationship)}` : ''}${this.ragPolicyService.buildContext(policySources)}${positioning.promptBlock}${materialBlock}`
                : `请根据主题 "${dto.topic}" 和标题 "${titles[0]}" 创作一篇深度脚本。要求：逻辑清晰、使用普通人能理解的表达。正文是给观众看的成稿：钩子、导语和每个小节各自单独成段，段与段之间空一行，不要把钩子、标题和小节标题粘在同一行，也不要以没有下文的小节标题收尾。不要写「发布前核对清单」「发布前检查清单」「自查清单」或任何给编辑看的核对项，不要列举任何违禁或敏感用语的原词。${DOMESTIC_PLAIN_MATH_PROMPT}不要使用 Markdown 加粗，不要写出 **。正文第一行单独写「【开场钩子】」加一句直接对观众说的开场白，不要写「这是一支」「这是一份」「本脚本」「以下为」这类说明，也不要写「某某标题（抖音）」。再另起一行写「【话题标签】」，后面用空格分隔 3 到 5 个完整的中文话题。每个标签必须是 2 到 6 个字的名词性主题词组，例如「#冬季养生」「#办公族护颈」「#下午茶推荐」。只输出这种简洁名词短语，不要输出口语句、半句话，也不要带动词、人称或副词的残片，例如不要写「#又不想太麻烦」「#下午三四点那种」「#脖子不是自己」「#手脚总是凉」「#想喝点热」「#肩颈很容易」「#不知不觉中变」。不要按字数把句子切开，不要使用绝对化用语或违禁承诺。${promoPromptLine(false)}${currentDatePromptLine(false)}${this.ragPolicyService.buildContext(policySources)}${positioning.promptBlock}${materialBlock}`;
            const scriptData = await this.aiService.generateTextForMarket({ prompt: scriptPrompt, route: 'bulk', userText: `${dto.topic} ${titles[0]}` });
            let script = scriptData?.content;
            if (typeof script !== 'string' || !script.trim()) {
                throw new Error('AI provider did not return usable body content');
            }
            { const r = fixWeekdayDates(script); weekdayFixes.push(...r.fixed); script = r.text; }
            if (!isGlobalMarket()) script = sanitizeDomesticPlainMath(stripMarkdownStars(neutralizeNegatedChecklist(script).text));
            const scriptTokens = scriptData?.usage?.total_tokens;
            if (!Number.isSafeInteger(scriptTokens) || scriptTokens <= 0) {
                throw new Error('AI provider did not return valid body token usage');
            }
            const totalTokens = titleTokens + scriptTokens;
            if (!Number.isSafeInteger(totalTokens) || totalTokens <= 0) {
                throw new Error('AI provider did not return valid token usage');
            }
            const cost = [titleResult.cost_amount, scriptData.cost_amount].reduce<number>((sum, value) => sum + (Number(value) || 0), 0);

            // 3. 明确违规才拦住。资料过期时仍生成，检查结果带上“可能有风险”。
            // 带了 avoidTerms 时，输出返回前再清一遍禁用词，让「按建议改写重试」能拿到合规结果。
            const conservative = Boolean(freshness?.needsReview);
            if (avoid.length) script = redactAvoidTerms(script, avoid).text;
            const chargeBlocked = (error: unknown, draft: string) => {
                throw new AiUsageConsumedError({
                    tokens: totalTokens,
                    generation: {
                        userId: userId || '',
                        generationType: 'content_pack',
                        inputParams: { topic: dto.topic, platforms: dto.platforms, status: 'compliance_blocked' },
                        outputContent: draft,
                        modelProvider: scriptData.provider,
                        modelName: scriptData.model,
                        tokensInput: (titleResult.usage.prompt_tokens || 0) + (scriptData.usage.prompt_tokens || 0),
                        tokensOutput: (titleResult.usage.completion_tokens || 0) + (scriptData.usage.completion_tokens || 0),
                        costAmount: cost || undefined,
                        status: 'compliance_blocked',
                    },
                    response: { success: false, error: 'compliance_blocked' },
                    attachContentId: null,
                }, error);
            };
            const debunkContext = [dto.topic, ...titles].filter(Boolean).join('\n');
            try {
                script = await this.complianceService.scrubOutput(script, { conservative, debunkContext });
                if (avoid.length) {
                    const again = redactAvoidTerms(script, avoid);
                    if (again.removed.length) script = await this.complianceService.scrubOutput(again.text, { conservative, debunkContext });
                }
            } catch (error) {
                if (!complianceBlocked(error)) throw error;
                let recovered = false;
                if (!isGlobalMarket()) {
                    const rewritten = sanitizeDomesticPackText(script);
                    if (rewritten.text) {
                        try {
                            script = await this.complianceService.scrubOutput(rewritten.text, { conservative, debunkContext });
                            packRewritten = packRewritten || rewritten.rewritten;
                            recovered = true;
                        } catch (rewriteError) {
                            if (!complianceBlocked(rewriteError)) throw rewriteError;
                        }
                    }
                }
                if (!recovered) {
                    if (!avoid.length) chargeBlocked(error, script);
                    const terms = [...new Set([...avoid, ...termsFromCompliance(error)])];
                    const cleaned = dropSentencesWithTerms(redactAvoidTerms(script, terms).text, terms);
                    try {
                        script = await this.complianceService.scrubOutput(cleaned, { conservative, debunkContext });
                    } catch (retryError) {
                        chargeBlocked(retryError, cleaned);
                    }
                }
            }
            if (!isGlobalMarket()) {
                const cleanedScript = sanitizeDomesticPackText(script);
                if (cleanedScript.blocked || !cleanedScript.text) {
                    chargeBlocked(new BadRequestException({
                        code: 'CONTENT_COMPLIANCE_BLOCKED',
                        message: PACK_COMPLIANCE_BLOCK_MESSAGE,
                    }), script);
                }
                if (cleanedScript.rewritten) {
                    packRewritten = true;
                    script = cleanedScript.text;
                }
            }
            if (typeof script !== 'string' || !script.trim()) {
                throw new Error('Compliance processing returned empty body content');
            }
            // Check the text as it will be published: with the ad label on the first line, in the chosen market's wording rules.
            const compliance = await this.complianceService.checkContent?.(adLabel ? `${adLabel}\n${script}` : script, { conservative, targetMarket, commercial, debunkContext });
            const grounding = groundClaims(script, `${dto.topic} ${titles.join(' ')}`, dto.material);
            // Promotion / scarcity wording is checked against what the user wrote (topic + material) only: the titles are model output too.
            const promoUnsupplied = findUnsuppliedPromoClaims(script, `${dto.topic} ${dto.material ?? ''}`);
            for (const p of promoUnsupplied) if (!grounding.unverified.includes(p)) grounding.unverified.push(p);

            // 4. AI 生成内容显式标识（导出文本必须可辨识为 AI 生成）
            script = sanitizePublishableBody(labelAiGeneratedText(script));
            const variants = adaptForPlatforms(script, dto.platforms || [], dto.topic, adLabel, { titles, avoidTerms: avoid }).map((variant) => {
                if (isGlobalMarket()) return variant;
                const title = sanitizeDomesticPackText(variant.title);
                const body = sanitizeDomesticPackText(variant.body);
                if (title.blocked || body.blocked || !body.text) {
                    chargeBlocked(new BadRequestException({
                        code: 'CONTENT_COMPLIANCE_BLOCKED',
                        message: PACK_COMPLIANCE_BLOCK_MESSAGE,
                    }), `${variant.title}\n${variant.body}`);
                }
                if (title.rewritten || body.rewritten) packRewritten = true;
                return {
                    ...variant,
                    title: title.text || '待确认标题',
                    body: body.text,
                };
            });
            const imageSet = isGlobalMarket()
                ? null
                : await generatePlatformImageSet({
                    topic: dto.topic,
                    script,
                    platforms: variants.map((variant) => variant.platform),
                    tenantId,
                    prisma: this.prisma as never,
                }).catch(() => null);
            const variantsWithCovers = imageSet
                ? variants.map((variant) => {
                    const image = matchPlatformImage(imageSet.images, variant.platform);
                    return image?.url
                        ? { ...variant, cover_image: image.url, aspect_ratio: image.aspectRatio, ai_generated_label: image.aiGeneratedLabel }
                        : variant;
                })
                : variants;
            const surface = packSurface(script, variants, avoid);
            if (!isGlobalMarket()) {
                surface.hooks = surface.hooks
                    .map((hook) => {
                        const cleaned = sanitizeDomesticPackText(hook);
                        if (cleaned.rewritten) packRewritten = true;
                        return cleaned.text;
                    })
                    .filter(Boolean);
            }
            if (adLabel) script = `${adLabel}\n${script}`;
            if (!isGlobalMarket() && packOutputStillBlocked({ titles, hooks: surface.hooks, script, platform_variants: variants })) {
                chargeBlocked(new BadRequestException({
                    code: 'CONTENT_COMPLIANCE_BLOCKED',
                    message: PACK_COMPLIANCE_BLOCK_MESSAGE,
                }), script);
            }

            const response = {
                success: true,
                data: {
                    titles,
                    ...(!isGlobalMarket()
                        ? { title_compliance: checkGeneratedTitles(titles, dto.topic) }
                        : titleResult.titleCompliance ? { title_compliance: titleResult.titleCompliance } : {}),
                    ...(packRewritten ? { compliance_rewrite_notice: PACK_COMPLIANCE_REWRITE_NOTICE } : {}),
                    aiGenerated: true,
                    aiLabel: aiTextLabel(),
                    script,
                    hooks: surface.hooks,
                    hashtags: surface.hashtags,
                    platform_variants: variantsWithCovers,
                    ...(imageSet ? {
                        images: imageSet.images,
                        coverImageUrl: imageSet.coverImageUrl,
                        ...(imageSet.complianceWarning ? { complianceWarning: imageSet.complianceWarning, blocked: imageSet.blocked } : {}),
                    } : {}),
                    sources: policySources.map(source => ({ id: source.id, source_url: source.source_url, source_name: source.source_name, published_at: source.published_at, retrieved_at: source.retrieved_at, jurisdiction: source.jurisdiction, source_tier: source.source_tier })),
                    sources_status: policySources.length ? 'verified' : freshness?.needsReview ? 'review_required' : 'none',
                    sources_note: isGlobalMarket()
                        ? (policySources.length
                            ? 'The sources above were added to this generation as context. The publisher must still check them against the current platform pages.'
                            : 'This draft did not cite any verified external compliance source. Use it as a draft only and check the latest platform rules before publishing.')
                        : policySources.length
                        ? '以上资料已加入本次模型上下文；仍需发布者按最新平台页面人工复核'
                        : freshness?.needsReview
                            ? `${freshness.notice ?? '合规规则资料需要人工复核'}${String(freshness.notice ?? '').includes('生成仍然可用') ? '' : '。AI 生成仍然可用，发布前请自行确认。'}`
                            : '本次生成未引用有效的外部合规资料；仅供草稿使用，发布前请核对最新平台规则',
                    compliance: compliance ? {
                        level: compliance.level,
                        disclaimer: compliance.disclaimer,
                        mode: compliance.mode,
                        hits: compliance.hits,
                        hit_counts: (compliance as any).hitCounts,
                        rules_checked: (compliance as any).rulesChecked,
                        not_checked: (compliance as any).notChecked,
                    } : undefined,
                    ...(stale.removed.length ? { stale_year_titles_removed: stale.removed } : {}),
                    ...(weekdayFixes.length ? { weekday_corrections: weekdayFixes } : {}),
                    ...(promoUnsupplied.length ? { promo_claims: { unsupplied: promoUnsupplied, notice: isGlobalMarket() ? PROMO_NOTICE_EN : PROMO_NOTICE_ZH } } : {}),
                    positioning_used: { persona: positioning.used.persona, persona_name: positioning.used.personaName, top_titles: positioning.used.topTitles, reference_only: true },
                    ...(dto.skillId ? { skill_notice: '已按所选技能的方法起草。技能里的平台限额仍是待审核，不是已核验。' } : {}),
                    ...(brand.citations.length ? { brand_citations: brand.citations } : {}),
                    grounding: {
                        material_supplied: grounding.materialSupplied,
                        supported_by_material: grounding.supportedByMaterial,
                        unverified: grounding.unverified,
                        notice: isGlobalMarket() ? GROUNDING_NOTICE_EN : GROUNDING_NOTICE_ZH,
                    },
                    ...(targetMarket ? { target_market: targetMarket, disclosure_hint: disclosureHint(targetMarket) } : {}),
                    ...(commercial ? { commercial_relationship: relationship, disclosure_label: adLabel } : {}),
                    metadata: {
                        usage: { tokens: totalTokens },
                        platforms: dto.platforms,
                        ai_content: buildAiMediaMetadata({ mediaType: 'text' }),
                    }
                }
            };
            return {
                tokens: totalTokens,
                attachContentId: 'text' as const,
                response,
                generation: userId ? {
                    userId,
                    generationType: 'content_pack',
                    inputParams: { topic: dto.topic, platforms: dto.platforms },
                    outputContent: script,
                    modelProvider: scriptData.provider,
                    modelName: scriptData.model,
                    tokensInput: (titleResult.usage.prompt_tokens || 0) + (scriptData.usage.prompt_tokens || 0),
                    tokensOutput: (titleResult.usage.completion_tokens || 0) + (scriptData.usage.completion_tokens || 0),
                    costAmount: cost || undefined,
                    status: 'success',
                } : null,
            };
            });
        } catch (error) {
            if (error instanceof AiQuotaExceededError) throw quotaExceededException(error.message);
            if (error instanceof AiRequestInProgressError) {
                throw new HttpException({ message: error.message, error: 'AI_REQUEST_IN_PROGRESS' }, HttpStatus.CONFLICT);
            }
            this.logger.error(`Failed to generate pack: ${error.message}`);
            // Keep actionable 4xx responses (especially compliance gate details)
            // intact. Only unexpected provider/runtime failures become a generic 500.
            if (error instanceof AiUsageConsumedError) throw error.cause;
            if (error instanceof HttpException) {
                throw error;
            }
            throw new InternalServerErrorException('生成内容包失败');
        }
    }

    /** 本地版式预览，不调用图片模型，不记费用。国际版不附中文封面。 */
    async previewImages(topic: string, script: string, platforms: string[]) {
        if (isGlobalMarket()) return null;
        return generatePlatformImageSet({ topic, script, platforms, forceStub: true });
    }

    /** 按平台出图。有密钥且未超限时走 MiniMax，否则返回本地封面。 */
    async generateImages(tenantId: string, body: { topic?: string; script?: string; platforms?: string[] }) {
        const topic = String(body?.topic ?? '').trim();
        if (!topic) throw new BadRequestException(isGlobalMarket() ? 'Add a topic first' : '请先写主题');
        const script = typeof body?.script === 'string' ? body.script : '';
        this.complianceService.guardRequest?.(topic, script);
        if (!isGlobalMarket()) {
            const medical = absoluteMedicalPrecheck([topic, script].filter(Boolean).join('\n'));
            if (medical.blocked) {
                throw new BadRequestException({
                    code: 'CONTENT_COMPLIANCE_BLOCKED',
                    blocked: true,
                    complianceWarning: medical.complianceWarning,
                    phrases: medical.phrases,
                    message: medical.message,
                });
            }
        }
        const platforms = Array.isArray(body?.platforms) && body.platforms.length
            ? body.platforms.map(String).slice(0, 10)
            : ['xhs', 'douyin', 'weixin', 'wechat_mp', 'bilibili', 'weibo', 'zhihu', 'toutiao', 'baijiahao', 'kuaishou'];
        return generatePlatformImageSet({
            topic,
            script,
            platforms,
            tenantId,
            prisma: this.prisma as never,
        });
    }

    async generateCarousel(tenantId: string, body: { count: number; topic?: string; script?: string; platform?: string; quotes?: string[]; configured: boolean; quotaOk: boolean; imageLimit?: number }) {
        const topic = String(body.topic ?? '').trim();
        const script = typeof body.script === 'string' ? body.script : '';
        this.complianceService.guardRequest?.(topic, script);
        return generateQuoteCarousel({
            count: body.count,
            topic,
            script,
            platform: body.platform,
            quotes: body.quotes,
            configured: body.configured,
            quotaOk: body.quotaOk,
            imageLimit: body.imageLimit,
            tenantId,
            prisma: this.prisma as never,
        });
    }
}
