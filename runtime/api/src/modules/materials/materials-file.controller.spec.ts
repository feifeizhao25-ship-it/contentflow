import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { PrismaService } from '../../database/prisma.service';
import { MaterialsController } from './materials.controller';
import { MaterialsService } from './materials.service';
import { storeMaterialFile } from './material-store';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const SECRET = 's'.repeat(40);

describe('素材文件接口登录与租户鉴权', () => {
  const previous = { ...process.env };
  let dir = '';
  let file = '';
  let url = '';

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'materials-file-'));
    process.env = { ...previous, MATERIAL_STORE_DIR: dir, JWT_SECRET: SECRET };
    delete process.env.ALIYUN_OSS_ACCESS_KEY_ID;
    delete process.env.ALIYUN_OSS_ACCESS_KEY_SECRET;
    delete process.env.ALIYUN_OSS_BUCKET;
    delete process.env.ALIYUN_OSS_ENDPOINT;
    const stored = await storeMaterialFile(PNG);
    file = stored.file;
    url = stored.url;
  });

  afterEach(() => {
    process.env = { ...previous };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function appWithGuard(prisma: unknown, signedIn?: { tenantId: string }) {
    const builder = Test.createTestingModule({
      controllers: [MaterialsController],
      providers: [MaterialsService, { provide: PrismaService, useValue: prisma }],
    });
    if (signedIn) {
      builder.overrideGuard(JwtAuthGuard).useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: 'u', sub: 'u', tenantId: signedIn.tenantId, role: 'owner' };
          return true;
        },
      });
    } else {
      builder.overrideGuard(JwtAuthGuard).useValue({
        canActivate: () => false,
      });
    }
    const moduleRef = await builder.compile();
    const app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
    return app;
  }

  it('未登录返回 401', async () => {
    const prisma = {
      user: { findUnique: async () => null },
      material: { findFirst: jest.fn() },
      content: { findFirst: jest.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ JWT_SECRET: SECRET })] }),
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: SECRET }),
      ],
      controllers: [MaterialsController],
      providers: [MaterialsService, JwtStrategy, { provide: PrismaService, useValue: prisma }],
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
    const res = await request(app.getHttpServer()).get(`/api/v1/materials/file/${file}`);
    expect(res.status).toBe(401);
    await app.close();
  });

  it('跨租户返回 403', async () => {
    const prisma = {
      material: {
        findFirst: jest.fn(async ({ where }: { where: { tenant_id?: string; file_url?: { contains: string } } }) => {
          if (where.tenant_id === 't-owner') return { id: 'm1' };
          if (!where.tenant_id) return { id: 'm1' };
          return null;
        }),
      },
      content: { findFirst: jest.fn(async () => null) },
    };
    const app = await appWithGuard(prisma, { tenantId: 't-other' });
    const res = await request(app.getHttpServer()).get(`/api/v1/materials/file/${file}`);
    expect(res.status).toBe(403);
    await app.close();
  });

  it('本租户登录后放行并返回文件', async () => {
    const prisma = {
      material: {
        findFirst: jest.fn(async ({ where }: { where: { tenant_id?: string } }) => (where.tenant_id === 't-owner' ? { id: 'm1' } : null)),
      },
      content: { findFirst: jest.fn(async () => null) },
    };
    const app = await appWithGuard(prisma, { tenantId: 't-owner' });
    const res = await request(app.getHttpServer())
      .get(`/api/v1/materials/file/${file}`)
      .buffer(true)
      .parse((response: any, cb: any) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^image\/png/);
    expect(Buffer.from(res.body).equals(PNG)).toBe(true);
    expect(url).toContain(file);
    await app.close();
  });
});
