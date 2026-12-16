import { chinaDaysApart } from '../../common/china-period';
import { nextStep, bindingHint, TodaySignals } from './today';
import { buildTeamHome, suggestionsForProfile } from './suggestions';

const base: TodaySignals = { accounts: 0, platforms: [], content_7d: 0, drafts: 0, pending_review: 0, approved_unpublished: 0, published_7d: 0, failed_7d: 0, scheduled_upcoming: 0, materials: 0, active_goals: 0 };
const profile = { industry: '咖啡', jobRole: '店主', growthStage: '起步', province: '云南' };

describe('第3轮：首页个性化随天数、历史变化，绑定提示降级', () => {
  it('授权不可用时不把「先绑定一个发布账号」放主卡片，改为小提示', () => {
    const step = nextStep(base, 'zh', true, { bindingAvailable: false });
    expect(step.id).not.toBe('connect_account');
    expect(step.title).not.toContain('绑定');
    expect(bindingHint(base, 'zh', false)?.title).toContain('手动发布');
    expect(nextStep(base, 'zh', true).id).toBe('connect_account');
  });
  it('有待审核内容时主卡片随用户操作变化', () => {
    expect(nextStep({ ...base, content_7d: 1, pending_review: 1 }, 'zh', true, { bindingAvailable: false }).id).toBe('review_content');
  });
  it('7 天里每天的今日角度都不同', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
    const titles = days.map((day) => suggestionsForProfile(profile, { day, platforms: [], published7d: 0, bindingAvailable: false }).find((s) => s.id.startsWith('daily:'))!.title);
    expect(new Set(titles).size).toBe(7);
    expect(titles[0]).toContain('咖啡');
  });
  it('接着写按北京时间整天计算，不会把同一天四舍五入成昨天', () => {
    const now = new Date('2026-12-14T17:30:00.000Z');
    expect(chinaDaysApart(now, new Date('2026-12-14T16:30:00.000Z'))).toBe(0);
    expect(chinaDaysApart(now, new Date('2026-12-13T16:30:00.000Z'))).toBe(1);
  });
  it('有历史内容时给续写卡片，离开 3 天以上提示回访', () => {
    const list = suggestionsForProfile(profile, { day: '2026-12-18', lastContent: { title: '云南小粒咖啡怎么冲', daysAgo: 4 }, bindingAvailable: false });
    const c = list.find((s) => s.id === 'continue')!;
    expect(c.title).toContain('云南小粒咖啡怎么冲');
    expect(c.reason).toContain('离开几天');
  });
  it('三个问题里的平台会单独说明依据，不写进常用词', () => {
    const list = suggestionsForProfile(profile, { chosenPlatforms: '小红书、公众号', bindingAvailable: false });
    const card = list.find((item) => item.id === 'chosen-platforms');
    expect(card?.title).toContain('依据你填写的平台');
    expect(card?.reason).toContain('不是已经绑定的账号');
  });
  it('同一资料在不同套餐下选题依据不同，人设单独成条', () => {
    const free = suggestionsForProfile(profile, { plan: 'free', bindingAvailable: false });
    const team = suggestionsForProfile(profile, { plan: 'team', personaAudience: '到店客人', personaTone: '更口语', bindingAvailable: false });
    expect(free[0].reason).toContain('免费版');
    expect(team[0].reason).toContain('团队版');
    expect(free[0].reason).not.toBe(team[0].reason);
    expect(team.find((item) => item.id === 'persona')?.title).toContain('到店客人');
  });
  it('团队首页同时列出待审核、成员和最近操作', () => {
    const view = buildTeamHome({
      pendingCount: 2,
      pending: [{ id: 'c1', title: '新品试喝' }, { id: 'c2', title: '周末营业时间' }],
      members: [{ name: '店主甲', role: 'owner' }, { name: '店员乙', role: 'editor' }],
      activity: [{ id: 'a1', action: 'submit', user_name: '店员乙' }],
    });
    expect(view.pending_review).toBe(2);
    expect(view.pending.map((item) => item.title)).toEqual(['新品试喝', '周末营业时间']);
    expect(view.members.map((item) => item.role)).toEqual(['所有者', '编辑']);
    expect(view.activity[0].text).toBe('店员乙 提交了审核');
  });
  it('首条仍是按注册资料的选题；不出现热点或数据承诺', () => {
    const list = suggestionsForProfile(profile, { day: '2026-12-14', bindingAvailable: false });
    expect(list[0].id).toBe('profile');
    expect(JSON.stringify(list)).not.toMatch(/热搜|趋势|爆款|涨粉/);
  });
});
