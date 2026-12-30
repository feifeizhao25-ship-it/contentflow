/**
 * 会话隔离、错峰排期、本地文件校验、填单状态机。
 *   npm test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { SessionIsolationEngine, partitionForAccount } = require(path.join(ROOT, 'dist/core/session-isolation.js'));
const { StaggerScheduler } = require(path.join(ROOT, 'dist/core/scheduler.js'));
const { validateLocalMedia, validateMediaBatch, describeLargeVideo, BROWSER_EXTENSION_MEMORY_LIMIT } = require(path.join(ROOT, 'dist/core/file-validation.js'));
const { FillStateMachine } = require(path.join(ROOT, 'dist/core/fill-state-machine.js'));
const { normalizeHandoff } = require(path.join(ROOT, 'dist/core/payload.js'));
const { rejectSecretFields } = require(path.join(ROOT, 'dist/core/compliance.js'));
const adapters = require(path.join(ROOT, 'shared-fill/adapters.js'));

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('Desktop helper tests');

check('每个账号使用 persist:account-<id> 独立分区，切换窗口不共用会话', () => {
  const seen = [];
  const engine = new SessionIsolationEngine((partition) => {
    seen.push(partition);
    return { partition, accountId: partition.replace(/^persist:account-/, '') };
  });
  engine.addAccount({ id: 'shop-a', name: '主号', group: '主号组', platforms: ['xhs'] });
  engine.addAccount({ id: 'shop-b', name: '矩阵号', group: '矩阵组', platforms: ['douyin'] });
  assert.equal(partitionForAccount('shop-a'), 'persist:account-shop-a');
  assert.equal(engine.ensureSession('shop-a').partition, 'persist:account-shop-a');
  assert.equal(engine.ensureSession('shop-b').partition, 'persist:account-shop-b');
  assert.notEqual(engine.ensureSession('shop-a').partition, engine.ensureSession('shop-b').partition);
  const switched = engine.switchAccount('shop-b');
  assert.equal(switched.account.group, '矩阵组');
  assert.deepEqual(engine.accountsByPlatform('xhs').map((item) => item.id), ['shop-a']);
  assert.deepEqual(engine.listGroups().slice().sort(), ['主号组', '矩阵组'].sort());
  assert.equal(seen.includes('persist:account-shop-a'), true);
});

check('账号资料拒绝登录态字段', () => {
  const engine = new SessionIsolationEngine();
  assert.throws(() => engine.addAccount({ id: 'bad', name: '坏账号', cookie: 'a=1' }), /登录信息/);
  assert.throws(() => rejectSecretFields({ session: 'abc' }), /登录信息/);
});

check('同平台多账号按可配置间隔错峰排队', () => {
  let now = 1_000_000;
  const scheduler = new StaggerScheduler({ intervalMinutes: 20, now: () => now });
  const first = scheduler.enqueue({ accountId: 'a1', platform: 'xhs', title: '第一条' });
  const second = scheduler.enqueue({ accountId: 'a2', platform: 'xhs', title: '第二条' });
  const other = scheduler.enqueue({ accountId: 'a3', platform: 'douyin', title: '抖音一条' });
  assert.equal(first.remindAt, 1_000_000);
  assert.equal(second.remindAt, 1_000_000 + 20 * 60 * 1000);
  assert.equal(other.remindAt, 1_000_000);
  now = 1_000_000;
  assert.deepEqual(scheduler.dueReminders().map((item) => item.id).sort(), [first.id, other.id].sort());
  now = 1_000_000 + 20 * 60 * 1000;
  assert.deepEqual(scheduler.dueReminders().map((item) => item.title), ['第二条']);
  scheduler.setIntervalMinutes(10);
  assert.equal(scheduler.getIntervalMinutes(), 10);
});

check('本地文件校验支持大视频和多图，并拒绝会话文件', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ddy-helper-'));
  const video = path.join(dir, 'demo.mp4');
  const image = path.join(dir, 'cover.png');
  fs.writeFileSync(video, 'v');
  fs.writeFileSync(image, 'i');
  const large = validateLocalMedia({ path: video, size: 80 * 1024 * 1024, kind: 'video' });
  assert.equal(large.kind, 'video');
  assert.match(describeLargeVideo(80 * 1024 * 1024), /浏览器助手|本机直接放入/);
  assert.equal(BROWSER_EXTENSION_MEMORY_LIMIT, 48 * 1024 * 1024);
  const batch = validateMediaBatch([
    { path: image, size: 1200, kind: 'cover' },
    { path: video, size: 60 * 1024 * 1024, kind: 'video' },
  ]);
  assert.equal(batch.length, 2);
  assert.throws(() => validateLocalMedia({ path: path.join(dir, 'cookies.sqlite'), size: 10 }), /登录信息|只支持/);
  assert.throws(() => validateMediaBatch([
    { path: video, size: 10, kind: 'video' },
    { path: video, size: 10, kind: 'video' },
  ]), /一个视频/);
});

check('填单状态机必须停在待人工确认，登记已发布不能跳过人工确认', () => {
  const machine = new FillStateMachine();
  machine.advance('locating');
  machine.advance('filling_title');
  machine.advance('filling_body');
  machine.advance('filling_tags');
  machine.advance('uploading_media');
  machine.advance('awaiting_human');
  assert.equal(machine.canPublishRegister(), true);
  assert.equal(machine.receipts().at(-1), '待人工确认发布');
  machine.advance('registered_published');
  assert.equal(machine.getStage(), 'registered_published');
  const again = new FillStateMachine();
  again.advance('locating');
  assert.throws(() => again.advance('registered_published'), /人工确认/);
});

check('交接包规范化后不含登录字段，并复用六大平台适配器', () => {
  const payload = normalizeHandoff({
    origin: 'https://fenfa.ai',
    platform: 'bilibili',
    title: '标题',
    body: '正文',
    hashtags: ['#话题'],
    cover: { url: 'https://cdn.example/cover.png' },
    video: { url: 'https://cdn.example/v.mp4' },
  });
  assert.equal(payload.platform, 'bilibili');
  assert.equal(payload.tags, '#话题');
  assert.throws(() => normalizeHandoff({ title: 'x', cookie: 'a=1' }), /登录信息/);
  assert.deepEqual(adapters.CORE_PLATFORM_IDS, ['xhs', 'douyin', 'weixin', 'toutiao', 'zhihu', 'bilibili']);
  assert.equal(adapters.adapterFor('https://creator.douyin.com/creator-micro/content/upload').id, 'douyin');
});

check('桌面助手源码不读取 Cookie，不调用平台内部发布接口，不代点发布', () => {
  const files = [
    'src/main/index.ts',
    'src/main/page-fill.ts',
    'src/renderer/app.js',
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.doesNotMatch(text, /document\.cookie|session\.cookies|cookies\.get/);
    assert.doesNotMatch(text, /\/web_api\/sns\/v|\/aweme\/v1\/web\/commit|\/x\/vu\/web\/add/);
    assert.doesNotMatch(text, /clickPublish|autoPublish|自动点击发布/);
  }
  const main = fs.readFileSync(path.join(ROOT, 'src/main/index.ts'), 'utf8');
  assert.match(main, /session\.fromPartition/);
  assert.match(main, /persist:account-|partitionForAccount/);
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All desktop helper tests passed');
