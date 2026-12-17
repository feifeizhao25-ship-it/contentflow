/**
 * 周报 xlsx：只导出当前登录用户所在工作区已保存的记录。
 * 没有记录时表格写明是空的，不编造播放、点赞或涨粉。
 */
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ExecutionContext, INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { GUARDS_METADATA } from '@nestjs/common/constants';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { buildPdf } from './pdf';
import { buildDocx } from './docx';
import { weeklySheets } from './weekly-report';
import { buildXlsx } from './xlsx';

/**
 * 调用外部命令行工具（unzip / pdftotext / qpdf）。工具缺失或执行失败时抛出一条普通的 Error，写明是哪个工具、什么原因。
 * 直接把 execFileSync 的异常抛给 jest 不行：那个异常对象的 error 属性指回它自己（循环引用），
 * jest worker 序列化失败，整个文件只报「Converting circular structure to JSON」，看不出真正原因。
 */
function runTool(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8' });
  } catch (error) {
    const e = error as NodeJS.ErrnoException & { status?: number | null; stderr?: unknown };
    const why = e.code === 'ENOENT' ? `${cmd} is not installed (CI installs it in .github/workflows/ci.yml)` : `exit ${e.status ?? '?'}: ${String(e.stderr ?? e.message).slice(0, 500)}`;
    throw new Error(`${cmd} ${args.join(' ')} failed: ${why}`);
  }
}

/**
 * qpdf 不在 PATH 上时这些检查跑不了。
 * 未设置 CI 时跳过并写明原因；CI=true 时照常运行（CI 的 API 任务会安装 qpdf 和 poppler-utils）。
 */
function qpdfInstalled(): boolean {
  const found = spawnSync('qpdf', ['--version'], { stdio: 'ignore' });
  return found.status === 0 && !found.error;
}

const QPDF_SKIP_REASON = 'qpdf is not installed';
const skipPdfWithoutQpdf = !qpdfInstalled() && !process.env.CI;

function describePdf(name: string, fn: () => void): void {
  if (skipPdfWithoutQpdf) {
    describe.skip(`${name} (${QPDF_SKIP_REASON})`, fn);
    return;
  }
  describe(name, fn);
}

function itPdf(name: string, fn: jest.ProvidesCallback): void {
  if (skipPdfWithoutQpdf) {
    it.skip(`${name} (${QPDF_SKIP_REASON})`, fn);
    return;
  }
  it(name, fn);
}

const NOW = new Date('2026-11-09T04:00:00Z');
const INSIDE = new Date('2026-11-09T02:00:00Z');

describe('weekly xlsx sheets', () => {
  const emptyPublish = { total: 0, published: 0, failed: 0, inProgress: 0, manualPending: 0, manualDone: 0, cancelled: 0 };

  it('an empty week says there are no records and does not invent engagement numbers', () => {
    const bytes = buildXlsx(weeklySheets({
      lang: 'en',
      windowStart: new Date('2026-11-08T16:00:00Z'),
      windowEnd: new Date('2026-11-15T16:00:00Z'),
      publish: emptyPublish,
      ai: { generations: 0, byType: [], savedAsContent: 0, approvedOrPublished: 0 },
      contents: [],
      tasks: [],
      engagementNote: 'Views, likes, comments and follower growth can only be read through each platform\'s official API.',
      truncated: false,
    }));
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    const xml = bytes.toString('utf8');
    expect(xml).toContain('No content was saved this week');
    expect(xml).toContain('No publish tasks were stored this week');
    expect(xml).toContain('Platform API engagement: none');
    expect(xml).toContain('official API');
    expect(xml).not.toMatch(/8\.5%|10\.2w|涨粉 893/);
    expect(xml).not.toContain('<v>12</v>');
  });

  it('stored rows are written as themselves', () => {
    const xml = buildXlsx(weeklySheets({
      lang: 'en',
      windowStart: new Date('2026-11-08T16:00:00Z'),
      windowEnd: new Date('2026-11-15T16:00:00Z'),
      publish: { ...emptyPublish, total: 1, published: 1 },
      ai: { generations: 2, byType: [{ label: 'Articles', count: 2 }], savedAsContent: 1, approvedOrPublished: 0 },
      contents: [{ title: 'Launch note', content_type: 'article', status: 'draft', created_at: INSIDE }],
      tasks: [{ platform: 'linkedin', status: 'published', scheduled_at: null, created_at: INSIDE }],
      engagementNote: 'No engagement numbers are shown here.',
      truncated: false,
    })).toString('utf8');
    expect(xml).toContain('Launch note');
    expect(xml).toContain('linkedin');
    expect(xml).toContain('<v>1</v>');
    expect(xml).toContain('<v>2</v>');
    expect(xml).not.toContain('No content was saved this week');
  });
});

