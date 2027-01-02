import { ForbiddenException, Injectable } from '@nestjs/common';

export type VipMemoryCategory = 'brand_persona' | 'viral_style' | 'compliance_pitfalls';

export interface VipMemoryRecord {
  memory_id: string;
  user_id: string;
  category: VipMemoryCategory;
  content: string;
  tags: string[];
  created_at: string;
}

const VIP_TIERS = new Set(['vip', 'plus', 'pro', 'team']);
const VALID_CATEGORIES = new Set<VipMemoryCategory>(['brand_persona', 'viral_style', 'compliance_pitfalls']);

/**
 * 多端燕 P3 VIP 私域长期记忆服务（mem0 风格）：
 * 品牌人设、爆款风格、历史合规避坑词库的增/查/总结注入/一键遗忘/导出。
 */
@Injectable()
export class VipMemoryService {
  private readonly records = new Map<string, VipMemoryRecord[]>();

  ensureVip(tier: string | undefined): void {
    if (!VIP_TIERS.has((tier || 'free').trim().toLowerCase())) {
      throw new ForbiddenException(
        '品牌人设与私域长期记忆为多端燕 VIP 专属体验（档位与定价方案：草稿，待主人定）。',
      );
    }
  }

  addMemory(params: {
    userId: string;
    tier: string | undefined;
    category: string;
    content: string;
    tags?: string[];
  }): VipMemoryRecord {
    this.ensureVip(params.tier);
    const clean = (params.content || '').trim();
    if (!clean) throw new Error('记忆内容不能为空');
    const cat: VipMemoryCategory = VALID_CATEGORIES.has(params.category as VipMemoryCategory)
      ? (params.category as VipMemoryCategory)
      : 'brand_persona';
    const rec: VipMemoryRecord = {
      memory_id: `ddy-mem-${Math.random().toString(16).slice(2, 14)}`,
      user_id: params.userId,
      category: cat,
      content: clean,
      tags: (params.tags || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 6),
      created_at: new Date().toISOString(),
    };
    const list = this.records.get(params.userId) || [];
    list.push(rec);
    this.records.set(params.userId, list);
    return rec;
  }

  searchMemories(params: {
    userId: string;
    tier: string | undefined;
    query?: string;
    category?: string;
    limit?: number;
  }): VipMemoryRecord[] {
    this.ensureVip(params.tier);
    const q = (params.query || '').trim().toLowerCase();
    let list = [...(this.records.get(params.userId) || [])];
    if (params.category) list = list.filter((it) => it.category === params.category);
    if (q) list = list.filter((it) => it.content.toLowerCase().includes(q) || it.tags.some((t) => t.toLowerCase().includes(q)));
    return list.slice(-Math.max(1, params.limit ?? 10));
  }

  summarizeForPrompt(userId: string, tier: string | undefined, maxItems = 6): string {
    this.ensureVip(tier);
    const items = this.searchMemories({ userId, tier, limit: maxItems });
    if (!items.length) return '';
    return '【多端燕 VIP 品牌私域记忆】\n' + items.map((it) => `- [${it.category}] ${it.content}`).join('\n');
  }

  forgetAll(userId: string, tier: string | undefined): number {
    this.ensureVip(tier);
    const count = (this.records.get(userId) || []).length;
    this.records.delete(userId);
    return count;
  }

  exportMemories(userId: string, tier: string | undefined) {
    this.ensureVip(tier);
    const items = this.searchMemories({ userId, tier, limit: 200 });
    return {
      product: '多端燕',
      user_id: userId,
      exported_at: new Date().toISOString(),
      count: items.length,
      pricing_notice: '草稿，待主人定',
      memories: items,
    };
  }
}
