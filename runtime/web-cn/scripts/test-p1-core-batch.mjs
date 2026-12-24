/**
 * 国内版第二批 P1：封面金句图、热点授权框架、人工确认发布。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-p1-core-batch.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHotTopics } from '../src/lib/page-data.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('国内版第二批核心升级界面测试');

check('创作页按平台尺寸生成封面和金句轮播，并要求人工智能生成标注', () => {
  const studio = read('src/app/(main)/studio/page.tsx');
  const panel = read('src/components/ai-create/CoverQuotePanel.tsx');
  assert.match(studio, /CoverQuotePanel/);
  assert.match(panel, /\/ai\/generate-images/);
  assert.match(panel, /\/ai\/generate\/carousel/);
  assert.match(panel, /公众号 2.35:1/);
  assert.match(panel, /小红书 3:4/);
  assert.match(panel, /抖音 9:16/);
  assert.match(panel, /B站 16:9/);
  assert.match(panel, /AI 生成/);
  assert.match(panel, /本地排版/);
  assert.doesNotMatch(panel, /placeholder\.com|via\.placeholder|假图片/);
  assert.doesNotMatch(studio, /未填写标题/);
});

check('热点页展示待签约空态、来源和抓取时间，并提供手动录入闭环', () => {
  const page = read('src/app/(main)/hot/page.tsx');
  const inbox = read('src/components/hot/TopicInbox.tsx');
  assert.match(page, /待签约接入授权热点源/);
  assert.match(page, /来源平台\/机构/);
  assert.match(page, /抓取时间/);
  assert.match(page, /native=1/);
  assert.match(inbox, /手动录入热点或行业选题/);
  assert.match(inbox, /一键进入去 AI 味创作/);
  const empty = parseHotTopics({ available: false, topics: [], message: '待签约接入授权热点源' });
  assert.deepEqual(empty.topics, []);
  assert.equal(empty.notice, '待签约接入授权热点源');
});

check('人工确认发布打通体检报告、标识确认、复制和回填链接', () => {
  const list = read('src/components/publish/PublishTaskList.tsx');
  assert.match(list, /\/publish\/pre-publish-report/);
  assert.match(list, /已确认发布/);
  assert.match(list, /AI 生成/);
  assert.match(list, /复制平台适配文案/);
  assert.match(list, /作品链接/);
  assert.match(list, /不会自动外发/);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log('国内版第二批核心升级界面测试通过');
