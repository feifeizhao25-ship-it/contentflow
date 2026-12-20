/**
 * 第一批界面：合规徽标、体验周匿名、平台示意预览。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-p0-batch1.mjs
 *
 * 全仓具名演示人物处理结果（2026-12-14）：
 * - runtime/web-cn 体验周页：林晓、陈峰、周宁、唐悦、何川改为用户 A–E，页面保留「演示数据」。
 * - runtime/web-cn 测试夹具里的「林晓」改为「测试用户」，避免截图被当成真实用户。
 * - runtime/api 单测与 Swagger 示例里的「张三」是审核人参数或接口示例，不出现在国内网页，本批不改断言。
 * - runtime/web-int 与 apps 下的历史演示页有「小明」。国际版行为不改；apps 不在本批发布范围。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { foldPreview, previewHashtags, previewPlatform, PREVIEW_DISCLAIMER, PREVIEW_PLATFORMS } from '../src/components/preview/platform-preview-model.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('P0 batch 1 surface tests');

check('创作、发布、内容页使用一行徽标，抽屉可键盘聚焦并带 aria', () => {
  const notice = read('src/components/compliance/ComplianceReviewNotice.tsx');
  assert.match(notice, /规则资料：待人工复核/);
  assert.match(notice, /合规规则资料需要人工复核/);
  assert.match(notice, /needsReview/);
  assert.match(notice, /sessionStorage/);
  assert.match(notice, /aria-expanded/);
  assert.match(notice, /aria-label="规则资料清单"/);
  assert.match(notice, /<button/);
  assert.match(notice, /stale/);
  assert.match(notice, /highRisk/);
  for (const file of ['src/app/(main)/studio/page.tsx', 'src/app/(main)/publish/page.tsx', 'src/app/(main)/contents/page.tsx']) {
    assert.match(read(file), /<ComplianceReviewNotice\b/);
  }
});

check('体验周不再出现具名人物，并保留演示数据标注', () => {
  const page = read('src/app/(main)/experience-week/page.tsx');
  for (const name of ['用户 A', '用户 B', '用户 C', '用户 D', '用户 E', '演示数据']) assert.match(page, new RegExp(name));
  for (const name of ['林晓', '陈峰', '周宁', '唐悦', '何川']) assert.doesNotMatch(page, new RegExp(name));
  const srcRoot = path.join(ROOT, 'src');
  const banned = ['林晓', '陈峰', '周宁', '唐悦', '何川'];
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx|ts|mjs)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        for (const name of banned) if (text.includes(name)) hits.push(`${path.relative(ROOT, full)}:${name}`);
      }
    }
  };
  walk(srcRoot);
  assert.deepEqual(hits, []);
});

check('七个平台都有示意预览，超长正文可折叠，不补造话题', () => {
  assert.deepEqual(PREVIEW_PLATFORMS.map((item) => item.name), ['小红书', '公众号', '微博', '抖音', '视频号', 'B站', '知乎', '头条号', '百家号']);
  const long = '甲'.repeat(200);
  const folded = foldPreview(long, previewPlatform('xhs').foldAt);
  assert.equal(folded.folded, true);
  assert.equal(folded.preview.length, previewPlatform('xhs').foldAt);
  assert.equal(foldPreview('短句', 80).folded, false);
  assert.deepEqual(previewHashtags('正文 #已有话题'), ['#已有话题']);
  assert.deepEqual(previewHashtags('没有任何话题'), []);
  const card = read('src/components/preview/PlatformPreview.tsx');
  const model = read('src/components/preview/platform-preview-model.ts');
  assert.match(model, new RegExp(PREVIEW_DISCLAIMER));
  assert.match(card, /PREVIEW_DISCLAIMER/);
  assert.match(card, /展开/);
  assert.match(card, /暂无封面/);
  assert.doesNotMatch(card, /#AI创作|#分发侠|#效率工具/);
  assert.match(read('src/app/(main)/studio/page.tsx'), /PlatformPreviewBoard/);
  assert.match(read('src/components/compliance/ComplianceResultView.tsx'), /依据状态：待审核/);
  assert.doesNotMatch(read('src/components/compliance/ComplianceResultView.tsx'), /已核验/);
  assert.match(read('src/components/compliance/ComplianceResultView.tsx'), /\/ai\/compliance\/apply-fix/);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log('P0 batch 1 surface tests passed');
