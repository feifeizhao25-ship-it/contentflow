import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { ENGAGEMENT_CSV_DISPOSITION, engagementCsvTemplate } from './csv-template';

describe('GET /api/v1/analytics/engagement/csv-template', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const ref = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [{ provide: AnalyticsService, useValue: {} }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: 'u1', tenantId: 't1', sub: 'u1' };
          return true;
        },
      })
      .compile();
    app = ref.createNestApplication();
    configureApp(app, []);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('返回 HTTP 200，并用 RFC 5987 响应头给出中文文件名', async () => {
    expect(ENGAGEMENT_CSV_DISPOSITION).toBe(
      'attachment; filename="engagement-template.csv"; filename*=UTF-8\'\'%E6%95%B0%E6%8D%AE%E5%9B%9E%E6%B5%81%E6%A8%A1%E6%9D%BF.csv',
    );
    expect(ENGAGEMENT_CSV_DISPOSITION).not.toMatch(/[\u3400-\u9fff]/);

    const response = await request(app.getHttpServer()).get('/api/v1/analytics/engagement/csv-template');
    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toBe(ENGAGEMENT_CSV_DISPOSITION);
    expect(String(response.headers['content-type'] || '')).toMatch(/text\/csv/);
    expect(String(response.text || '').replace(/^\uFEFF/, '')).toBe(engagementCsvTemplate());
  });
});