describe('weekly engagement wording', () => {
  const base = {
    lang: 'zh' as const,
    windowStart: new Date('2026-11-08T16:00:00Z'),
    windowEnd: new Date('2026-11-15T16:00:00Z'),
    publish: { total: 0, published: 0, failed: 0, inProgress: 0, manualPending: 0, manualDone: 0, cancelled: 0 },
    ai: { generations: 0, byType: [], savedAsContent: 0, approvedOrPublished: 0 },
    contents: [] as Array<{ title: string; content_type: string; status: string; created_at: Date }>,
    tasks: [] as Array<{ platform: string; status: string; scheduled_at: null; created_at: Date }>,
    engagementNote: '播放、点赞、评论、涨粉等互动数据只能通过平台开放接口获取。目前不显示任何互动数字。',
    truncated: false,
  };

  it('没有平台接口数据时写明没有，用户填写的表不假装是平台数据', () => {
    const empty = JSON.stringify(weeklySheets(base));
    expect(empty).toContain('平台接口互动数据：没有');
    expect(empty).not.toContain('下表为用户填写');
    expect(empty).not.toContain('是否有互动数据');
    const filled = JSON.stringify(weeklySheets({
      ...base,
      userEngagement: [{ platform: '小红书', views: 3, likes: 1, comments: 0, saves: 1, shares: 0, followers: 0, source: 'user' }],
    }));
    expect(filled).toContain('平台接口互动数据：没有（下表为用户填写）');
    expect(filled).toContain('用户填写');
    expect(filled).not.toContain('是否有互动数据');
    expect(filled).not.toContain('不显示任何互动数字');
  });
});

