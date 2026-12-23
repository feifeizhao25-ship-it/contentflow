/**
 * 国内版第一批王牌升级：去 AI 味重写、发布前体检、数据回流向导。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-p0-ace-batch.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('国内版王牌升级界面测试');

check('创作页提供去 AI 味重写和平台原生语感评分，并保留人工智能生成标识说明', () => {
  const studio = read('src/app/(main)/studio/page.tsx');
  const panel = read('src/components/ai-create/NativeTonePanel.tsx');
  assert.match(studio, /NativeTonePanel/);
  assert.match(panel, /一键去 AI 味重写/);
  assert.match(panel, /查看平台原生语感评分/);
  assert.match(panel, /\/ai\/native-tone\/rewrite/);
  assert.match(panel, /\/ai\/native-tone\/score/);
  assert.match(panel, /人工智能生成标识/);
  assert.doesNotMatch(panel, /绕过平台检测成功|过AI检测/);
});

check('发布前体检报告出现在创作、发布、合规和内容页，文案为纯中文', () => {
  for (const file of [
    'src/app/(main)/studio/page.tsx',
    'src/app/(main)/publish/page.tsx',
    'src/app/(main)/compliance/page.tsx',
    'src/app/(main)/contents/page.tsx',
  ]) {
    assert.match(read(file), /PrePublishReportView/);
  }
  const view = read('src/components/compliance/PrePublishReportView.tsx');
  assert.match(view, /发布前体检报告/);
  assert.match(view, /\/publish\/pre-publish-report/);
  assert.match(view, /人工确认/);
  assert.doesNotMatch(view, /CN-AD-|CN-HR-|CONTENT_COMPLIANCE/);
});

check('数据复盘页有三路径回流向导，空态不编造数字', () => {
  const board = read('src/components/analytics/RoiBoard.tsx');
  const wizard = read('src/components/analytics/DataReturnWizard.tsx');
  assert.match(board, /DataReturnWizard/);
  assert.match(wizard, /数据回流向导/);
  assert.match(wizard, /下载标准表格模板/);
  assert.match(wizard, /\/analytics\/engagement\/csv-template/);
  assert.match(wizard, /\/analytics\/return-guide/);
  assert.match(wizard, /浏览器助手/);
  assert.match(wizard, /公众号/);
  assert.match(wizard, /不会编造看板数字/);
});

check('爆款拆解展示不再露出英文规则编号', () => {
  const pageData = read('src/lib/page-data.ts');
  assert.doesNotMatch(pageData, /规则 \$\{hit\.ruleId\}/);
  assert.match(pageData, /拦截|复核/);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log('国内版王牌升级界面测试通过');
