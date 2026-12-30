import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fixture } from './provenance/test-fixtures';
import {
  loadOssConfig,
  persistGeneratedImage,
  persistGeneratedImageBuffer,
  persistGeneratedImageOrKeep,
  readPersistedImage,
  resetObjectPersistWarningsForTests,
} from './object-persist';

const PNG = fixture('image/png');
const LOOKUP = async () => ['93.184.216.34'];

function downloadFetch(buffer = PNG, status = 200) {
  return jest.fn(async () => new Response(status === 200 ? new Uint8Array(buffer) : 'denied', { status, headers: { 'content-type': 'application/octet-stream' } }));
}

describe('AI 图片对象存储持久化', () => {
  let dir: string;
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-image-'));
    resetObjectPersistWarningsForTests();
    warn.mockClear();
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  afterAll(() => warn.mockRestore());

  it('未配置 OSS 时写入本地持久化目录并返回长期媒体地址', async () => {
    const stored = await persistGeneratedImage('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.png', {
      env: { IMAGE_STORE_DIR: dir, MEDIA_PUBLIC_BASE_URL: 'https://app.example.cn' },
      fetchImpl: downloadFetch() as unknown as typeof fetch,
      lookup: LOOKUP,
    });
    expect(stored).toMatchObject({ storage: 'local', mimeType: 'image/png', bytes: PNG.length });
    expect(stored?.url).toMatch(/^https:\/\/app\.example\.cn\/api\/v1\/ai\/media\/[a-f0-9]{32}\.png$/);
    expect(stored?.url).not.toContain('dashscope-result');
    const file = stored!.file!;
    expect(fs.readFileSync(path.join(dir, file)).equals(PNG)).toBe(true);
    expect(await readPersistedImage(file, { IMAGE_STORE_DIR: dir })).toMatchObject({ mimeType: 'image/png' });
    expect(warn.mock.calls.flat().join(' ')).toContain('未配置阿里云 OSS');
  });

  it('配置了 OSS 时上传成功并返回公开地址', async () => {
    const env = {
      IMAGE_STORE_DIR: dir,
      MEDIA_PUBLIC_BASE_URL: 'https://app.example.cn',
      ALIYUN_OSS_ACCESS_KEY_ID: 'oss-id',
      ALIYUN_OSS_ACCESS_KEY_SECRET: 'oss-secret',
      ALIYUN_OSS_BUCKET: 'duandian-media',
      ALIYUN_OSS_REGION: 'cn-hangzhou',
      ALIYUN_OSS_PUBLIC_BASE_URL: 'https://cdn.example.cn',
    };
    expect(loadOssConfig(env)?.endpoint).toBe('oss-cn-hangzhou.aliyuncs.com');

    const ossOk = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        expect(String(url)).toContain('duandian-media.oss-cn-hangzhou.aliyuncs.com/images/');
        expect(String((init.headers as Record<string, string>).Authorization)).toMatch(/^OSS oss-id:/);
        expect(JSON.stringify(init.headers)).not.toContain('oss-secret');
        return new Response(null, { status: 200 });
      }
      return new Response(new Uint8Array(PNG), { status: 200 });
    });
    const uploaded = await persistGeneratedImage('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.png', {
      env,
      fetchImpl: ossOk as unknown as typeof fetch,
      lookup: LOOKUP,
      now: () => new Date('2026-12-20T00:00:00.000Z'),
    });
    expect(uploaded).toMatchObject({ storage: 'oss', mimeType: 'image/png', bytes: PNG.length });
    expect(uploaded?.url).toMatch(/^https:\/\/cdn\.example\.cn\/images\/[a-f0-9]{32}\.png$/);
    expect(fs.readdirSync(dir)).toHaveLength(0);
  });

  it('OSS 上传失败时回落到本地目录', async () => {
    const env = {
      IMAGE_STORE_DIR: dir,
      MEDIA_PUBLIC_BASE_URL: 'https://app.example.cn',
      ALIYUN_OSS_ACCESS_KEY_ID: 'oss-id',
      ALIYUN_OSS_ACCESS_KEY_SECRET: 'oss-secret',
      ALIYUN_OSS_BUCKET: 'duandian-media',
      ALIYUN_OSS_ENDPOINT: 'oss-cn-hangzhou.aliyuncs.com',
    };
    const ossFail = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response('no', { status: 403 });
      return new Response(new Uint8Array(PNG), { status: 200 });
    });
    const fallback = await persistGeneratedImage('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.png', {
      env,
      fetchImpl: ossFail as unknown as typeof fetch,
      lookup: LOOKUP,
    });
    expect(fallback?.storage).toBe('local');
    expect(fallback?.url).toContain('/api/v1/ai/media/');
  });

  it('下载失败返回 null，调用方可保留原地址且不抛错', async () => {
    const stored = await persistGeneratedImage('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.png', {
      env: { IMAGE_STORE_DIR: dir },
      fetchImpl: downloadFetch(PNG, 403) as unknown as typeof fetch,
      lookup: LOOKUP,
    });
    expect(stored).toBeNull();
    expect(fs.readdirSync(dir)).toHaveLength(0);
    await expect(persistGeneratedImageOrKeep('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.png', {
      env: { IMAGE_STORE_DIR: dir },
      fetchImpl: downloadFetch(PNG, 403) as unknown as typeof fetch,
      lookup: LOOKUP,
    })).resolves.toBe('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.png');
  });

  it('本地缓冲在未配置 OSS 时直接落盘', async () => {
    const stored = await persistGeneratedImageBuffer(PNG, 'image/png', {
      env: { IMAGE_STORE_DIR: dir, MEDIA_PUBLIC_BASE_URL: 'https://app.example.cn' },
    });
    expect(stored.storage).toBe('local');
    expect(stored.url).toContain('/api/v1/ai/media/');
  });
});
