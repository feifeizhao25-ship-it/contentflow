import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { mediaFileAccess, rememberMediaOwner, signMediaQuery, verifyMediaQuery } from './media-access';

describe('生成媒体归属与短时签名', () => {
  const saved = { ...process.env };
  let dir = '';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-media-owner-'));
    process.env = { ...saved, MEDIA_STORE_DIR: dir, VIDEO_STORE_DIR: dir, JWT_SECRET: 'media-access-secret-media-access' };
  });

  afterEach(() => {
    process.env = { ...saved };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('本租户可读，跨租户 403 语义，未知文件 missing', async () => {
    const file = `${'a'.repeat(32)}.png`;
    await rememberMediaOwner('ai', file, { tenantId: 't1', userId: 'u1' });
    expect(await mediaFileAccess({}, 't1', file, 'ai')).toBe('ok');
    expect(await mediaFileAccess({}, 't2', file, 'ai')).toBe('forbidden');
    expect(await mediaFileAccess({}, 't1', `${'b'.repeat(32)}.png`, 'ai')).toBe('missing');
  });

  it('签名地址只对签发租户和未过期时间有效', () => {
    const file = `${'c'.repeat(32)}.mp4`;
    const signed = signMediaQuery(file, 't1');
    expect(signed).toBeTruthy();
    expect(verifyMediaQuery(file, signed!)).toBe('t1');
    expect(verifyMediaQuery(file, { ...signed!, media_tid: 't2' })).toBeNull();
    expect(verifyMediaQuery(file, { ...signed!, media_exp: '1' })).toBeNull();
  });
});
