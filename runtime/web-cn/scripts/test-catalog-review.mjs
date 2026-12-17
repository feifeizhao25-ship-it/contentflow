/**
 * 技能与规则人工审核：前台状态、表单校验，以及页面不预填人名。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-catalog-review.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  filterReviewItems,
  formatReviewDate,
  humanReviewView,
  isWorkspaceAdmin,
  publicReviewCounts,
  reviewSubmitError,
} from '../src/lib/catalog-review.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('catalog review tests');

check('空姓名和未选择结论不能提交，姓名不会被补上', () => {
  assert.equal(reviewSubmitError({ reviewerName: '', decision: '通过' }), '请填写真实复核人姓名');
  assert.equal(reviewSubmitError({ reviewerName: '   ', decision: '通过' }), '请填写真实复核人姓名');
  assert.equal(reviewSubmitError({ reviewerName: '现场填写', decision: '' }), '请选择通过或退回修改');
  assert.equal(reviewSubmitError({ reviewerName: '现场填写', decision: '通过' }), null);
  assert.equal(reviewSubmitError({ reviewerName: '现场填写', decision: '退回修改' }), null);
});

check('筛选按技能或规则，以及待审核、已通过、需修改', () => {
  const items = [
    { kind: 'skill', status_label: '待审核', id: 'a' },
    { kind: 'skill', status_label: '已通过', id: 'b' },
    { kind: 'rule', status_label: '需修改', id: 'c' },
    { kind: 'rule', status_label: '待审核', id: 'd' },
  ];
  assert.deepEqual(filterReviewItems(items, 'skill', '全部').map((item) => item.id), ['a', 'b']);
  assert.deepEqual(filterReviewItems(items, 'rule', '待审核').map((item) => item.id), ['d']);
  assert.deepEqual(filterReviewItems(items, 'rule', '需修改').map((item) => item.id), ['c']);
  assert.deepEqual(filterReviewItems(items, 'skill', '已通过').map((item) => item.id), ['b']);
});

check('没有人工通过记录时前台仍是待审核；通过才带复核日期', () => {
  assert.deepEqual(humanReviewView({}), { label: '待审核', date: null });
  assert.deepEqual(humanReviewView({ human_review_status: '需修改', human_reviewed_at: '2026-12-17T01:00:00.000Z' }), { label: '待审核', date: null });
  assert.deepEqual(humanReviewView({ human_review_status: '已通过人工审核', human_reviewed_at: null }), { label: '待审核', date: null });
  assert.deepEqual(
    humanReviewView({ human_review_status: '已通过人工审核', human_reviewed_at: '2026-12-17T01:00:00.000Z' }),
    { label: '已通过人工审核', date: '2026-12-17T01:00:00.000Z' },
  );
  assert.match(formatReviewDate('2026-12-17T01:00:00.000Z'), /2026年12月17日/);
  assert.match(formatReviewDate('2026-12-17T01:00:00.000Z'), /北京时间/);
  assert.equal(formatReviewDate(null), '');
  assert.deepEqual(publicReviewCounts({ total: 13, approved: 0 }), { pending: 13, approved: 0 });
  assert.deepEqual(publicReviewCounts({ total: 13, approved: 2 }), { pending: 11, approved: 2 });
});

check('只有工作区所有者和管理员能看到入口', () => {
  assert.equal(isWorkspaceAdmin('owner'), true);
  assert.equal(isWorkspaceAdmin('admin'), true);
  assert.equal(isWorkspaceAdmin('member'), false);
  assert.equal(isWorkspaceAdmin(''), false);
  assert.equal(isWorkspaceAdmin(undefined), false);
});

check('审核页是中文表单，姓名框留空，不写死任何人名', () => {
  const page = read('src/app/(main)/admin/review/page.tsx');
  assert.match(page, /请填写真实复核人姓名/);
  assert.match(page, /技能（13项）/);
  assert.match(page, /合规规则（13项）/);
  assert.match(page, /待审核/);
  assert.match(page, /已通过/);
  assert.match(page, /需修改/);
  assert.match(page, /退回修改/);
  assert.match(page, /没有访问权限/);
  assert.match(page, /autoComplete="off"/);
  assert.match(page, /value=\{names\[key\] \?\? ''\}/);
  assert.doesNotMatch(page, /defaultValue=/);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
  for (const word of ['张三', '李四', '王五', '审核专家', '某某律师']) {
    assert.equal(page.includes(word), false, word);
  }
  assert.match(read('src/proxy.ts'), /'admin'/);
  assert.match(read('src/components/layout/MainLayout.tsx'), /href="\/admin\/review"/);
  assert.match(read('src/app/(main)/settings/page.tsx'), /href="\/admin\/review"/);
  assert.match(read('src/app/(main)/skills/page.tsx'), /\/growth\/skills/);
  assert.match(read('src/app/(main)/rules/page.tsx'), /humanReviewView/);
  assert.match(read('src/app/(main)/rules/[id]/page.tsx'), /humanReviewView/);
});

if (failures) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log('catalog review tests passed');
