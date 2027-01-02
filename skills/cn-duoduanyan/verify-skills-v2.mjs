import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const API_LIB = path.join(REPO, 'runtime/api/src/modules/library/data/rule-library.json');
const WEB_LIB = path.join(REPO, 'runtime/web-cn/src/data/rule-library.json');
const OLD_NAMES = ['顺时', '见己', '分发侠'];

const apiRaw = fs.readFileSync(API_LIB, 'utf8');
const webRaw = fs.readFileSync(WEB_LIB, 'utf8');
assert.equal(apiRaw, webRaw, 'API 与 Web 规则库必须完全同步');

const doc = JSON.parse(apiRaw);
assert.equal(doc.entries.length, 57, '规则库总数应为 57 条（原 13 + 新增 44）');
const ids = new Set();
for (const e of doc.entries) {
  assert.ok(!ids.has(e.id), `重复 ID: ${e.id}`);
  ids.add(e.id);
  assert.equal(e.review_status, '待审核', `${e.id} 必须为待审核`);
  assert.ok(!e.reviewer, `${e.id} 不得编造审稿人`);
  const blob = JSON.stringify(e);
  for (const old of OLD_NAMES) {
    assert.ok(!blob.includes(old), `${e.id} 包含旧名 ${old}`);
  }
}

const catalog = JSON.parse(fs.readFileSync(path.join(HERE, 'catalog_v2.json'), 'utf8'));
assert.equal(catalog.product, '多端燕');
assert.equal(catalog.review_status, '待审核');
assert.equal(catalog.total_skills, 12);
assert.equal(catalog.skills.length, 12);
for (const sk of catalog.skills) {
  assert.ok(sk.id.startsWith('cn-duoduanyan-'), `命名空间错误: ${sk.id}`);
  assert.equal(sk.review_status, '待审核');
  for (const rel of [sk.path, sk.spec_path]) {
    const p = path.join(HERE, rel);
    assert.ok(fs.existsSync(p), `缺少文件: ${p}`);
    const txt = fs.readFileSync(p, 'utf8');
    for (const old of OLD_NAMES) {
      assert.ok(!txt.includes(old), `${p} 包含旧名 ${old}`);
    }
  }
}
console.log('PASS duoduanyan KB (57 pending entries) & 12 Skills v2 verified with 0 old names');
