import { readFileSync } from 'fs';
import { join } from 'path';
import { embedWithFallback } from './growth-rag/embedder';
import { rerankWithFallback } from './growth-rag/reranker';
import { DOMESTIC_TEXT_MODEL_PRICES } from './model-pricing';
import { bailianApiKey, FENFAXIA_DASHSCOPE_EMBED, FENFAXIA_DASHSCOPE_RERANK } from './domestic-model-router';

describe('百炼向量和重排', () => {
  it('有 DASHSCOPE_API_KEY 时用 text-embedding-v4 和 qwen3-rerank', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ embedding: [0.1, 0.2] }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ output: { results: [{ index: 0, relevance_score: 0.9 }, { index: 1, relevance_score: 0.1 }] } }) });
    const env = { DASHSCOPE_API_KEY: 'sk-test' };
    const embedded = await embedWithFallback('选题', env, fetchImpl as never);
    expect(embedded.embedder).toBe('text-embedding-v4');
    expect(fetchImpl.mock.calls[0][0]).toBe(FENFAXIA_DASHSCOPE_EMBED);
    const ranked = await rerankWithFallback('问', ['甲', '乙'], env, fetchImpl as never);
    expect(ranked.reranker).toBe('qwen3-rerank');
    expect(fetchImpl.mock.calls[1][0]).toBe(FENFAXIA_DASHSCOPE_RERANK);
  });

  it('没有 key 时退回本地哈希和字面重叠，不请求外网', async () => {
    const fetchImpl = jest.fn();
    const embedded = await embedWithFallback('选题', {}, fetchImpl as never);
    const ranked = await rerankWithFallback('问', ['甲'], {}, fetchImpl as never);
    expect(embedded.embedder).toBe('local-ngram');
    expect(embedded.fallback).toBe(false);
    expect(ranked.reranker).toBe('local-overlap');
    expect(ranked.fallback).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('DASHSCOPE_API_KEY 优先于已废弃的 QWEN_API_KEY', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ embedding: [0.1] }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ scores: [0.4] }) });
    const env = { DASHSCOPE_API_KEY: 'dash-key', QWEN_API_KEY: 'qwen-key' };
    const embedded = await embedWithFallback('选题', env, fetchImpl as never);
    const ranked = await rerankWithFallback('问', ['甲'], env, fetchImpl as never);
    expect(embedded.embedder).toBe('text-embedding-v4');
    expect(ranked.reranker).toBe('qwen3-rerank');
    expect(fetchImpl.mock.calls[0][1].headers.authorization).toBe('Bearer dash-key');
    expect(fetchImpl.mock.calls[1][1].headers.authorization).toBe('Bearer dash-key');
    expect(bailianApiKey(env)).toBe('dash-key');
  });

  it('只配 QWEN_API_KEY 时仍走百炼', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ embedding: [0.2] }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ scores: [0.3] }) });
    const env = { QWEN_API_KEY: 'qwen-key' };
    const embedded = await embedWithFallback('选题', env, fetchImpl as never);
    const ranked = await rerankWithFallback('问', ['甲'], env, fetchImpl as never);
    expect(embedded.embedder).toBe('text-embedding-v4');
    expect(ranked.reranker).toBe('qwen3-rerank');
    expect(fetchImpl.mock.calls[0][1].headers.authorization).toBe('Bearer qwen-key');
    expect(bailianApiKey({ FENFAXIA_DASHSCOPE_API_KEY: 'product-key', ...env, DASHSCOPE_API_KEY: 'dash-key' })).toBe('product-key');
  });

  it('密钥只有空白时与没配一样，不请求外网', async () => {
    const fetchImpl = jest.fn();
    const env = { DASHSCOPE_API_KEY: '  ', QWEN_API_KEY: '\n', FENFAXIA_DASHSCOPE_API_KEY: '' };
    const embedded = await embedWithFallback('选题', env, fetchImpl as never);
    const ranked = await rerankWithFallback('问', ['甲'], env, fetchImpl as never);
    expect(bailianApiKey(env)).toBe('');
    expect(embedded.embedder).toBe('local-ngram');
    expect(ranked.reranker).toBe('local-overlap');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('单价写进成本台账：每百万 token 0.5 元，出处是阿里云 model-studio', () => {
    for (const id of ['text-embedding-v4', 'qwen3-rerank']) {
      const price = DOMESTIC_TEXT_MODEL_PRICES[id];
      expect(price.inputCnyPerMillion).toBe(0.5);
      expect(price.verified).toBe(true);
      expect(price.source).toContain('help.aliyun.com');
      expect(price.source).toContain('model-studio');
    }
  });

  it('知识更新示例不是环境变量文件，默认仍然关闭', () => {
    const example = JSON.parse(readFileSync(join(__dirname, '../../../data/knowledge-refresh/schedule.example.json'), 'utf8'));
    const readme = readFileSync(join(__dirname, '../../../data/knowledge-refresh/README.md'), 'utf8');
    expect(example.default_enabled).toBe(false);
    expect(example.first_four_weeks.cron).toBe('0 4 * * 1');
    expect(example.first_four_weeks.meaning).toContain('04:00');
    expect(example.after_stable.meaning).toContain('每两周');
    expect(readme).toContain('默认关闭');
    expect(readme).not.toMatch(/API_KEY\s*=\s*\S+/);
  });
});
