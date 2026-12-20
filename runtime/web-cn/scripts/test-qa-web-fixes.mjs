/**
 * 国内网页实测缺陷的前端回归：草稿恢复、Markdown 标题、素材上传、定价文案、封面提示。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-qa-web-fixes.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readableMarkdown } from '../src/lib/plain-markdown.ts';
import { studioDraftKey } from '../src/lib/studio-draft.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); }
  catch (error) { failures++; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('QA web fix tests');

check('Markdown 标题井号在预览中去掉，重复 AI 标识只留一次', () => {
  assert.equal(readableMarkdown('# 冬季久坐肩颈僵？\n正文'), '冬季久坐肩颈僵？\n正文');
  assert.equal(readableMarkdown('【本内容由 AI 生成】\n【本内容由 AI 生成】\n正文').split('【本内容由 AI 生成】').length - 1, 1);
  const historical = '【本内容由 AI 生成】\n冬季久坐肩颈僵？办公室5分钟放松法\n\n【本内容由 AI 生成】\n正文';
  assert.equal(readableMarkdown(historical).split('【本内容由 AI 生成】').length - 1, 1);
  assert.equal(readableMarkdown(historical).startsWith('【本内容由 AI 生成】'), true);
  assert.match(readableMarkdown(historical), /冬季久坐肩颈僵？办公室5分钟放松法/);
});

check('创作页复用已有内容编号，定时发布不再重复新建草稿', () => {
  const studio = read('src/app/(main)/studio/page.tsx');
  assert.match(studio, /linkedContentId/);
  assert.match(studio, /apiClient\.get\(`\/contents\/\$\{contentId\}`\)/);
  assert.match(studio, /scheduledAt: scheduleAt/);
  assert.match(studio, /writeStudioDraft/);
  assert.match(studio, /readStudioDraft/);
  assert.doesNotMatch(studio, /PUBLISH_CHANNEL_NOTICE\}。/);
});

check('素材上传把文件内容交给后端，失败时弹出中文原因', () => {
  const service = read('src/lib/materials-service.ts');
  const page = read('src/app/(main)/materials/page.tsx');
  assert.match(service, /contentBase64/);
  assert.match(page, /message\.error\(safeErrorText\(error, '上传失败'\)\)/);
});

check('没有封面时下载封面给出明确提示', () => {
  assert.match(read('src/components/publish/PublishTaskList.tsx'), /当前内容还没有封面图/);
});

check('定价页创作者和专业版副标题不再重复', () => {
  const pricing = read('src/app/(main)/pricing/page.tsx');
  assert.match(pricing, /给一个人日常发内容/);
  assert.match(pricing, /给需要更高额度和更多账号的个人/);
});

check('草稿键按账号和工作区隔离', () => {
  assert.equal(studioDraftKey('u1', 't1'), 'fenfaxia.studio.draft.u1.t1');
  assert.notEqual(studioDraftKey('u1', 't1'), studioDraftKey('u2', 't1'));
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All QA web fix tests passed');
