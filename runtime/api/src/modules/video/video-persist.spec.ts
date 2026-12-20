import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fixture } from '../../common/provenance/test-fixtures';
import {
  isEphemeralVideoUrl,
  loadOssConfig,
  loadVideoPersistConfig,
  needsPersist,
  persistGeneratedVideo,
  safeMediaHost,
  signOssPut,
  VideoFileStore,
} from './video-persist';
import { parseByteRange } from './video-range';

const MP4 = fixture('video/mp4');
const LOOKUP = async () => ['93.184.216.34'];

function downloadFetch(buffer = MP4, status = 200) {
  return jest.fn(async () => new Response(status === 200 ? new Uint8Array(buffer) : 'denied', { status, headers: { 'content-type': 'application/octet-stream' } }));
}

describe('短视频持久化', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-video-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('识别 MiniMax 临时外链，且日志辅助函数去掉 auth_key', () => {
    const url = 'https://cdn.hailuoai.com/video.mp4?auth_key=super-secret';
    expect(isEphemeralVideoUrl(url)).toBe(true);
    expect(needsPersist(url)).toBe(true);
    expect(needsPersist('/api/v1/video/media/' + 'a'.repeat(32) + '.mp4')).toBe(false);
    expect(safeMediaHost(url)).toBe('cdn.hailuoai.com');
    expect(safeMediaHost(url)).not.toContain('auth_key');
    expect(safeMediaHost(url)).not.toContain('super-secret');
  });

  it('未配置 OSS 时写入本地目录并返回长期媒体地址', async () => {
    const fetchImpl = downloadFetch();
    const stored = await persistGeneratedVideo('https://cdn.example.com/a.mp4?auth_key=temp', {
      env: { VIDEO_STORE_DIR: dir, VIDEO_PUBLIC_BASE_URL: 'https://app.example.cn' },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      lookup: LOOKUP,
    });
    expect(stored).toMatchObject({ storage: 'local', mimeType: 'video/mp4', bytes: MP4.length });
    expect(stored?.url).toMatch(/^https:\/\/app\.example\.cn\/api\/v1\/video\/media\/[a-f0-9]{32}\.mp4$/);
    expect(stored?.url).not.toContain('auth_key');
    const file = stored!.file!;
    expect(fs.readFileSync(path.join(dir, file)).equals(MP4)).toBe(true);
    expect(await new VideoFileStore(dir).stat('../etc/passwd')).toBeNull();
  });

  it('配置了 OSS 时走上传分支，失败再回落到本地磁盘', async () => {
    const env = {
      VIDEO_STORE_DIR: dir,
      VIDEO_PUBLIC_BASE_URL: 'https://app.example.cn',
      ALIYUN_OSS_ACCESS_KEY_ID: 'oss-id',
      ALIYUN_OSS_ACCESS_KEY_SECRET: 'oss-secret',
      ALIYUN_OSS_BUCKET: 'fenfaxia-video',
      ALIYUN_OSS_REGION: 'cn-hangzhou',
      ALIYUN_OSS_PUBLIC_BASE_URL: 'https://cdn.example.cn',
    };
    expect(loadOssConfig(env)?.endpoint).toBe('oss-cn-hangzhou.aliyuncs.com');
    expect(loadVideoPersistConfig(env).oss?.bucket).toBe('fenfaxia-video');

    const ossOk = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        expect(String(url)).toContain('fenfaxia-video.oss-cn-hangzhou.aliyuncs.com');
        expect(String((init.headers as Record<string, string>).Authorization)).toMatch(/^OSS oss-id:/);
        expect(JSON.stringify(init.headers)).not.toContain('oss-secret');
        return new Response(null, { status: 200 });
      }
      return new Response(new Uint8Array(MP4), { status: 200 });
    });
    const uploaded = await persistGeneratedVideo('https://cdn.example.com/a.mp4?auth_key=temp', {
      env,
      fetchImpl: ossOk as unknown as typeof fetch,
      lookup: LOOKUP,
      now: () => new Date('2026-12-20T00:00:00.000Z'),
    });
    expect(uploaded).toMatchObject({ storage: 'oss', mimeType: 'video/mp4', bytes: MP4.length });
    expect(uploaded?.url).toMatch(/^https:\/\/cdn\.example\.cn\/videos\/[a-f0-9]{32}\.mp4$/);
    expect(fs.readdirSync(dir)).toHaveLength(0);

    const ossFail = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response('no', { status: 403 });
      return new Response(new Uint8Array(MP4), { status: 200 });
    });
    const fallback = await persistGeneratedVideo('https://cdn.example.com/a.mp4?auth_key=temp', {
      env,
      fetchImpl: ossFail as unknown as typeof fetch,
      lookup: LOOKUP,
    });
    expect(fallback?.storage).toBe('local');
    expect(fallback?.url).toContain('/api/v1/video/media/');
  });

  it('下载失败返回 null，不抛错，也不把密钥写进结果', async () => {
    const stored = await persistGeneratedVideo('https://cdn.example.com/a.mp4?auth_key=temp-secret', {
      env: { VIDEO_STORE_DIR: dir },
      fetchImpl: downloadFetch(MP4, 403) as unknown as typeof fetch,
      lookup: LOOKUP,
    });
    expect(stored).toBeNull();
    expect(fs.readdirSync(dir)).toHaveLength(0);
  });

  it('OSS 签名串不依赖把 Secret 放进 Authorization 明文以外的日志字段', () => {
    const signature = signOssPut({
      secret: 'oss-secret',
      bucket: 'fenfaxia-video',
      objectKey: 'videos/abc.mp4',
      contentType: 'video/mp4',
      contentMd5: 'md5',
      date: 'Sun, 20 Dec 2026 00:00:00 GMT',
    });
    expect(signature).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(signature).not.toContain('oss-secret');
  });
});

describe('HTTP Range 解析', () => {
  it('支持起始、开放结尾和后缀 Range', () => {
    expect(parseByteRange(undefined, 1000)).toBeNull();
    expect(parseByteRange('bytes=0-1', 1000)).toEqual({ start: 0, end: 1 });
    expect(parseByteRange('bytes=200-', 1000)).toEqual({ start: 200, end: 999 });
    expect(parseByteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseByteRange('bytes=200-5000', 1000)).toEqual({ start: 200, end: 999 });
    expect(parseByteRange('bytes=1000-1001', 1000)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=0-1,2-3', 1000)).toBeNull();
  });
});
