import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';
import { MaterialsController } from './materials.controller';
import { MaterialsService } from './materials.service';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('素材删除接口', () => {
  const previous = { ...process.env };
  let dir = '';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'materials-del-'));
    process.env = { ...previous, MATERIAL_STORE_DIR: dir };
    delete process.env.ALIYUN_OSS_ACCESS_KEY_ID;
    delete process.env.ALIYUN_OSS_ACCESS_KEY_SECRET;
    delete process.env.ALIYUN_OSS_BUCKET;
    delete process.env.ALIYUN_OSS_ENDPOINT;
  });

  afterEach(() => {
    process.env = { ...previous };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function appWith(prisma: unknown, tenantId: string) {
    const builder = Test.createTestingModule({
      controllers: [MaterialsController],
      providers: [MaterialsService, { provide: PrismaService, useValue: prisma }],
    });
    builder.overrideGuard(JwtAuthGuard).useValue({
      canActivate: (ctx: ExecutionContext) => {
        ctx.switchToHttp().getRequest().user = { id: 'u1', sub: 'u1', tenantId, role: 'owner' };
        return true;
      },
    });
    const moduleRef = await builder.compile();
    const app: INestApplication = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
    return app;
  }

  it('上传后可按编号删除，再查返回 404，跨租户也返回 404', async () => {
    const rows: Array<Record<string, unknown>> = [];
    const prisma = {
      material: {
        findMany: jest.fn(async () => rows),
        findFirst: jest.fn(async ({ where }: { where: { id?: string; tenant_id?: string; file_url?: { contains: string } } }) => {
          return rows.find((row) => {
            if (where.id && row.id !== where.id) return false;
            if (where.tenant_id && row.tenant_id !== where.tenant_id) return false;
            if (where.file_url?.contains && !String(row.file_url).includes(where.file_url.contains)) return false;
            return true;
          }) ?? null;
        }),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: 'm-del-1', ...data };
          rows.push(row);
          return row;
        }),
        delete: jest.fn(async ({ where }: { where: { id: string } }) => {
          const index = rows.findIndex((row) => row.id === where.id);
          if (index >= 0) rows.splice(index, 1);
          return { id: where.id };
        }),
      },
    };

    const owner = await appWith(prisma, 't-owner');
    const uploaded = await request(owner.getHttpServer())
      .post('/api/v1/materials/upload')
      .send({ name: '封面.png', mimeType: 'image/png', contentBase64: PNG.toString('base64') });
    expect(uploaded.status).toBe(201);
    const id = uploaded.body?.data?.id || uploaded.body?.id;
    expect(id).toBe('m-del-1');

    const removed = await request(owner.getHttpServer()).delete(`/api/v1/materials/${id}`);
    expect(removed.status).toBe(200);
    expect(removed.body?.data?.deleted ?? removed.body?.deleted).toBe(true);

    const missing = await request(owner.getHttpServer()).get(`/api/v1/materials/${id}`);
    expect(missing.status).toBe(404);
    await owner.close();

    rows.push({ id: 'm-other', tenant_id: 't-other', file_url: '/api/v1/materials/file/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png' });
    const stranger = await appWith(prisma, 't-owner');
    const cross = await request(stranger.getHttpServer()).delete('/api/v1/materials/m-other');
    expect(cross.status).toBe(404);
    await stranger.close();
  });
});