describe('weekly report times (2026-11-22)', () => {
  const base = {
    windowStart: new Date('2026-11-08T16:00:00Z'),
    windowEnd: new Date('2026-11-15T16:00:00Z'),
    publish: { total: 1, published: 1, failed: 0, inProgress: 0, manualPending: 0, manualDone: 0, cancelled: 0 },
    ai: { generations: 0, byType: [], savedAsContent: 0, approvedOrPublished: 0 },
    contents: [{ title: 'Launch note', content_type: 'article', status: 'draft', created_at: new Date('2026-11-09T02:00:00Z') }],
    tasks: [{ platform: 'xhs', status: 'published', scheduled_at: new Date('2026-11-14T15:30:00Z'), created_at: new Date('2026-11-09T02:00:00Z') }],
    engagementNote: 'none',
    truncated: false,
  };
  const flat = (sheets: ReturnType<typeof weeklySheets>) => JSON.stringify(sheets.map((s) => s.rows));

  it('prints Beijing time, not UTC strings ending in Z', () => {
    const zh = weeklySheets({ ...base, lang: 'zh' });
    const text = flat(zh);
    expect(text).not.toMatch(/\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/);
    expect(zh[0].rows[1]).toEqual(['统计窗口（北京时间）', '2026-11-09 00:00 – 2026-11-15 23:59']);
    expect(zh[1].rows[1][3]).toBe('2026-11-09 10:00');
    expect(zh[2].rows[1][2]).toBe('2026-11-14 23:30');
    expect(zh[2].rows[0]).toEqual(['平台', '状态', '计划时间（北京时间）', '创建时间（北京时间）']);
    expect(zh[2].rows[1][0]).toBe('小红书');
    const docx = buildDocx(zh).toString('utf8');
    expect(docx).toContain('<w:tbl>');
    expect(docx).toContain('<w:tblBorders>');
    expect(docx).toContain('w:fill="E6F4F1"');
    expect(docx).toContain('<w:b/>');
    expect(docx).toContain('<w:sz w:val="32"/>');
    const savedAt = zh[0].rows.findIndex((row) => row[0] === '来源为 AI 的稿保存进内容库');
    const approvedAt = zh[0].rows.findIndex((row) => row[0] === '已通过或已发布');
    const scopeAt = zh[0].rows.findIndex((row) => String(row[0] ?? '').startsWith('这一项只数来源标记为 AI 的稿'));
    const approvedScopeAt = zh[0].rows.findIndex((row) => String(row[0] ?? '').startsWith('这一项同样只数来源标记为 AI'));
    expect(scopeAt).toBe(savedAt + 1);
    expect(approvedAt).toBe(scopeAt + 1);
    expect(approvedScopeAt).toBe(approvedAt + 1);
    const tables = docx.split('<w:tbl>').slice(1);
    expect(tables[0]).not.toContain('w:fill="E6F4F1"');
    expect(tables[0]).not.toContain('<w:tblHeader/>');
    const platformTable = tables.find((table) => table.includes('平台') && table.includes('计划时间'));
    expect(platformTable).toContain('<w:tblHeader/>');
    expect(platformTable).toContain('w:fill="E6F4F1"');
    const dataCell = platformTable?.split('<w:tc>').find((cell) => cell.includes('小红书'));
    expect(dataCell).not.toContain('w:fill="E6F4F1"');
    expect(docx).toContain('小红书');
  });

  it('the English report names the offset', () => {
    const en = weeklySheets({ ...base, lang: 'en' });
    expect(en[0].rows[1]).toEqual(['Window (Asia/Shanghai, UTC+8)', '2026-11-09 00:00 – 2026-11-15 23:59']);
    expect(en[1].rows[0][3]).toBe('Created at (UTC+8)');
    expect(flat(en)).not.toMatch(/T\d{2}:\d{2}:\d{2}/);
  });
});

