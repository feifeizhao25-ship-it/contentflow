/**
 * 多端燕浏览器助手 2.0：六平台适配、分块传输、本页指标采集。
 *   node scripts/test-v2.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const adapters = require(path.join(ROOT, 'lib/adapters.js'));
const transfer = require(path.join(ROOT, 'lib/media-transfer.js'));
const metrics = require(path.join(ROOT, 'lib/metrics.js'));
const fillApi = require(path.join(ROOT, 'lib/fill.js'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('Browser helper v2 tests');

check('清单升级为 2.0，名称是多端燕浏览器助手', () => {
  assert.equal(manifest.version, '2.0.0');
  assert.equal(manifest.name, '多端燕浏览器助手');
  assert.match(manifest.description, /多端燕|本地填入|亲自点击/);
  assert.equal((manifest.permissions || []).includes('cookies'), false);
});

check('六大核心平台都能匹配发布页，并带标题正文话题和上传选择器', () => {
  const pages = [
    ['https://creator.xiaohongshu.com/publish/publish', 'xhs'],
    ['https://creator.douyin.com/creator-micro/content/upload', 'douyin'],
    ['https://channels.weixin.qq.com/platform/post/create', 'weixin'],
    ['https://mp.toutiao.com/profile_v4/graphic/publish', 'toutiao'],
    ['https://zhuanlan.zhihu.com/write', 'zhihu'],
    ['https://member.bilibili.com/platform/upload/video/frame', 'bilibili'],
  ];
  for (const [url, id] of pages) {
    const adapter = adapters.adapterFor(url);
    assert.equal(adapter.id, id);
    assert.ok(adapter.title.length >= 2);
    assert.ok(adapter.body.length >= 2);
    assert.ok(adapter.tags.length >= 1);
    assert.ok(adapter.cover.length && adapter.video.length);
    assert.equal(adapters.isPublishPage(url), true);
  }
  assert.deepEqual(adapters.CORE_PLATFORM_IDS, ['xhs', 'douyin', 'weixin', 'toutiao', 'zhihu', 'bilibili']);
});

check('创作者数据页能识别，且不会当成发布页', () => {
  assert.equal(adapters.isAnalyticsPage('https://creator.douyin.com/creator-micro/data/stats'), true);
  assert.equal(adapters.isPublishPage('https://creator.douyin.com/creator-micro/data/stats'), false);
  assert.equal(adapters.isAnalyticsPage('https://member.bilibili.com/platform/data/up'), true);
});

check('分块传输按 512KB 切片，超过 48MB 判定超限', () => {
  assert.equal(transfer.CHUNK_BYTES, 512 * 1024);
  assert.equal(transfer.chunkCount(512 * 1024 + 1), 2);
  assert.deepEqual(transfer.sliceRange(1000, 1, 400), { start: 400, end: 800, length: 400 });
  assert.equal(transfer.overLimit(48 * 1024 * 1024 + 1), true);
  assert.equal(transfer.overLimit(1024), false);
});

check('本页可见指标能解析万和普通数字，并生成标准表格', () => {
  const doc = { body: { innerText: '播放量 1.2万 点赞 320 评论 18 收藏 44 分享 6 净增粉丝 9' } };
  const collected = metrics.collectFromDocument(doc, 'https://creator.douyin.com/creator-micro/data/stats');
  assert.equal(collected.ok, true);
  assert.equal(collected.metrics.views, 12000);
  assert.equal(collected.metrics.likes, 320);
  assert.equal(collected.metrics.followers, 9);
  const csv = metrics.toCsvRow('task-1', 'https://example.com/note', collected.metrics);
  assert.match(csv, /任务编号,作品链接,阅读或播放/);
  assert.match(csv, /task-1/);
});

check('填单状态回执包含定位、填标题、填正文和待人工确认发布', () => {
  const steps = fillApi.stepReceipts({
    located: true,
    platformName: '小红书',
    titleFilled: true,
    bodyFilled: true,
    tagsFilled: true,
  });
  assert.deepEqual(steps.slice(0, 3), ['已定位页面（小红书）', '已填标题', '已填正文']);
  assert.equal(steps.at(-1), '待人工确认发布');
});

check('源码不读取平台 Cookie，也不请求平台内部发布接口', () => {
  const files = ['background.js', 'content.js', 'popup.js', 'lib/fill.js', 'lib/metrics.js', 'bridge.js'];
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.doesNotMatch(text, /document\.cookie|chrome\.cookies/);
    assert.doesNotMatch(text, /\/web_api\/sns\/v|\/aweme\/v1\/web\/commit|\/x\/vu\/web\/add/);
  }
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All browser helper v2 tests passed');
