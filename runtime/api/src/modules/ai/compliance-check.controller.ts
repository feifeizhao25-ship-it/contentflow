import { BadRequestException, Body, Controller, Optional, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { labelAiGeneratedText } from '../../common/ai-content-label';
import { ComplianceService } from './compliance.service';
import { RagPolicyService } from './rag-policy.service';
import { disclosureHint, isCommercialRelationship, resolveCommercialRelationship, resolveTargetMarket } from '../../common/target-market';
import { matchCandidateRuleHits } from '../../common/domestic-candidate-rules';
import { PrismaService } from '../../database/prisma.service';
import { AiAllowanceService } from './ai-allowance.service';
import { AIService } from './ai.service';
import { AI_HOLD_TOKENS } from './ai-holds';
import { normalizeIdempotencyKey } from '../system/usage.service';
import { CRISIS_GUIDANCE, CRISIS_HOTLINES, CRISIS_RULE_ID, detectCrisisSignals } from '../../common/crisis-precheck';
import {
  applyLocalComplianceFix,
  complianceRewritePrompt,
  suggestionsForText,
  textRewriteConfigured,
  writeComplianceRecheck,
  type FixSuggestion,
} from './compliance-fix';

/**
 * 发布前检查的只读预览。明确违规与风险提示都返回给界面，不在这里放行发布。
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/compliance')
export class ComplianceCheckController {
  constructor(
    private readonly compliance: ComplianceService,
    private readonly rag: RagPolicyService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly allowance?: AiAllowanceService,
    @Optional() private readonly ai?: AIService,
  ) {}

  @Post('check')
  @ApiOperation({ summary: '检查正文的合规级别（不发布）' })
  async check(@Body() body: { text?: string; targetMarket?: string; commercialRelationship?: string; automatic?: boolean }, @Request() req?: { user?: { tenantId?: string; id?: string; sub?: string } }) {
    const text = String(body?.text ?? '').trim().slice(0, 20000);
    const isGlobal = this.compliance.isGlobal();
    if (!text) throw new BadRequestException(isGlobal ? 'Please enter the text to check' : '请输入要检查的正文');
    // 自伤/轻生/自杀危机：本地关键词前置识别，零大模型调用，直接拦截并给出 12356 / 120 引导。
    if (!isGlobal) {
      const crisis = detectCrisisSignals(text);
      if (crisis.detected) return this.crisisPayload(crisis.matchedTerms);
    }
    let conservative = !isGlobal;
    if (!isGlobal) try {
      conservative = !!(await this.rag.freshnessReport()).needsReview;
    } catch {
      conservative = true;
    }
    // 目标市场只在国际版有意义；不在支持列表里的值不会被默默当成某个市场。
    const market = isGlobal ? resolveTargetMarket(body?.targetMarket) : null;
    if (isGlobal && body?.targetMarket && !market) {
      throw new BadRequestException('Unsupported target market. Choose one of: US, UK, IN, SG, OTHER');
    }
    const relationship = isGlobal ? resolveCommercialRelationship(body?.commercialRelationship) : null;
    if (isGlobal && body?.commercialRelationship && !relationship) {
      throw new BadRequestException('Unsupported commercial relationship. Choose one of: none, paid, gifted, affiliate, own_brand');
    }
    // The market and the declared relationship decide which disclosure labels count (and where they must sit).
    const result = await this.compliance.checkContent(text, { conservative, targetMarket: market, commercial: isCommercialRelationship(relationship) });
    // 创作页生成后的标题/正文预检、编辑框防抖、多平台改写都会连打这个接口。这些自动预检不写入团队操作流。
    if (!isGlobal && body?.automatic !== true && this.prisma && req?.user?.tenantId) {
      try {
        await this.prisma.activityLog.create({
          data: {
            tenant_id: req.user.tenantId,
            user_id: req.user.id || req.user.sub || null,
            action: 'compliance.check',
            resource_type: 'compliance',
            details: { level: result.level },
          },
        });
      } catch { /* 记下检查失败时，检查结果仍然返回 */ }
    }
    // 候选规则默认不改变 passed，也不拦截生成。界面必须把命中标成「待审核」，不能当成已经检查通过。
    const candidateHits = isGlobal ? [] : matchCandidateRuleHits(text);
    let lexiconHits: Array<{ word: string; category: string; replacement: string; source: string }> = [];
    let packId = 'general';
    if (!isGlobal && this.prisma && req?.user?.tenantId) {
      try {
        const setting = await this.prisma.tenantComplianceSetting.findUnique({ where: { tenant_id: req.user.tenantId } });
        const words = await this.prisma.tenantSensitiveWord.findMany({ where: { tenant_id: req.user.tenantId } });
        const { matchLexicon } = await import('../compliance-center/industry-packs');
        packId = setting?.pack_id || 'general';
        lexiconHits = matchLexicon(text, packId, words.map((row) => ({ word: row.word, category: row.category, replacement: row.replacement })));
      } catch { /* 词库读取失败时仍返回基础合规结果 */ }
    }
    // 规则命中数与未检查项一并返回：「clear」只代表这批规则没发现，不代表可以发布。
    const rulesChecked = 'rulesChecked' in result ? result.rulesChecked : undefined;
    const notChecked = 'notChecked' in result ? result.notChecked : undefined;
    const hitCounts = 'hitCounts' in result ? result.hitCounts : undefined;
    const customHits = lexiconHits.filter((hit) => hit.source === 'custom');
    const packHits = lexiconHits.filter((hit) => hit.source === 'pack');
    const extraHits = [...customHits, ...packHits].map((hit) => this.exposeHit({
      ruleId: hit.source === 'custom' ? 'CUSTOM-SENSITIVE' : 'PACK-LEXICON',
      severity: hit.source === 'custom' ? 'block' : 'review',
      reason: hit.source === 'custom' ? `命中团队自定义敏感词「${hit.word}」` : `命中规则包用语「${hit.word}」`,
      matchedTerms: [hit.word],
    }, isGlobal));
    const blockedByLexicon = customHits.length > 0 || packHits.length > 0;
    return {
      passed: blockedByLexicon ? false : result.passed,
      level: customHits.length ? 'violation' : blockedByLexicon && result.level === 'clear' ? 'risk' : result.level,
      disclaimer: result.disclaimer,
      mode: result.mode,
      ruleSetVersion: result.ruleSetVersion,
      ...(rulesChecked !== undefined ? { rulesChecked } : {}),
      ...(notChecked !== undefined ? { notChecked } : {}),
      ...(hitCounts !== undefined ? { hitCounts } : {}),
      ...(market ? { targetMarket: market, disclosureHint: disclosureHint(market) } : {}),
      candidateHits: candidateHits.map((hit) => this.exposeHit(hit, isGlobal, '候选规则，待审核，不构成已通过')),
      hits: [...result.hits.map((hit) => this.exposeHit(hit, isGlobal)), ...(!isGlobal ? extraHits : [])],
      ...(!isGlobal ? { suggestions: suggestionsForText(text).suggestions, packId, lexiconHits, customSensitiveWords: customHits.map((hit) => hit.word) } : {}),
    };
  }

  /** 危机前置拦截结果：沿用现有高危拦截等级 violation，并额外标明 interceptLevel=block。 */
  private crisisPayload(matchedTerms: string[]) {
    return {
      passed: false,
      level: 'violation' as const,
      interceptLevel: 'block' as const,
      crisis: true,
      zeroToken: true,
      modelCalled: false,
      chargedTokens: 0,
      guidance: CRISIS_GUIDANCE,
      crisisGuidance: CRISIS_GUIDANCE,
      hotlines: CRISIS_HOTLINES.map((item) => ({ ...item })),
      disclaimer: '这不是法律意见，也不是医疗或心理诊断。未发现风险不等于可以发布，发布前请自行核对。',
      mode: 'normal',
      hitCounts: { block: 1, review: 0, total: 1 },
      candidateHits: [],
      hits: [{
        ruleId: CRISIS_RULE_ID,
        severity: 'block' as const,
        reason: CRISIS_GUIDANCE,
        matchedTerms,
      }],
      suggestions: [],
      packId: 'general',
      lexiconHits: [],
      customSensitiveWords: [],
    };
  }

  @Post('apply-fix')
  @ApiOperation({ summary: '按本地替换表改写命中项并复检（不调用模型）' })
  async applyFix(@Body() body: { text?: string; suggestionId?: string; contentId?: string }, @Request() req: any) {
    if (this.compliance.isGlobal()) throw new BadRequestException('This action is only available in the domestic edition');
    const text = String(body?.text ?? '').slice(0, 20000);
    const suggestionId = String(body?.suggestionId ?? '').trim();
    if (!text.trim()) throw new BadRequestException('请输入要检查的正文');
    if (!suggestionId) throw new BadRequestException('请选择一条改写建议');
    const applied = applyLocalComplianceFix(text, suggestionId);
    if (!applied.ok) throw new BadRequestException(applied.reason);
    const record = await this.recordRecheck(req, body?.contentId, applied.suggestion, applied.before.level, applied.after.level, applied.after.ruleSetVersion);
    return {
      text: applied.text,
      applied: { id: applied.suggestion.id, label: applied.suggestion.label, kind: applied.suggestion.kind },
      chargedTokens: 0,
      record,
      check: this.domesticPayload(applied.text),
    };
  }

  @Post('ai-rewrite')
  @ApiOperation({ summary: '复杂命中的可选 AI 改写（未配置模型时返回待配置，不扣额度）' })
  async aiRewrite(@Body() body: { text?: string; suggestionId?: string; contentId?: string; requestId?: string }, @Request() req: any) {
    if (this.compliance.isGlobal()) throw new BadRequestException('This action is only available in the domestic edition');
    const text = String(body?.text ?? '').slice(0, 20000);
    const suggestionId = String(body?.suggestionId ?? '').trim();
    if (!text.trim()) throw new BadRequestException('请输入要检查的正文');
    if (!suggestionId) throw new BadRequestException('请选择一条改写建议');
    const found = suggestionsForText(text).suggestions.find((item) => item.id === suggestionId);
    if (!found || found.kind !== 'ai') throw new BadRequestException('这一条不是 AI 改写');
    if (!textRewriteConfigured(process.env) || !this.allowance || !this.ai) {
      return { available: false, notice: '待配置', chargedTokens: 0 };
    }
    const suggestion = found;
    const tenantId = req?.user?.tenantId as string | undefined;
    const userId = req?.user?.sub as string | undefined;
    if (!tenantId || !userId) throw new BadRequestException('请先登录后再使用 AI 改写');
    const result = await this.allowance.withReservation({
      tenantId,
      kind: 'compliance_rewrite',
      holdTokens: AI_HOLD_TOKENS.compliance_rewrite,
      idempotencyKey: normalizeIdempotencyKey(body?.requestId),
      run: async () => {
        const generated = await this.ai!.generateText({
          prompt: complianceRewritePrompt(text, suggestion),
          maxTokens: 1200,
          temperature: 0.2,
          route: 'review',
        });
        const rewritten = labelAiGeneratedText(String(generated.content ?? '').trim());
        if (!rewritten.trim()) throw new BadRequestException('改写没有返回可用正文，原文未改');
        const chargedTokens = generated.usage?.total_tokens ?? 0;
        return {
          tokens: chargedTokens,
          response: { text: rewritten, chargedTokens },
          generation: {
            userId,
            generationType: 'compliance_rewrite',
            inputParams: { suggestionId: suggestion.id, ruleId: suggestion.ruleId },
            outputContent: rewritten,
            modelProvider: generated.provider,
            modelName: generated.model,
            tokensInput: generated.usage?.prompt_tokens,
            tokensOutput: generated.usage?.completion_tokens,
            costAmount: generated.cost_amount ?? undefined,
            durationMs: generated.latency_ms,
            status: 'success',
          },
        };
      },
    });
    const after = suggestionsForText(result.text);
    const before = suggestionsForText(text);
    const record = await this.recordRecheck(req, body?.contentId, suggestion, before.result.level, after.result.level, after.result.ruleSetVersion);
    return {
      available: true,
      notice: '',
      text: result.text,
      chargedTokens: result.chargedTokens,
      record,
      check: this.domesticPayload(result.text),
    };
  }

  private exposeHit(hit: { ruleId: string; severity: 'block' | 'review'; reason: string; matchedTerms?: string[]; label?: string; source?: string; sourceUrl?: string; sourceRetrievedAt?: string }, isGlobal: boolean, label?: string) {
    return {
      ruleId: hit.ruleId,
      severity: hit.severity,
      reason: hit.reason,
      matchedTerms: hit.matchedTerms ?? [],
      ...(label || hit.label ? { label: label || hit.label } : {}),
      ...(hit.source ? { source: hit.source } : {}),
      ...(hit.sourceUrl ? { sourceUrl: hit.sourceUrl } : {}),
      ...(hit.sourceRetrievedAt ? { sourceRetrievedAt: hit.sourceRetrievedAt } : {}),
      ...(!isGlobal ? { basisStatus: '待审核' as const } : {}),
    };
  }

  private domesticPayload(text: string) {
    const packed = suggestionsForText(text);
    return {
      passed: packed.result.passed,
      level: packed.result.level,
      disclaimer: packed.result.disclaimer,
      mode: packed.result.mode,
      ruleSetVersion: packed.result.ruleSetVersion,
      rulesChecked: packed.result.rulesChecked,
      notChecked: packed.result.notChecked,
      hitCounts: packed.result.hitCounts,
      hits: packed.result.hits.map((hit) => this.exposeHit(hit, false)),
      candidateHits: packed.candidates.map((hit) => this.exposeHit(hit, false, '候选规则，待审核，不构成已通过')),
      suggestions: packed.suggestions,
    };
  }

  private async recordRecheck(req: any, contentId: string | undefined, suggestion: FixSuggestion, beforeLevel: string, afterLevel: string, ruleSetVersion: string) {
    try {
      return await writeComplianceRecheck(this.prisma as any, {
        tenantId: req?.user?.tenantId,
        userId: req?.user?.sub,
        contentId,
        suggestion,
        beforeLevel,
        afterLevel,
        ruleSetVersion,
      });
    } catch {
      return { written: false, reviewLog: false };
    }
  }
}
