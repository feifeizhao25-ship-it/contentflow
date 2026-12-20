import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { fixture } from '../../common/provenance/test-fixtures';
import { VideoMediaController } from './video-media.controller';
import { VideoFileStore } from './video-persist';

describe('持久化短视频 Range 播放', () => {
  let app: INestApplication;
  let dir: string;
  let file: string;
  const mp4 = fixture('video/mp4');
  const saved = { ...process.env };

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-video-media-'));
    process.env.VIDEO_STORE_DIR = dir;
    file = (await new VideoFileStore(dir).put(mp4)).file;
    const moduleRef = await Test.createTestingModule({ controllers: [VideoMediaController] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = { ...saved };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('完整请求返回 video/mp4 与 Accept-Ranges', async () => {
    const res = await request(app.getHttpServer()).get(`/api/v1/video/media/${file}`).buffer(true).parse((response: any, cb: any) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^video\/mp4/);
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.headers['content-length']).toBe(String(mp4.length));
    expect(Buffer.from(res.body).equals(mp4)).toBe(true);
  });

  it('Range 请求返回 206、Content-Range，可供 iOS / Android 拖动进度', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/video/media/${file}`)
      .set('Range', 'bytes=0-15')
      .buffer(true)
      .parse((response: any, cb: any) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(206);
    expect(res.headers['content-type']).toMatch(/^video\/mp4/);
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.headers['content-range']).toBe(`bytes 0-15/${mp4.length}`);
    expect(res.headers['content-length']).toBe('16');
    expect(Buffer.from(res.body).equals(mp4.subarray(0, 16))).toBe(true);
  });

  it('无法满足的 Range 返回 416，未知文件名 404 且无需登录', async () => {
    const bad = await request(app.getHttpServer()).get(`/api/v1/video/media/${file}`).set('Range', `bytes=${mp4.length + 10}-`);
    expect(bad.status).toBe(416);
    expect(bad.headers['content-range']).toBe(`bytes */${mp4.length}`);
    expect((await request(app.getHttpServer()).get(`/api/v1/video/media/${'0'.repeat(32)}.mp4`)).status).toBe(404);
    expect((await request(app.getHttpServer()).get('/api/v1/video/media/../etc/passwd')).status).toBe(404);
  });
});
