import { classifyInboxIntent } from './inbox-intent';
import { parseInboxCsv, parseInboxJson, inboxCsvTemplate } from './inbox-import';
import { buildInboxReplyDraft } from './inbox-reply';
import { InboxService } from './inbox.service';
import { INBOX_AUTO_SEND_REFUSAL } from './inbox.constants';

describe('收件箱意向分级', () => {
  it('按正文分成高意向、负面、垃圾和普通互动', () => {
    expect(classifyInboxIntent('想了解课程费用，怎么报名')).toBe('high_intent');
    expect(classifyInboxIntent('这是骗子，我要投诉退款')).toBe('negative');
    expect(classifyInboxIntent('加微信免费领取资料')).toBe('spam');
    expect(classifyInboxIntent('写得很清楚，收藏了')).toBe('normal');
  });
});

describe('收件箱批量导入校验', () => {
  it('拒绝缺少表头或平台不支持的表格', () => {
    expect(parseInboxCsv('作者,正文\n甲,你好').failed[0].reason).toMatch(/表头/);
    const bad = parseInboxCsv('平台,类型,正文\n微博,评论,你好');
    expect(bad.items).toHaveLength(0);
    expect(bad.failed[0].reason).toMatch(/平台/);
  });

  it('接受中文平台和类型，并自动分级', () => {
    const parsed = parseInboxCsv('平台,类型,作者,正文,发生时间\n小红书,私信,林同学,怎么买这套课,2026-12-01 10:00');
    expect(parsed.failed).toEqual([]);
    expect(parsed.items[0]).toMatchObject({ platform: 'xhs', kind: 'dm', intent: 'high_intent' });
  });

  it('列表导入拒绝空正文', () => {
    const parsed = parseInboxJson([{ platform: 'douyin', kind: 'comment', body: '' }]);
    expect(parsed.items).toHaveLength(0);
    expect(parsed.failed[0].reason).toMatch(/正文/);
  });

  it('模板含中文表头和一行示例', () => {
    expect(inboxCsvTemplate()).toContain('平台,类型,作者,正文');
    expect(inboxCsvTemplate()).toContain('示例作者');
  });
});

describe('合规回复草稿', () => {
  it('规则草稿带合规提示，且明确不会自动发送', () => {
    const draft = buildInboxReplyDraft({ intent: 'high_intent', kind: 'comment' });
    expect(draft.source).toBe('rule');
    expect(draft.autoSend).toBe(false);
    expect(draft.draft).toMatch(/人工/);
    expect(draft.notices.join('')).toMatch(/不会代发/);
    expect(draft.disclaimer).toMatch(/不是法律意见/);
  });

  it('未通过门禁的人工智能建议会退回规则草稿', () => {
    const draft = buildInboxReplyDraft({ intent: 'normal', kind: 'dm', aiDraft: '这是国家级最佳方案，加微信领取' });
    expect(draft.source).toBe('rule');
    expect(draft.notices.join('')).toMatch(/未通过合规门禁/);
  });
});

describe('收件箱服务', () => {
  function memoryPrisma() {
    const messages: any[] = [];
    const replies: any[] = [];
    return {
      interactionMessage: {
        count: async ({ where }: any) => messages.filter((row) => match(row, where)).length,
        findMany: async ({ where, skip = 0, take = 20 }: any) => messages.filter((row) => match(row, where)).slice(skip, skip + take),
        findFirst: async ({ where }: any) => messages.find((row) => match(row, where)) ?? null,
        create: async ({ data }: any) => {
          if (messages.some((row) => row.tenant_id === data.tenant_id && row.platform === data.platform && row.dedupe_key === data.dedupe_key)) {
            const error: any = new Error('duplicate');
            error.code = 'P2002';
            throw error;
          }
          const row = { id: `m${messages.length + 1}`, created_at: new Date(), updated_at: new Date(), ...data };
          messages.push(row);
          return row;
        },
        update: async ({ where, data }: any) => {
          const row = messages.find((item) => item.id === where.id);
          Object.assign(row, data);
          return row;
        },
      },
      interactionReply: {
        create: async ({ data }: any) => {
          const row = { id: `r${replies.length + 1}`, created_at: new Date(), ...data };
          replies.push(row);
          return row;
        },
        findFirst: async ({ where }: any) => [...replies].reverse().find((row) => row.message_id === where.message_id) ?? null,
        update: async ({ where, data }: any) => {
          const row = replies.find((item) => item.id === where.id);
          Object.assign(row, data);
          return row;
        },
      },
    };
  }

  function match(row: any, where: any) {
    return Object.entries(where || {}).every(([key, value]) => {
      if (value && typeof value === 'object' && 'not' in (value as any)) return row[key] !== (value as any).not;
      return row[key] === value;
    });
  }

  it('没有数据时返回真实空状态，不编造评论', async () => {
    const service = new InboxService(memoryPrisma() as never);
    const list = await service.list('t1', {});
    expect(list.total).toBe(0);
    expect(list.items).toEqual([]);
    expect(list.emptyNotice).toMatch(/不会展示示例评论/);
  });

  it('可按平台、类型、状态和意向筛选', async () => {
    const service = new InboxService(memoryPrisma() as never);
    await service.importPayload('t1', 'u1', {
      items: [
        { platform: 'douyin', kind: 'comment', body: '怎么买', occurredAt: '2026-12-02T00:00:00.000Z' },
        { platform: 'xhs', kind: 'dm', body: '写得真好', occurredAt: '2026-12-03T00:00:00.000Z' },
      ],
    });
    const filtered = await service.list('t1', { platform: 'douyin', kind: 'comment', intent: 'high_intent' });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].platformName).toBe('抖音');
    expect(filtered.items[0].intentLabel).toBe('高意向咨询');
  });

  it('生成草稿后仍拒绝自动发送，人工确认后才标记已回复', async () => {
    const service = new InboxService(memoryPrisma() as never);
    await service.importPayload('t1', 'u1', { items: [{ platform: 'zhihu', kind: 'comment', body: '求合作报价' }] });
    const list = await service.list('t1', {});
    const id = list.items[0].id;
    const draft = await service.replyDraft('t1', 'u1', id, {});
    expect(draft.autoSend).toBe(false);
    expect(draft.sendBlocked).toBe(true);
    expect(() => service.refuseAutoSend()).toThrow(INBOX_AUTO_SEND_REFUSAL);
    const replied = await service.markReplied('t1', 'u1', id);
    expect(replied.status).toBe('replied');
  });
});
