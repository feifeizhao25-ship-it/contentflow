/**
 * 第一批可点击走查：合规徽标抽屉、体验周匿名、平台示意预览。
 * 接口用本地夹具，不登录真实账号，不调用模型。
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const shotDir = process.env.P0_SHOT_DIR || '/opt/cursor/artifacts/p0-batch1';

const ok = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ success: true, data }),
});

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'tester@example.com',
  name: '测试用户',
  role: 'owner',
  tenant: { id: '22222222-2222-4222-8222-222222222222', name: '测试工作室', plan: 'pro' },
};

const longBody = `人工智能生成\n${'这是一段用来检查折叠的正文。'.repeat(20)} #已有话题`;

function payload(url: string, method: string) {
  const pathName = new URL(url).pathname.replace(/^\/api\/v1/, '');
  if (pathName.startsWith('/auth/profile') || pathName.startsWith('/users/me')) return ok({ user });
  if (pathName.startsWith('/billing/subscription')) {
    return ok({ plan: 'pro', aiTokens: { limit: 50000, used: 1000, remaining: 49000 } });
  }
  if (pathName.startsWith('/accounts')) return ok([]);
  if (pathName.startsWith('/home/today')) return ok(null);
  if (pathName.startsWith('/ai/compliance-sources/status')) {
    return ok({
      needsReview: true,
      notice: '合规规则资料需要人工复核：平台规则资料超过 30 天未核对。AI 生成仍然可用。',
      userNotice: '今天的合规检查会更保守，发布前需要你自行确认。这不是法律意见。',
      ruleSetVersion: 'cn-content-2026.11.21',
      sources: [
        { name: '广告法摘录', state: 'stale', lastCheckedAt: '2026-01-01T00:00:00.000Z', sourceUrl: 'https://www.gov.cn/zhengce/example', publishedAt: '2018-10-26' },
        { name: '标识办法摘录', state: 'unreviewed', lastCheckedAt: null, sourceUrl: 'https://www.cac.gov.cn/' },
      ],
    });
  }
  if (pathName.startsWith('/ai/generate/article') && method === 'POST') {
    return ok({ content: longBody, visualPrompts: [] });
  }
  if (pathName.startsWith('/ai/generate/titles') && method === 'POST') {
    return ok({ titles: ['秋天的读书笔记'] });
  }
  if (pathName.startsWith('/ai/compliance/check') && method === 'POST') {
    return ok({
      passed: false,
      level: 'violation',
      disclaimer: '这不是法律意见。未发现风险不等于可以发布，发布前请自行核对。',
      hits: [{
        ruleId: 'CN-AD-ART9-3',
        severity: 'block',
        reason: '包含《广告法》第九条明确列举的绝对化用语',
        matchedTerms: ['最佳'],
        source: '《中华人民共和国广告法》第九条第（三）项',
        sourceUrl: 'https://www.gov.cn/zhengce/example',
        sourceRetrievedAt: '2026-08-30',
        basisStatus: '待审核',
      }],
      candidateHits: [],
      notChecked: ['接口没有覆盖的专项审查'],
      rulesChecked: 21,
      suggestions: [{
        id: 'delete-term:CN-AD-ART9-3:最佳',
        ruleId: 'CN-AD-ART9-3',
        kind: 'local',
        action: 'delete-term',
        label: '删去「最佳」',
        matchedText: '最佳',
        risk: 'block',
        clauseName: '《中华人民共和国广告法》第九条第（三）项',
        sourceUrl: 'https://www.gov.cn/zhengce/example',
        checkedAt: '2026-08-30',
        basisStatus: '待审核',
      }],
    });
  }
  if (pathName.startsWith('/ai/compliance/apply-fix') && method === 'POST') {
    return ok({
      text: '人工智能生成\n改写后的正文，没有绝对化用语。',
      chargedTokens: 0,
      record: { written: true, reviewLog: false },
      check: {
        passed: true,
        level: 'clear',
        disclaimer: '这不是法律意见。未发现风险不等于可以发布，发布前请自行核对。',
        hits: [],
        candidateHits: [],
        notChecked: ['接口没有覆盖的专项审查'],
        rulesChecked: 21,
        suggestions: [],
      },
    });
  }
  return ok({});
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(shotDir, { recursive: true });
  const file = path.join(shotDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
}

test('合规徽标、体验周和平台预览', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '截图只在桌面项目保留一份');
  await page.context().addCookies([{ name: 'ff_token', value: 'p0-batch1', url: 'http://127.0.0.1:3000' }]);
  await page.route('**/api/v1/**', (route) => route.fulfill(payload(route.request().url(), route.request().method())));

  await page.goto('/experience-week');
  await expect(page.getByText('用户 A', { exact: true })).toBeVisible();
  await expect(page.getByText('演示数据').first()).toBeVisible();
  await expect(page.getByText('林晓')).toHaveCount(0);
  await shot(page, 'experience-week');

  await page.goto('/studio');
  const badge = page.getByRole('button', { name: /规则资料：待人工复核/ });
  await expect(badge).toBeVisible();
  await badge.focus();
  await expect(badge).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: '规则资料清单' })).toBeVisible();
  await expect(page.getByText('合规规则资料需要人工复核', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '出处' }).first()).toBeVisible();
  await shot(page, 'compliance-drawer');

  await page.getByRole('button', { name: '关闭' }).click();
  await page.getByPlaceholder('一句话描述你想做的内容').fill('秋天的读书笔记');
  await page.getByRole('button', { name: '一键生成多端内容' }).click();
  await expect(page.getByTestId('platform-preview-xhs')).toBeVisible();
  await expect(page.getByText('示意预览，非平台实际渲染').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '展开' }).first()).toBeVisible();
  await expect(page.getByText('依据状态：待审核')).toBeVisible();
  await expect(page.getByText('已核验')).toHaveCount(0);
  await shot(page, 'studio-preview-and-fix');
  await page.getByRole('button', { name: '删去「最佳」' }).click();
  await expect(page.getByText('改写后的正文，没有绝对化用语。').first()).toBeVisible();
  await shot(page, 'studio-after-fix');
});
