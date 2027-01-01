/**
 * 国内版界面走查。需要本机 API（AI_LOCAL_STUB=1）和 web-cn 已启动。
 * 截图目录：/opt/cursor/artifacts/ui-test
 *
 *   E2E_HOT_MODE=empty  热点显示「尚未接入」（不要配置 HOT_PROVIDER_URL）
 *   E2E_HOT_MODE=data   热点显示本地样例（HOT_PROVIDER_URL 指向 e2e/hot-mock.mjs）
 *   CF_UI_PG_DSN        本机测试库，用于把套餐改到即将到期、以及把额度改到用尽
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

const OUT = '/opt/cursor/artifacts/ui-test';
const PASSWORD = 'UiTest-2026';

type StepResult = { name: string; ok: boolean; detail?: string };

async function checkPlatform(dialog: Locator, name: string) {
  const box = dialog.getByRole('checkbox', { name, exact: true });
  await expect(box).toBeVisible();
  await expect(box).toBeEnabled();
  await box.check();
  await expect(box).toBeChecked();
}

function shotDir() {
  fs.mkdirSync(OUT, { recursive: true });
}

async function shot(page: Page, info: TestInfo, name: string) {
  shotDir();
  const file = `${info.project.name}-${name}.png`;
  await page.screenshot({ path: `${OUT}/${file}`, fullPage: true });
  return file;
}

function psql(sql: string) {
  const dsn = process.env.CF_UI_PG_DSN;
  if (!dsn) throw new Error('缺少 CF_UI_PG_DSN');
  execFileSync('psql', [dsn, '-v', 'ON_ERROR_STOP=1', '-c', sql], { stdio: 'pipe' });
}

async function tenantId(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/auth/profile');
  const body = await response.json();
  const id = body?.data?.user?.tenant?.id || body?.user?.tenant?.id;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('没有读到工作区编号');
  return id;
}

async function openNav(page: Page) {
  const width = page.viewportSize()?.width ?? 1440;
  if (width >= 768) return;
  // 侧栏第一次渲染按桌面算，量完窗口宽度才变成抽屉。先等「打开导航菜单」出现再点。
  const toggle = page.getByRole('button', { name: '打开导航菜单' });
  await toggle.waitFor({ state: 'visible' });
  await toggle.click();
}

async function gotoApp(page: Page, path: string, linkName: string) {
  await openPage(page, path);
  if (page.url().includes(path)) return;
  await openNav(page);
  const more = page.getByText('更多', { exact: true });
  if (await more.first().isVisible().catch(() => false)) await more.first().click();
  await page.getByRole('link', { name: linkName }).click();
}

async function activePane(page: Page) {
  return page.locator('.ant-tabs-tabpane-active');
}

/** 水合完成前的第一次点击可能被丢掉。点到目标输入框出现为止。 */
async function selectTab(page: Page, name: string, placeholder: string) {
  const tab = page.getByRole('tab', { name });
  const field = page.locator('.ant-tabs-tabpane-active').getByPlaceholder(placeholder, { exact: true });
  await expect(tab).toBeVisible();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await tab.click();
    try {
      await field.waitFor({ state: 'visible', timeout: 3_000 });
      return;
    } catch {
      // 再点一次。
    }
  }
  await field.waitFor({ state: 'visible' });
}

/** 等 React 水合完再点。水合前的点击会被服务端初稿替换掉，选项卡看起来点了却没有切过去。 */
async function openPage(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => Object.keys(document.body).some((key) => key.startsWith('__reactFiber')),
    undefined,
    { timeout: 20_000 },
  );
}

