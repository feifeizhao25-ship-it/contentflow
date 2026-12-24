import { readFileSync } from 'fs';
import { join } from 'path';
import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';
import { GrowthTrafficService } from '../growth/growth-traffic.service';
import { CATALOG_RULES, CATALOG_SKILLS } from './catalog-items';
import { CatalogReviewController } from './catalog-review.controller';
import { CatalogReviewService } from './catalog-review.service';
import { applyPublicSkillReview, publicReviewLabel } from './review-state';

function createReviewDb() {
  const users = [
    { id: 'owner-1', tenant_id: 'tenant-1', role: 'owner', status: 'active', name: '不应写入的姓名' },
    { id: 'admin-1', tenant_id: 'tenant-1', role: 'admin', status: 'active', name: '也不应写入的姓名' },
    { id: 'member-1', tenant_id: 'tenant-1', role: 'member', status: 'active', name: '成员姓名' },
    { id: 'disabled-1', tenant_id: 'tenant-1', role: 'owner', status: 'disabled', name: '停用账号' },
  ];
  const reviews: Array<Record<string, any>> = [];
  const logs: Array<Record<string, any>> = [];
  let writes = 0;
  let clock = Date.parse('2026-12-17T00:00:00.000Z');
  const api = {
    user: {
      findFirst: async ({ where }: any) => {
        const user = users.find((row) => row.id === where.id && row.tenant_id === where.tenant_id && row.status === where.status && where.role.in.includes(row.role));
        return user ? { id: user.id } : null;
      },
    },
    catalogHumanReview: {
      findMany: async ({ where, include }: any = {}) => {
        const rows = reviews.filter((row) => (!where?.kind || row.kind === where.kind) && (!where?.status || row.status === where.status));
        return rows.map((row) => include?.logs
          ? { ...row, logs: logs.filter((log) => log.review_id === row.id).sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)) }
          : { ...row });
      },
      findUnique: async ({ where }: any) => {
        const key = where.kind_item_id;
        const row = reviews.find((item) => item.kind === key.kind && item.item_id === key.item_id);
        return row ? { ...row } : null;
      },
      upsert: async ({ where, create, update }: any) => {
        writes += 1;
        const key = where.kind_item_id;
        let row = reviews.find((item) => item.kind === key.kind && item.item_id === key.item_id);
        if (!row) {
          const created = { id: `rev-${reviews.length + 1}`, reviewer_name: null, reviewed_at: null, note: null, created_at: new Date(), updated_at: new Date(), ...create };
          reviews.push(created);
          row = created;
        } else {
          Object.assign(row, update, { updated_at: new Date() });
        }
        return { ...row };
      },
    },
    catalogHumanReviewLog: {
      create: async ({ data }: any) => {
        writes += 1;
        const row = { id: `log-${logs.length + 1}`, created_at: new Date(clock), ...data };
        clock += 1000;
        logs.push(row);
        return { ...row };
      },
    },
    $transaction: async (fn: any) => fn(api),
    writes: () => writes,
    snapshot: () => JSON.stringify({ reviews, logs }),
  };
  return api;
}

