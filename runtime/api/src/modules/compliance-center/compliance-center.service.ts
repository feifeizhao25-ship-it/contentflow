import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { AIService } from '../ai/ai.service';
import { textRewriteConfigured } from '../ai/compliance-fix';
import { canonicalPlatformList, platformsMatch } from '../../common/platform-canonical';
import { recordTextCostSafe } from '../system/record-text-cost';
import {
  INDUSTRY_PACKS,
  complianceRewritePrompt,
  diffText,
  isIndustryPackId,
  matchLexicon,
  parseArchiveBound,
  purgeCustomWordResidue,
  restoreProtectedAbsoluteTerms,
  rewriteWithLexicon,
} from './industry-packs';
import { sanitizeDomesticPlainMath } from '../ai/plain-math';

@Injectable()
export class ComplianceCenterService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly ai?: AIService,
  ) {}

  packs() {
    return { packs: INDUSTRY_PACKS, notice: '规则包用于发布前检查提示，依据状态为待审核，不构成法律意见。' };
  }

  async currentPack(tenantId: string) {
    const row = await this.prisma.tenantComplianceSetting.findUnique({ where: { tenant_id: tenantId } });
    const packId = isIndustryPackId(row?.pack_id) ? row!.pack_id : 'general';
    return { packId, packs: INDUSTRY_PACKS };
  }

  async setPack(tenantId: string, packIdRaw: unknown) {
    const packId = String(packIdRaw ?? '').trim();
    if (!isIndustryPackId(packId)) throw new BadRequestException('请选择通用、金融理财、医疗健康、教育培训、电商美妆或企业品牌规则包');
    await this.prisma.tenantComplianceSetting.upsert({
      where: { tenant_id: tenantId },
      create: { tenant_id: tenantId, pack_id: packId },
      update: { pack_id: packId },
    });
    return this.currentPack(tenantId);
  }

  async listWords(tenantId: string) {
    const words = await this.prisma.tenantSensitiveWord.findMany({
      where: { tenant_id: tenantId },
      orderBy: { updated_at: 'desc' },
    });
    return { words: words.map((row) => ({ id: row.id, word: row.word, category: row.category, replacement: row.replacement })) };
  }

  splitWords(raw: string): string[] {
    return [...new Set(String(raw ?? '').split(/[,，、\n\r]+/).map((item) => item.trim()).filter(Boolean))];
  }

  async saveWord(tenantId: string, input: { id?: string; word?: string; category?: string; replacement?: string }): Promise<unknown> {
    if (!input.id) {
      const parts = this.splitWords(String(input.word ?? ''));
      if (parts.length > 1) {
        const saved = [];
        for (const word of parts) saved.push(await this.saveWord(tenantId, { ...input, word }));
        return { words: saved, count: saved.length };
      }
    }
    const word = String(input.word ?? '').trim();
    if (!word || [...word].length > 40) throw new BadRequestException('请填写不超过 40 字的敏感词');
    const category = String(input.category ?? '自定义').trim().slice(0, 20) || '自定义';
    const replacement = String(input.replacement ?? '').trim().slice(0, 80);
    if (input.id) {
      const existing = await this.prisma.tenantSensitiveWord.findFirst({ where: { id: input.id, tenant_id: tenantId } });
      if (!existing) throw new NotFoundException('没有这条自定义敏感词');
      const row = await this.prisma.tenantSensitiveWord.update({
        where: { id: existing.id },
        data: { word, category, replacement },
      });
      return { id: row.id, word: row.word, category: row.category, replacement: row.replacement };
    }
    const row = await this.prisma.tenantSensitiveWord.upsert({
      where: { tenant_id_word: { tenant_id: tenantId, word } },
      create: { tenant_id: tenantId, word, category, replacement },
      update: { category, replacement },
    });
    return { id: row.id, word: row.word, category: row.category, replacement: row.replacement };
  }

  async deleteWord(tenantId: string, id: string) {
    const existing = await this.prisma.tenantSensitiveWord.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new NotFoundException('没有这条自定义敏感词');
    await this.prisma.tenantSensitiveWord.delete({ where: { id } });
    return { deleted: true };
  }

  async lexiconFor(tenantId: string) {
    const [setting, words] = await Promise.all([
      this.prisma.tenantComplianceSetting.findUnique({ where: { tenant_id: tenantId } }),
      this.prisma.tenantSensitiveWord.findMany({ where: { tenant_id: tenantId } }),
    ]);
    return {
      packId: isIndustryPackId(setting?.pack_id) ? setting!.pack_id : 'general',
      custom: words.map((row) => ({ word: row.word, category: row.category, replacement: row.replacement })),
    };
  }

  async checkWithLexicon(tenantId: string, text: string) {
    const lexicon = await this.lexiconFor(tenantId);
    const hits = matchLexicon(text, lexicon.packId, lexicon.custom);
    return { packId: lexicon.packId, lexiconHits: hits };
  }

  private polishRewrite(original: string, rewritten: string, hits: ReturnType<typeof matchLexicon>, packId: string): string {
    let next = restoreProtectedAbsoluteTerms(original, rewritten);
    next = sanitizeDomesticPlainMath(next);
    const custom = hits.filter((hit) => hit.source === 'custom').map((hit) => ({ word: hit.word, category: hit.category, replacement: hit.replacement }));
    const leftover = matchLexicon(next, packId, custom);
    if (leftover.length) next = rewriteWithLexicon(next, leftover);
    next = purgeCustomWordResidue(next, hits);
    next = restoreProtectedAbsoluteTerms(original, next);
    if (hits.some((hit) => hit.source === 'custom' && next.includes(hit.word))) {
      next = purgeCustomWordResidue(rewriteWithLexicon(original, hits), hits);
    }
    return next;
  }

  private async rewriteNaturally(tenantId: string, text: string, hits: ReturnType<typeof matchLexicon>, packId: string): Promise<{ rewritten: string; engine: 'deepseek' | 'rules' }> {
    const fallback = hits.length ? this.polishRewrite(text, rewriteWithLexicon(text, hits), hits, packId) : text;
    if (!hits.length || !this.ai || !textRewriteConfigured(process.env)) return { rewritten: fallback, engine: 'rules' };
    try {
      const generated = await this.ai.generateText({
        prompt: complianceRewritePrompt(text, hits),
        maxTokens: 1600,
        temperature: 0.2,
        route: 'review',
      });
      await recordTextCostSafe(this.prisma, tenantId, generated, 'compliance_rewrite');
      const rewritten = String(generated.content ?? '').trim();
      if (!rewritten) return { rewritten: fallback, engine: 'rules' };
      return { rewritten: this.polishRewrite(text, rewritten, hits, packId), engine: 'deepseek' };
    } catch {
      return { rewritten: fallback, engine: 'rules' };
    }
  }

  async rewritePreview(tenantId: string, textRaw: unknown) {
    const text = String(textRaw ?? '').slice(0, 20000);
    if (!text.trim()) throw new BadRequestException('请输入要改写的正文');
    const lexicon = await this.lexiconFor(tenantId);
    const hits = matchLexicon(text, lexicon.packId, lexicon.custom);
    const { rewritten, engine } = await this.rewriteNaturally(tenantId, text, hits, lexicon.packId);
    return {
      original: text,
      rewritten,
      changed: rewritten !== text,
      hits,
      diff: diffText(text, rewritten),
      engine,
      notice: hits.length
        ? (engine === 'deepseek' ? '已按当前规则包调用模型生成通顺改写稿，请核对后采纳。' : '已按当前规则包和自定义词库生成改写稿，请核对后采纳。')
        : '当前规则包和自定义词库没有命中，无需改写。',
    };
  }

  async archives(tenantId: string, query: { from?: string; to?: string; platform?: string; status?: string; q?: string }) {
    const from = parseArchiveBound(query.from, false, new Date(Date.now() - 90 * 86400000));
    const to = parseArchiveBound(query.to, true, new Date());
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('请填写正确的开始和结束日期');
    const contents = await this.prisma.content.findMany({
      where: {
        tenant_id: tenantId,
        created_at: { gte: from, lte: to },
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? { OR: [{ title: { contains: query.q } }, { body: { contains: query.q } }] } : {}),
      },
      orderBy: { created_at: 'desc' },
      take: 100,
      select: {
        id: true, title: true, body: true, status: true, created_at: true, reviewed_at: true, reviewed_by: true,
        platform_contents: { select: { platform: true } },
        publish_tasks: { select: { platform_post_url: true, status: true, platform_content: { select: { platform: true } } } },
      },
    });
    const rows = contents
      .map((item) => {
        const platforms = canonicalPlatformList([
          ...item.platform_contents.map((row) => row.platform),
          ...item.publish_tasks.map((row) => row.platform_content?.platform).filter(Boolean),
        ]);
        const check = evaluateDomesticContent(`${item.title}\n${item.body}`);
        return {
          id: item.id,
          title: item.title,
          status: item.status,
          createdAt: item.created_at,
          reviewedAt: item.reviewed_at,
          reviewedBy: item.reviewed_by,
          platforms,
          complianceLevel: check.level,
          hitCount: check.hits.length,
          postUrls: item.publish_tasks.map((row) => row.platform_post_url).filter(Boolean),
        };
      })
      .filter((row) => !query.platform || row.platforms.some((item) => platformsMatch(item, query.platform)));
    return { rows, empty: rows.length === 0, notice: rows.length ? '' : '这段时间没有符合条件的合规记录。' };
  }

  async exportArchive(tenantId: string, query: { from?: string; to?: string; platform?: string; status?: string; q?: string }) {
    const list = await this.archives(tenantId, query);
    const details = [];
    for (const row of list.rows) {
      const content = await this.prisma.content.findFirst({
        where: { id: row.id, tenant_id: tenantId },
        select: { title: true, body: true, status: true, reviewed_at: true, reviewed_by: true },
      });
      if (!content) continue;
      const preview = await this.rewritePreview(tenantId, `${content.title}\n${content.body}`);
      const check = evaluateDomesticContent(`${content.title}\n${content.body}`);
      details.push({
        标题: content.title,
        原文: content.body,
        合规状态: content.status,
        命中规则: check.hits.map((hit) => hit.reason),
        改写对比: preview.diff,
        审核确认人: content.reviewed_by || '未记录',
        审核确认时间: content.reviewed_at,
        最终发布链接: row.postUrls,
      });
    }
    return {
      导出说明: '本档案只包含当前工作区已保存的真实记录，不含估算数字。',
      导出时间: new Date().toISOString(),
      记录: details,
    };
  }
}