async function submitDraft(page: Page, title: string, body: string) {
  await openPage(page, '/contents');
  await page.getByRole('button', { name: '新建内容' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('标题').fill(title);
  await dialog.getByLabel('正文').fill(body);
  await dialog.getByRole('button', { name: /^保\s*存$/ }).click();
  await expect(dialog).toBeHidden();
  await page.getByPlaceholder('搜索标题或正文').fill(title);
  await page.getByPlaceholder('搜索标题或正文').press('Enter');
  // 手机卡片和桌面表格都在页面里，另一套用 CSS 藏着。只认当前看得到的标题。
  await expect(page.getByText(title, { exact: true }).locator('visible=true').first()).toBeVisible();
  await page.getByRole('button', { name: '提交审核' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '提交审核' }).click();
  await expect(page.getByRole('button', { name: '确认可发布' })).toBeVisible();
}

async function contentIdByTitle(page: Page, title: string): Promise<string> {
  const response = await page.request.get(`/api/v1/contents?pageSize=100&keyword=${encodeURIComponent(title)}`);
  const body = await response.json();
  const rows = body?.data?.contents ?? body?.contents ?? [];
  const row = rows.find((item: { title?: string; id?: string }) => item.title === title);
  if (!row?.id) throw new Error(`没有找到《${title}》`);
  return row.id;
}

/** 拦截用语不能自行确认：按钮保持禁用，接口同样拒绝。 */
async function expectSelfConfirmBlocked(page: Page, title: string) {
  await page.getByRole('button', { name: '确认可发布' }).click();
  const confirm = page.getByRole('dialog');
  await confirm.getByRole('checkbox', { name: /我已自行检查/ }).check();
  await expect(confirm.getByText('拦截项')).toBeVisible();
  await expect(confirm.getByRole('button', { name: '确认可以发布' })).toBeDisabled();
  const id = await contentIdByTitle(page, title);
  const denied = await page.request.post(`/api/v1/contents/${id}/self-confirm`, { data: { confirm: true } });
  expect(denied.ok()).toBe(false);
  expect(denied.status()).toBeGreaterThanOrEqual(400);
  await confirm.getByRole('button', { name: '取消' }).click();
  await expect(confirm).toBeHidden();
}

async function createApproved(page: Page, title: string, body: string) {
  await submitDraft(page, title, body);
  await page.getByRole('button', { name: '确认可发布' }).click();
  const confirm = page.getByRole('dialog');
  await confirm.getByRole('checkbox', { name: /我已自行检查/ }).check();
  const allow = confirm.getByRole('button', { name: '确认可以发布' });
  await expect(allow).toBeEnabled();
  await allow.click();
  await expect(page.getByRole('button', { name: /^发\s*布$/ })).toBeVisible();
}

test('国内版主要流程', async ({ page }, info) => {
  test.setTimeout(360_000);
  const results: StepResult[] = [];
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`);
  });

  const run = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      results.push({ name, ok: false, detail });
      await shot(page, info, `fail-${name}`).catch(() => undefined);
    }
  };

  const email = `ui-${info.project.name}-${Date.now()}@example.com`;

  await run('home-pricing', async () => {
    await openPage(page, '/');
    await page.locator('#plans').scrollIntoViewIfNeeded();
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: '创作者', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '专业版' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '团队版' })).toBeVisible();
    await expect(page.getByRole('button', { name: '月付' })).toBeVisible();
    await expect(page.getByRole('button', { name: '年付' })).toBeVisible();
    await expect(page.getByText('即将上线').first()).toBeVisible();
    await shot(page, info, 'home-plans');
    await openPage(page, '/pricing');
    await expect(page).toHaveURL(/\/pricing/);
    await expect(page.getByRole('heading', { name: '创作者', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '专业版' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '团队版' })).toBeVisible();
    await expect(page.getByText('送 2 个月').first()).toBeVisible();
    await expect(page.getByText('即将上线').first()).toBeVisible();
    await shot(page, info, 'pricing');
  });

  await run('login-error', async () => {
    await openPage(page, '/login');
    await selectTab(page, '邮箱密码登录', '邮箱地址');
    const pane = await activePane(page);
    await pane.getByPlaceholder('邮箱地址').fill('nobody@example.com');
    await pane.getByPlaceholder('密码').fill('wrong-pass');
    await pane.getByRole('button', { name: /^登\s*录$/ }).click();
    await expect(page.getByRole('alert').filter({ hasText: '邮箱或密码错误' }).first()).toBeVisible();
    await shot(page, info, 'login-error');
  });

  await run('register', async () => {
    await openPage(page, '/register');
    await selectTab(page, '邮箱注册', '姓名');
    const pane = await activePane(page);
    await pane.getByPlaceholder('姓名', { exact: true }).fill('界面测试');
    await pane.getByPlaceholder('邮箱地址', { exact: true }).fill(email);
    await pane.getByPlaceholder('团队/公司名称', { exact: true }).fill('界面测试工作室');
    await pane.getByPlaceholder('密码（至少6位）').fill(PASSWORD);
    await pane.getByPlaceholder('确认密码').fill(PASSWORD);
    await pane.getByRole('checkbox', { name: /用户协议/ }).check();
    await pane.getByRole('checkbox', { name: /我已满 18 周岁/ }).check();
    await pane.getByRole('button', { name: /^注\s*册$/ }).click();
    await page.waitForURL('**/studio**');
    await shot(page, info, 'register-studio');
  });

  await run('generate', async () => {
    await page.getByRole('button', { name: /规则资料：待人工复核/ }).click();
    await expect(page.getByText('合规规则资料需要人工复核', { exact: true })).toBeVisible();
    await shot(page, info, 'admin-compliance-banner');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '一键生成多端内容' }).click();
    await expect(page.getByText('请输入主题或一句话灵感')).toBeVisible();
    await shot(page, info, 'generate-empty');
    await page.getByPlaceholder('一句话描述你想做的内容').fill('秋天的读书笔记');
    await page.getByRole('button', { name: '一键生成多端内容' }).click();
    const generated = '本地联调正文：秋天的读书笔记';
    await expect(page.locator('textarea').filter({ hasText: generated })).toBeVisible();
    await expect(page.getByRole('region', { name: '平台示意预览' }).getByText(generated)).toBeVisible();
    await expect(page.getByTestId('compliance-disclaimer')).toContainText('这不是法律意见');
    await expect(page.getByTestId('ai-allowance')).toContainText('预占');
    await expect(page.getByTestId('ai-allowance')).toContainText('已用');
    await shot(page, info, 'generate-success');
  });

  await run('compliance-and-publish', async () => {
    // 免费版每月 5 条。一次发到五个平台就会用完，后面的风险确认发不出去。走查账号把条数放开，免费版本身的上限不动。
    const id = await tenantId(page);
    psql(`UPDATE "Tenant" SET limits = jsonb_set(COALESCE(limits::jsonb, '{}'::jsonb), '{max_publishes_monthly}', '50') WHERE id = '${id}'`);
    await createApproved(page, '秋天读书', '秋天读完一本书，记下三件还想再看的事。');
    await page.getByRole('button', { name: /^发\s*布$/ }).click();
    let dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('compliance-result')).toHaveAttribute('data-level', 'clear');
    await expect(dialog.getByTestId('compliance-disclaimer')).toContainText('这不是法律意见');
    await shot(page, info, 'compliance-clear');
    for (const name of ['视频号', '抖音', 'B站', '微博']) {
      await checkPlatform(dialog, name);
    }
    await dialog.getByRole('button', { name: '创建人工发布任务' }).click();
    await page.waitForURL('**/publish**');
    for (const name of ['小红书', '抖音', 'B站', '视频号', '微博']) {
      await expect(page.getByText(name).first()).toBeVisible();
    }
    await shot(page, info, 'manual-publish-five');
    await page.getByRole('button', { name: '复制素材包' }).first().click();
    await page.getByRole('button', { name: '我已手动发布' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: '确认已发布' }).click();
    await expect(page.getByText('已人工发布').first()).toBeVisible();
    await shot(page, info, 'manual-publish-confirmed');

    await submitDraft(page, '绝对化用语', '这款产品是国家级最佳选择。');
    await expectSelfConfirmBlocked(page, '绝对化用语');
    psql(`UPDATE "Content" SET status = 'approved' WHERE tenant_id = '${id}' AND title = '绝对化用语'`);
    await openPage(page, '/contents');
    await page.getByPlaceholder('搜索标题或正文').fill('绝对化用语');
    await page.getByPlaceholder('搜索标题或正文').press('Enter');
    const blockedRow = page.getByRole('row').filter({ hasText: '绝对化用语' });
    await expect(blockedRow).toBeVisible();
    await blockedRow.getByRole('button', { name: /^发\s*布$/ }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('compliance-result')).toHaveAttribute('data-level', 'violation');
    await expect(dialog.getByTestId('compliance-disclaimer')).toContainText('这不是法律意见');
    await expect(dialog.getByRole('button', { name: '创建人工发布任务' })).toBeDisabled();
    await shot(page, info, 'compliance-blocked');
    await dialog.getByRole('button', { name: /^取\s*消$/ }).click();

    await createApproved(page, '站外引导', '想要资料请加微信领资料。');
    await page.getByRole('button', { name: /^发\s*布$/ }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('compliance-result')).toHaveAttribute('data-level', 'risk');
    await expect(dialog.getByTestId('compliance-disclaimer')).toContainText('这不是法律意见');
    await expect(dialog.getByRole('button', { name: '创建人工发布任务' })).toBeDisabled();
    await shot(page, info, 'compliance-risk');
    await dialog.getByRole('checkbox', { name: '我已自行核对以上风险' }).check();
    await expect(dialog.getByRole('button', { name: '创建人工发布任务' })).toBeEnabled();
    await dialog.getByRole('button', { name: '创建人工发布任务' }).click();
    await page.waitForURL('**/publish**');
    await shot(page, info, 'compliance-risk-acked');
  });

  await run('hot-list', async () => {
    await openPage(page, '/hot');
    if (process.env.E2E_HOT_MODE === 'empty') {
      await expect(page.getByText('尚未接入')).toBeVisible();
      await shot(page, info, 'hot-empty');
      return;
    }
    await expect(page.getByText('秋天的读书笔记怎么写')).toBeVisible();
    await expect(page.getByText(/来源 本地热点样例/)).toBeVisible();
    await expect(page.getByText(/截至 2026-10-23/)).toBeVisible();
    await shot(page, info, 'hot-list');
  });

  await run('team-invite', async () => {
    await gotoApp(page, '/team', '团队协作');
    await expect(page.getByRole('button', { name: '邀请成员' })).toBeEnabled();
    await expect(page.getByText('只有所有者可以邀请')).toBeVisible();
    await shot(page, info, 'team-invite-disabled');
  });

  await run('webhook-and-renewal', async () => {
    await gotoApp(page, '/settings/developer', '页面不存在');
    await expect(page.getByText('暂未开放').or(page.getByRole('heading', { name: '页面不存在' }))).toBeVisible();
    await shot(page, info, 'developer-closed');

    const id = await tenantId(page);
    psql(`UPDATE "Tenant" SET plan = 'enterprise', plan_expires_at = NOW() + INTERVAL '3 days' WHERE id = '${id}'`);
    await openPage(page, '/studio');
    await openNav(page);
    await expect(page.getByText('不会自动扣款')).toBeVisible();
    await shot(page, info, 'renewal-notice');

    await gotoApp(page, '/settings/developer', '页面不存在');
    await expect(page.getByRole('heading', { name: '页面不存在' })).toBeVisible();
    await expect(page.getByTestId('webhook-form')).toHaveCount(0);
  });

  await run('quota-exhausted', async () => {
    const id = await tenantId(page);
    psql(`UPDATE "Tenant" SET plan = 'free', plan_expires_at = NULL, limits = jsonb_set(COALESCE(limits::jsonb, '{}'::jsonb) - 'cnProTrial', '{max_ai_tokens_monthly}', '1') WHERE id = '${id}'`);
    await openPage(page, '/studio');
    await expect(page.getByTestId('ai-allowance')).toContainText('已用完');
    await shot(page, info, 'quota-exhausted');
  });

  await run('payment-not-configured', async () => {
    await openPage(page, '/pricing');
    await page.locator('h3', { hasText: '专业版' }).locator('xpath=ancestor::div[contains(@class,"flex-col")][1]').getByRole('button', { name: '立即开通' }).click();
    await page.getByRole('button', { name: '确认并支付' }).click();
    await expect(page.getByRole('alert').filter({ hasText: '尚未配置' })).toBeVisible();
    await shot(page, info, 'payment-unavailable');
  });

  shotDir();
  fs.writeFileSync(`${OUT}/results-${info.project.name}.json`, JSON.stringify({ results, consoleErrors, failedRequests }, null, 2));
  const failed = results.filter((item) => !item.ok);
  expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
});
