import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { persistVideoBuffer } from './video-persist';
import { fixture } from '../../common/provenance/test-fixtures';

describe('切片成片字节持久化', () => {
  it('未配置 OSS 时写入本地目录并返回媒体地址', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-clip-persist-'));
    const saved = await persistVideoBuffer(fixture('video/mp4'), {
      env: { VIDEO_STORE_DIR: dir, VIDEO_PUBLIC_BASE_URL: 'https://app.example.cn' },
      tenantId: 't-clip',
      userId: 'u-clip',
    });
    expect(saved?.storage).toBe('local');
    expect(saved?.url).toContain('/api/v1/video/media/');
    expect(saved?.file).toMatch(/^[a-f0-9]{32}\.mp4$/);
    expect(fs.existsSync(path.join(dir, saved!.file!))).toBe(true);
  });
});