describe('pdf line wrap (2026-11-22)', () => {
  const pdftotextInstalled = spawnSync('pdftotext', ['-v'], { stdio: 'ignore' }).status === 0;
  (pdftotextInstalled || process.env.CI ? it : it.skip)('breaks English text at a space, never inside a word ("not e / stimated")', async () => {
    const pdf = await buildPdf(weeklySheets({
      lang: 'en',
      windowStart: new Date('2026-11-15T16:00:00Z'),
      windowEnd: new Date('2026-11-22T16:00:00Z'),
      publish: { total: 0, published: 0, failed: 0, inProgress: 0, manualPending: 0, manualDone: 0, cancelled: 0 },
      ai: { generations: 0, byType: [], savedAsContent: 0, approvedOrPublished: 0 },
      contents: [], tasks: [], engagementNote: 'none', truncated: false,
    }));
    const dir = mkdtempSync(join(tmpdir(), 'weekly-wrap-'));
    try {
      writeFileSync(join(dir, 'r.pdf'), pdf);
      const text = runTool('pdftotext', ['-layout', join(dir, 'r.pdf'), '-']);
      expect(text).toContain('estimated');
      expect(text).not.toMatch(/\be\s*\n\s*stimated/);
      expect(text).toContain('2026-11-16 00:00 – 2026-11-22 23:59');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const week = {
  lang: 'en' as const,
  windowStart: new Date('2026-11-08T16:00:00Z'),
  windowEnd: new Date('2026-11-15T16:00:00Z'),
  publish: { total: 0, published: 0, failed: 0, inProgress: 0, manualPending: 0, manualDone: 0, cancelled: 0 },
  ai: { generations: 0, byType: [], savedAsContent: 0, approvedOrPublished: 0 },
  contents: [] as Array<{ title: string; content_type: string; status: string; created_at: Date }>,
  tasks: [] as Array<{ platform: string; status: string; scheduled_at: null; created_at: Date }>,
  engagementNote: 'Views, likes, comments and follower growth can only be read through each platform\'s official API.',
  truncated: false,
};

/** qpdf 确认文件能打开，pdftotext 确认中英文和「互动不可用」是正文而不是图。 */
function checkedPdfText(pdf: Buffer): string {
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(1000);
  expect(pdf.length).toBeLessThan(256 * 1024);
  const dir = mkdtempSync(join(tmpdir(), 'weekly-pdf-'));
  const file = join(dir, 'report.pdf');
  try {
    writeFileSync(file, pdf);
    const check = runTool('qpdf', ['--check', file]);
    expect(check).toMatch(/No syntax or stream encoding errors/);
    return runTool('pdftotext', ['-layout', file, '-']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describePdf('weekly pdf pages', () => {
  it('an empty week uses the same fields and does not invent engagement numbers', async () => {
    const pdf = await buildPdf(weeklySheets(week));
    console.log(`weekly-pdf-bytes en=${pdf.length}`);
    const text = checkedPdfText(pdf);
    expect(text).toContain('Weekly workspace report');
    expect(text).toContain('No content was saved this week');
    expect(text).toContain('No publish tasks were stored this week');
    expect(text).toContain('Platform API engagement: none');
    expect(text).toContain('official API');
    expect(text).not.toMatch(/8\.5%|10\.2w|涨粉 893/);
    expect(text).not.toMatch(/\b12\b/);
  });

  it('stored rows and the Chinese labels are written as themselves', async () => {
    const pdf = await buildPdf(weeklySheets({
      ...week,
      lang: 'zh',
      publish: { ...week.publish, total: 1, published: 1 },
      ai: { generations: 2, byType: [{ label: '文章', count: 2 }], savedAsContent: 1, approvedOrPublished: 0 },
      contents: [{ title: '发布说明', content_type: 'article', status: 'draft', created_at: INSIDE }],
      tasks: [{ platform: 'linkedin', status: 'published', scheduled_at: null, created_at: INSIDE }],
      engagementNote: '播放、点赞、评论、涨粉等互动数据只能通过平台开放接口获取。',
    }));
    console.log(`weekly-pdf-bytes zh=${pdf.length}`);
    const text = checkedPdfText(pdf);
    expect(text).toContain('上一完整周工作区报告');
    expect(text).toContain('发布说明');
    expect(text).toContain('linkedin');
    expect(text).toContain('平台接口互动数据：没有');
    expect(text).not.toContain('是否有互动数据');
    expect(text).toContain('平台开放接口');
    expect(text).not.toContain('本周没有保存任何内容');
    expect(text).not.toMatch(/8\.5%|10\.2w|涨粉 893/);
  });
});

describe('GET /analytics/weekly-report.xlsx', () => {
  let app: INestApplication;
  const contents = [
    { tenant_id: 'tenant-a', title: 'A real draft', content_type: 'article', status: 'draft', created_at: INSIDE, source: 'manual' },
    { tenant_id: 'tenant-b', title: 'B secret draft', content_type: 'article', status: 'draft', created_at: INSIDE, source: 'manual' },
  ];
  const tasks = [
    { tenant_id: 'tenant-a', status: 'published', scheduled_at: null, created_at: INSIDE, error_code: null, error_message: null, platform_content: { platform: 'linkedin' }, platform_account: null },
    { tenant_id: 'tenant-b', status: 'failed', scheduled_at: null, created_at: INSIDE, error_code: 'DISPATCH_FAILED', error_message: null, platform_content: { platform: 'youtube' }, platform_account: null },
  ];

  const tenantOf = (where: any) => String(where?.tenant_id ?? '');
  const prisma = {
    publishTask: {
      groupBy: jest.fn(async ({ where }: any) => {
        const rows = tasks.filter((row) => row.tenant_id === tenantOf(where));
        const counts = new Map<string, number>();
        for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
        return [...counts.entries()].map(([status, n]) => ({ status, _count: { _all: n } }));
      }),
      findMany: jest.fn(async ({ where }: any) => tasks.filter((row) => row.tenant_id === tenantOf(where))),
    },
    content: {
      count: jest.fn(async () => 0),
      findMany: jest.fn(async ({ where }: any) => contents.filter((row) => row.tenant_id === tenantOf(where))),
    },
    aIGeneration: { groupBy: jest.fn(async () => []) },
  };

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
    const moduleRef = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          const header = String(req.headers.authorization ?? '');
          if (!header.startsWith('Bearer ')) throw new UnauthorizedException('请先登录');
          req.user = { sub: 'user', tenantId: header.slice('Bearer '.length) };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
  });
  afterEach(async () => {
    jest.useRealTimers();
    await app.close();
  });

  it('the route is behind the login guard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AnalyticsController)).toContain(JwtAuthGuard);
  });

  it('refuses a request that is not logged in', async () => {
    await request(app.getHttpServer()).get('/api/v1/analytics/weekly-report.xlsx').expect(401);
  });

  const xlsx = (token: string, query = '') => request(app.getHttpServer())
    .get(`/api/v1/analytics/weekly-report.xlsx${query}`)
    .set('Authorization', `Bearer ${token}`)
    .buffer(true)
    .parse((res: any, cb: any) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

  it('exports only the signed-in workspace, in English when asked', async () => {
    const res = await xlsx('tenant-a', '?lang=en');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toContain('weekly-report.xlsx');
    const xml = Buffer.isBuffer(res.body) ? res.body.toString('utf8') : String(res.body);
    expect(xml.startsWith('PK')).toBe(true);
    expect(xml).toContain('A real draft');
    expect(xml).toContain('linkedin');
    expect(xml).not.toContain('B secret draft');
    expect(xml).not.toContain('youtube');
    expect(prisma.content.findMany.mock.calls.every((call: any) => call[0].where.tenant_id === 'tenant-a')).toBe(true);
    expect(prisma.publishTask.findMany.mock.calls.every((call: any) => call[0].where.tenant_id === 'tenant-a')).toBe(true);
  });

  it('a workspace with no rows gets the empty-sheet note', async () => {
    const res = await xlsx('tenant-empty', '?lang=en');
    expect(res.status).toBe(200);
    const xml = Buffer.isBuffer(res.body) ? res.body.toString('utf8') : String(res.body);
    expect(xml).toContain('No content was saved this week');
    expect(xml).toContain('No publish tasks were stored this week');
    expect(xml).not.toContain('A real draft');
    expect(xml).not.toContain('B secret draft');
  });
});

describe('GET /analytics/weekly-report.pdf', () => {
  let app: INestApplication;
  const contents = [
    { tenant_id: 'tenant-a', title: 'A real draft', content_type: 'article', status: 'draft', created_at: INSIDE, source: 'manual' },
    { tenant_id: 'tenant-b', title: 'B secret draft', content_type: 'article', status: 'draft', created_at: INSIDE, source: 'manual' },
  ];
  const tasks = [
    { tenant_id: 'tenant-a', status: 'published', scheduled_at: null, created_at: INSIDE, error_code: null, error_message: null, platform_content: { platform: 'linkedin' }, platform_account: null },
    { tenant_id: 'tenant-b', status: 'failed', scheduled_at: null, created_at: INSIDE, error_code: 'DISPATCH_FAILED', error_message: null, platform_content: { platform: 'youtube' }, platform_account: null },
  ];
  const tenantOf = (where: any) => String(where?.tenant_id ?? '');
  const prisma = {
    publishTask: {
      groupBy: jest.fn(async ({ where }: any) => {
        const rows = tasks.filter((row) => row.tenant_id === tenantOf(where));
        const counts = new Map<string, number>();
        for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
        return [...counts.entries()].map(([status, n]) => ({ status, _count: { _all: n } }));
      }),
      findMany: jest.fn(async ({ where }: any) => tasks.filter((row) => row.tenant_id === tenantOf(where))),
    },
    content: {
      count: jest.fn(async () => 0),
      findMany: jest.fn(async ({ where }: any) => contents.filter((row) => row.tenant_id === tenantOf(where))),
    },
    aIGeneration: { groupBy: jest.fn(async () => []) },
  };

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
    const moduleRef = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          const header = String(req.headers.authorization ?? '');
          if (!header.startsWith('Bearer ')) throw new UnauthorizedException('请先登录');
          req.user = { sub: 'user', tenantId: header.slice('Bearer '.length) };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
  });
  afterEach(async () => {
    jest.useRealTimers();
    delete process.env.MARKET_REGION;
    await app.close();
  });

  const pdf = (token: string, query = '') => request(app.getHttpServer())
    .get(`/api/v1/analytics/weekly-report.pdf${query}`)
    .set('Authorization', `Bearer ${token}`)
    .buffer(true)
    .parse((res: any, cb: any) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

  it('uses the same login gate as the spreadsheet', async () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AnalyticsController)).toContain(JwtAuthGuard);
    await request(app.getHttpServer()).get('/api/v1/analytics/weekly-report.pdf').expect(401);
    await request(app.getHttpServer()).get('/api/v1/analytics/weekly-report.xlsx').expect(401);
  });

  it('does not add a plan block while export formats are still not enforced', async () => {
    const registry = JSON.parse(readFileSync(join(__dirname, '../../../../web-cn/src/lib/entitlements.json'), 'utf8'));
    expect(registry.entitlementStatus['export.formats'].status).toBe('coming_soon');
    expect(registry.entitlementStatus['export.batchExport'].status).toBe('coming_soon');
    const res = await pdf('tenant-a', '?lang=en');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('weekly-report.pdf');
    expect(res.headers['x-export-truncated']).toBe('0');
  });

  itPdf('exports only the signed-in workspace, in English or Chinese', async () => {
    const english = await pdf('tenant-a', '?lang=en');
    const enBody = Buffer.isBuffer(english.body) ? english.body : Buffer.from(english.body);
    const en = checkedPdfText(enBody);
    expect(en).toContain('A real draft');
    expect(en).toContain('linkedin');
    expect(en).toContain('Platform API engagement: none');
    expect(en).not.toContain('B secret draft');
    expect(en).not.toContain('youtube');
    expect(en).not.toMatch(/8\.5%|10\.2w|涨粉 893/);

    const chinese = await pdf('tenant-a', '?lang=zh');
    const zhBody = Buffer.isBuffer(chinese.body) ? chinese.body : Buffer.from(chinese.body);
    const zh = checkedPdfText(zhBody);
    console.log(`weekly-pdf-bytes http-en=${enBody.length} http-zh=${zhBody.length}`);
    expect(zh).toContain('上一完整周工作区报告');
    expect(zh).toContain('A real draft');
    expect(zh).toContain('没有');
    expect(zh).not.toContain('B secret draft');

    process.env.MARKET_REGION = 'global';
    const internationalBody = (await pdf('tenant-a')).body;
    const international = checkedPdfText(Buffer.isBuffer(internationalBody) ? internationalBody : Buffer.from(internationalBody));
    expect(international).toContain('Weekly workspace report');
    expect(international).not.toContain('本周工作区报告');
  });

  itPdf('a workspace with no rows gets the empty-sheet note', async () => {
    const emptyBody = (await pdf('tenant-empty', '?lang=en')).body;
    const text = checkedPdfText(Buffer.isBuffer(emptyBody) ? emptyBody : Buffer.from(emptyBody));
    expect(text).toContain('No content was saved this week');
    expect(text).toContain('No publish tasks were stored this week');
    expect(text).not.toContain('A real draft');
    expect(text).not.toContain('B secret draft');
  });
});