describe('技能与规则人工审核', () => {
  const migration = readFileSync(
    join(__dirname, '../../database/prisma/migrations/20261217090000_catalog_human_review/migration.sql'),
    'utf8',
  );

  it('迁移把 26 条都写成待审核，不填审核人，也不批量改成已通过', () => {
    const insert = migration.split('INSERT INTO "catalog_human_reviews"')[1] ?? '';
    expect(insert.match(/'pending'/g)).toHaveLength(26);
    expect(insert).not.toContain("'approved'");
    expect(insert).not.toContain('changes_requested');
    expect(insert).not.toMatch(/[\u3400-\u9fff]/);
    expect(migration).toContain('"reviewer_name" TEXT');
    expect(migration).toContain("DEFAULT 'pending'");
    expect(migration).not.toMatch(/SET\s+"status"\s*=\s*'approved'/i);
  });

  it('目录正好是 21 个技能和 13 条规则，原文不截断，来源可点', () => {
    expect(CATALOG_SKILLS).toHaveLength(21);
    expect(CATALOG_RULES).toHaveLength(13);
    for (const skill of CATALOG_SKILLS) {
      expect(skill.body).toContain(`id: ${skill.id}`);
      expect(skill.body).toContain('owner_approved');
      expect(skill.body).not.toContain('review: 已审核');
      if (!skill.id.startsWith('cn-hook') && !skill.id.startsWith('cn-cover') && !skill.id.startsWith('cn-anti') && !skill.id.startsWith('cn-comment') && !skill.id.startsWith('cn-hotspot') && !skill.id.startsWith('cn-data') && !skill.id.startsWith('cn-account') && !skill.id.startsWith('cn-competitor')) {
        expect(skill.sources.some((source) => source.url && /^https?:\/\//.test(source.url))).toBe(true);
      }
      expect(skill.body.length).toBeGreaterThan(80);
    }
    for (const rule of CATALOG_RULES) {
      expect(rule.body).toContain(rule.id);
      expect(rule.body).toContain('"review_status": "待审核"');
      expect(rule.body).not.toContain('已通过');
      expect(rule.sources[0]?.url).toMatch(/^https?:\/\//);
    }
  });

  it('产品负责人授权后，技能目录前台显示已启用，不编造审核人', () => {
    const skills = new GrowthTrafficService({} as never).listSkills().map((skill) => applyPublicSkillReview(skill, undefined));
    expect(skills).toHaveLength(21);
    expect(skills.every((skill) => skill.review_status === '已启用')).toBe(true);
    expect(JSON.stringify(skills)).not.toMatch(/已核验|已审核/);
    expect(publicReviewLabel({ status: 'approved', reviewer_name: null, reviewed_at: null }).human_review_status).toBe('待审核');
    expect(publicReviewLabel({ status: 'changes_requested', reviewer_name: '表单提交的姓名', reviewed_at: '2026-12-17T00:00:00.000Z' }).human_review_status).toBe('待审核');
  });

  describe('落库', () => {
    let db: ReturnType<typeof createReviewDb>;
    let service: CatalogReviewService;
    const owner = { id: 'owner-1', sub: 'owner-1', tenantId: 'tenant-1', role: 'owner' };
    const submitted = '表单提交的姓名';

    beforeEach(() => {
      db = createReviewDb();
      service = new CatalogReviewService(db as unknown as PrismaService);
    });

    it('空库列出 26 条待审核，复核人为空，并且不写库', async () => {
      const list = await service.listForAdmin(owner);
      expect(list.counts).toEqual({ skills: 21, rules: 13, pending: 34, approved: 0, changes_requested: 0 });
      expect(list.skills.every((item) => item.status_label === '待审核' && item.reviewer_name === null && item.reviewed_at === null && item.history.length === 0)).toBe(true);
      expect(list.rules.every((item) => item.status_label === '待审核' && item.reviewer_name === null)).toBe(true);
      expect(db.writes()).toBe(0);
      expect(JSON.stringify(list)).not.toContain('不应写入的姓名');
    });

    it('成员、停用账号和空复核人不能提交，库保持为空', async () => {
      await expect(service.listForAdmin({ id: 'member-1', tenantId: 'tenant-1' })).rejects.toThrow('没有访问权限');
      await expect(service.submit({ id: 'member-1', tenantId: 'tenant-1' }, 'skill', 'topic-selection', { reviewer_name: submitted, decision: '通过' })).rejects.toThrow('没有访问权限');
      await expect(service.submit({ id: 'disabled-1', tenantId: 'tenant-1' }, 'skill', 'topic-selection', { reviewer_name: submitted, decision: '通过' })).rejects.toThrow('没有访问权限');
      await expect(service.submit(owner, 'skill', 'topic-selection', { reviewer_name: '   ', decision: '通过' })).rejects.toThrow('请填写真实复核人姓名');
      await expect(service.submit(owner, 'skill', 'topic-selection', { reviewer_name: 'OpenClaw 自动复核', decision: '通过' })).rejects.toThrow('请填写真实复核人姓名');
      await expect(service.submit(owner, 'rule', 'cf-rule-001', { reviewer_name: submitted, decision: '已审核' })).rejects.toThrow('请选择通过或退回修改');
      expect(db.writes()).toBe(0);
    });

    it('通过和退回只改被提交的那一条，并留下审计日志', async () => {
      const approved = await service.submit(owner, 'skill', 'topic-selection', { reviewer_name: submitted, decision: '通过', note: ' 对照过出处 ' });
      expect(approved).toMatchObject({
        id: 'topic-selection',
        status: 'approved',
        status_label: '已通过',
        reviewer_name: submitted,
        note: '对照过出处',
      });
      expect(approved.history).toEqual([
        expect.objectContaining({ reviewer_name: submitted, decision: 'approved', decision_label: '通过', note: '对照过出处', actor_user_id: 'owner-1' }),
      ]);
      expect(approved.reviewer_name).not.toBe('不应写入的姓名');

      const dates = await service.approvedReviewDates('skill');
      expect(dates.size).toBe(1);
      expect(dates.get('topic-selection')).toBe(approved.reviewed_at);
      const shown = applyPublicSkillReview({ id: 'topic-selection', review_status: '待审核', enabled: true, authorization: 'owner_approved' }, dates.get('topic-selection'));
      expect(shown.review_status).toBe('已启用');
      expect(applyPublicSkillReview({ id: 'platform-copy', review_status: '待审核' }, dates.get('platform-copy')).review_status).toBe('待审核');

      const returned = await service.submit(
        { id: 'admin-1', tenantId: 'tenant-1' },
        'rule',
        'cf-rule-002',
        { reviewer_name: submitted, decision: '退回修改', note: '出处链接要再打开一次' },
      );
      expect(returned.status_label).toBe('需修改');
      expect(await service.approvedReviewDates('rule')).toEqual(new Map());

      const list = await service.listForAdmin(owner);
      expect(list.counts).toEqual({ skills: 21, rules: 13, pending: 32, approved: 1, changes_requested: 1 });
      expect(list.skills.filter((item) => item.status !== 'pending').map((item) => item.id)).toEqual(['topic-selection']);
      expect(list.rules.filter((item) => item.status !== 'pending').map((item) => item.id)).toEqual(['cf-rule-002']);
      expect(list.rules.find((item) => item.id === 'cf-rule-002')?.history[0]).toMatchObject({ decision_label: '退回修改', actor_user_id: 'admin-1' });

      await service.submit(owner, 'skill', 'topic-selection', { reviewer_name: submitted, decision: '退回修改' });
      const again = await service.listForAdmin(owner);
      const skill = again.skills.find((item) => item.id === 'topic-selection');
      expect(skill?.status_label).toBe('需修改');
      expect(skill?.history).toHaveLength(2);
      expect(skill?.history[0].decision_label).toBe('退回修改');
      expect(await service.approvedReviewDates('skill')).toEqual(new Map());
    });
  });

  describe('HTTP', () => {
    let app: INestApplication;
    let me = 'owner-1';

    beforeEach(async () => {
      me = 'owner-1';
      const db = createReviewDb();
      const moduleRef = await Test.createTestingModule({
        controllers: [CatalogReviewController],
        providers: [CatalogReviewService, { provide: PrismaService, useValue: db }],
      }).overrideGuard(JwtAuthGuard).useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: me, sub: me, tenantId: 'tenant-1', role: me === 'member-1' ? 'member' : 'owner' };
          return true;
        },
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app, []);
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    const api = () => request(app.getHttpServer());

    it('国际版没有这个接口', async () => {
      const previous = process.env.MARKET_REGION;
      process.env.MARKET_REGION = 'global';
      try {
        await api().get('/api/v1/admin/catalog-reviews').expect(404);
      } finally {
        if (previous === undefined) delete process.env.MARKET_REGION;
        else process.env.MARKET_REGION = previous;
      }
    });

    it('非管理员被拒绝；空姓名不能把条目标成已通过', async () => {
      me = 'member-1';
      await api().get('/api/v1/admin/catalog-reviews').expect(403);
      me = 'owner-1';
      const denied = await api().post('/api/v1/admin/catalog-reviews/skill/topic-selection').send({ reviewer_name: '   ', decision: '通过' });
      expect(denied.status).toBe(400);
      expect(JSON.stringify(denied.body)).toContain('请填写真实复核人姓名');
      const list = await api().get('/api/v1/admin/catalog-reviews').expect(200);
      expect(list.body.data.counts).toEqual({ skills: 21, rules: 13, pending: 34, approved: 0, changes_requested: 0 });
    });

    it('管理员可以提交通过，其余条目仍是待审核', async () => {
      const saved = await api().patch('/api/v1/admin/catalog-reviews/rule/cf-rule-001').send({ reviewer_name: '表单提交的姓名', decision: '通过', note: '已打开原文' });
      expect(saved.status).toBe(200);
      expect(saved.body.data).toMatchObject({ id: 'cf-rule-001', status_label: '已通过', reviewer_name: '表单提交的姓名' });
      const list = await api().get('/api/v1/admin/catalog-reviews').expect(200);
      expect(list.body.data.counts.approved).toBe(1);
      expect(list.body.data.counts.pending).toBe(33);
      expect(list.body.data.rules.find((item: { id: string }) => item.id === 'cf-rule-013').status_label).toBe('待审核');
    });
  });
});
