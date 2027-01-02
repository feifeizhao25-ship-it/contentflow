export interface StructuredCardSection {
  icon: string;
  title: string;
  bullets: string[];
}

export interface StructuredCard {
  schema_version: 'card.v1';
  headline: string;
  summary_tags: string[];
  sections: StructuredCardSection[];
  citations: string[];
  disclaimer: string;
}

export const DEFAULT_DISCLAIMER =
  '以上内容由多端燕 AI 创作辅助生成，请结合各平台最新审核规则及 GB 45438-2025 标识要求复核后发布。';

export function buildStructuredCard(params: {
  headline: string;
  summary_tags?: string[];
  sections?: StructuredCardSection[];
  citations?: string[];
  disclaimer?: string;
}): StructuredCard {
  return {
    schema_version: 'card.v1',
    headline: (params.headline || '多端燕创作与改写方案').trim(),
    summary_tags: (params.summary_tags || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 4),
    sections: (params.sections || []).map((s) => ({
      icon: (s.icon || 'sparkle').trim(),
      title: (s.title || '核心建议').trim(),
      bullets: (s.bullets || []).map((b) => String(b).trim()).filter(Boolean).slice(0, 5),
    })),
    citations: (params.citations || []).map((c) => String(c).trim()).filter(Boolean),
    disclaimer: (params.disclaimer || DEFAULT_DISCLAIMER).trim(),
  };
}

export function parseStructuredCard(raw: string, fallbackCitations: string[] = []): StructuredCard {
  const trimmed = (raw || '').trim();
  if (trimmed) {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && typeof parsed.headline === 'string' && parsed.headline.trim()) {
          return buildStructuredCard({
            headline: parsed.headline,
            summary_tags: Array.isArray(parsed.summary_tags) ? parsed.summary_tags : [],
            sections: Array.isArray(parsed.sections) ? parsed.sections : [],
            citations: Array.isArray(parsed.citations) ? parsed.citations : fallbackCitations,
            disclaimer: typeof parsed.disclaimer === 'string' ? parsed.disclaimer : DEFAULT_DISCLAIMER,
          });
        }
      } catch {
        // 容错降级为结构化分段卡片
      }
    }
  }
  const lines = trimmed
    .split('\n')
    .map((ln) => ln.replace(/^[-*•\s]+/, '').trim())
    .filter(Boolean);
  return buildStructuredCard({
    headline: lines[0]?.slice(0, 48) || '多端燕多平台改写卡片',
    summary_tags: ['多端适配', '合规优先'],
    sections: [
      {
        icon: 'pen',
        title: '可执行创作要点',
        bullets: lines.length > 1 ? lines.slice(1, 6) : [lines[0] || '先明确 3 秒开篇钩子与核心价值'],
      },
    ],
    citations: fallbackCitations,
    disclaimer: DEFAULT_DISCLAIMER,
  });
}
