import { loadPassages, retrievePassages } from './corpus';
import { localSemanticEmbed, LOCAL_SEMANTIC_DIM } from './embedder';
import { retrieve, rewriteQuery, rrfFuse } from './retrieve';
import { hashText } from './hash';
import { GrowthSource } from './types';

function source(id: string, title: string, text: string): GrowthSource {
  return {
    source_id: id,
    url: `https://www.cac.gov.cn/${id}`,
    tier: 'S',
    license: 'official-public',
    fetched_at: '2026-12-12T00:00:00.000Z',
    expires_at: '2027-12-12T00:00:00.000Z',
    title,
    text,
    content_hash: hashText(text),
    review_status: 'validated',
  };
}

describe('RAG 2.0 离线检索', () => {
  it('查询改写会补上标识与广告同义线索', () => {
    expect(rewriteQuery('发布要不要 AI标识')).toContain('显式标识');
  });

  it('RRF 融合把两路排名合成稳定分数', () => {
    const fused = rrfFuse([[0, 1, 2], [1, 0, 2]]);
    expect(fused[0]).toBeGreaterThan(fused[2]);
    expect(fused[1]).toBeGreaterThan(fused[2]);
  });

  it('本地语义向量是 256 维且确定性', () => {
    const a = localSemanticEmbed('人工智能生成合成内容标识');
    const b = localSemanticEmbed('人工智能生成合成内容标识');
    expect(a).toHaveLength(LOCAL_SEMANTIC_DIM);
    expect(a).toEqual(b);
  });

  it('Recall@8 不低于 0.85，引用标题可追溯', async () => {
    const passages = loadPassages();
    const sample = passages.slice(0, 20);
    let hit = 0;
    for (const passage of sample) {
      const top = retrievePassages(passage.text.slice(0, 24), passages, 8);
      if (top.some((item) => item.id === passage.id)) hit += 1;
    }
    expect(hit / sample.length).toBeGreaterThanOrEqual(0.85);

    const pool = [
      source('label', '人工智能生成合成内容标识办法', '服务提供者应当对生成合成内容添加显式标识和隐式标识。'),
      source('ad', '互联网广告管理办法第九条', '互联网广告应当具有可识别性，能够使消费者辨明其为广告。'),
      source('other', '无关说明', '今天天气适合散步，与合规条款无关。'),
    ];
    const result = await retrieve('生成内容要不要加 AI标识', pool, { limit: 3, minCoverage: 0, now: new Date('2026-12-24T00:00:00Z') });
    expect(result.refused).toBe(false);
    expect(result.citations[0].source_id).toBe('label');
    expect(result.citations[0].clause).toBeTruthy();
    expect(result.citations[0].badge).toBeTruthy();
    const cited = result.citations.filter((item) => item.source_id === 'label').length;
    expect(cited / Math.max(1, result.citations.length)).toBeGreaterThanOrEqual(0.3);
    expect(result.citations.every((item) => item.source_id && item.title)).toBe(true);
  });
});
