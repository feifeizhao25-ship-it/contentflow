import { embedWithFallback, localHashEmbed, resolveRemoteFetch } from './embedder';
import { rerankWithFallback } from './reranker';
import { rrfFuse } from './retrieve';
import { compareHybridToHashBaseline, hybridTopK, HYBRID_EVAL_DOCS, HYBRID_EVAL_QUERIES } from './hybrid-eval';
import { loadRegistry } from './registry';
import { tokenize } from '../../library/bm25';
import { BM25Index } from '../../library/bm25';

describe('RAG 混合检索升级', () => {
  it('中文分词 BM25 能按领域词命中对应文档', () => {
    expect(tokenize('快手老铁高转化', 'cn')).toEqual(expect.arrayContaining(['快手', '老铁', '高转化']));
    const index = new BM25Index(HYBRID_EVAL_DOCS.map((doc) => ({ heading: doc.title, content: doc.text })), 'cn');
    expect(HYBRID_EVAL_DOCS[index.query('快手老铁口播怎么提高转化', 1)[0].index].id).toBe('kuaishou-convert');
  });

  it('RRF 融合两路排名', () => {
    const fused = rrfFuse([[0, 1, 2], [2, 0, 1]]);
    expect(fused[0]).toBeGreaterThan(fused[1]);
  });

  it('离线评测集 Top-5 召回率不低于 85%，且高于 32 维字符哈希基线', () => {
    const compared = compareHybridToHashBaseline(5);
    expect(compared.queries).toBeGreaterThanOrEqual(12);
    expect(compared.hybrid).toBeGreaterThanOrEqual(0.85);
    expect(compared.hybrid).toBeGreaterThan(compared.baseline);
    expect(hybridTopK('发布生成内容要不要加 AI标识', HYBRID_EVAL_DOCS, 5)).toContain('ai-label');
  });

  it('32 维哈希仍保持确定性，但不作为主检索向量', () => {
    expect(localHashEmbed('选题')).toHaveLength(32);
    expect(localHashEmbed('选题')).toEqual(localHashEmbed('选题'));
  });

  it('百炼客户端可 mock，测试环境不发真实请求', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ embedding: [0.2, 0.1] }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ output: { results: [{ index: 0, relevance_score: 0.8 }] } }) });
    const env = { DASHSCOPE_API_KEY: 'sk-test', GROWTH_EMBEDDING_PROVIDER: 'text-embedding-v4', GROWTH_RERANKER_PROVIDER: 'qwen3-rerank' };
    const embedded = await embedWithFallback('小红书图文', env, fetchImpl as never);
    const ranked = await rerankWithFallback('问', ['甲'], env, fetchImpl as never);
    expect(embedded.embedder).toBe('text-embedding-v4');
    expect(ranked.reranker).toBe('qwen3-rerank');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const silent = jest.fn();
    const previous = process.env.DASHSCOPE_API_KEY;
    process.env.DASHSCOPE_API_KEY = 'sk-should-not-call';
    try {
      expect(resolveRemoteFetch()).toBeUndefined();
      const local = await embedWithFallback('选题', process.env);
      expect(local.embedder).toBe('local-ngram');
      expect(silent).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.DASHSCOPE_API_KEY;
      else process.env.DASHSCOPE_API_KEY = previous;
    }
  });

  it('登记来源全部保持待审核，不填写审核人', () => {
    const registry = loadRegistry();
    expect(registry.sources_status).toBe('review_required');
    for (const source of registry.sources) {
      expect(source.review_status).toBe('needs_review');
      expect((source as { reviewer?: string | null }).reviewer ?? null).toBeFalsy();
    }
  });
});
