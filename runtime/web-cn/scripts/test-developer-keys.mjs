import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDeveloperKeys, scopeNameZh } from '../src/lib/developer-keys.ts';

const keys = parseDeveloperKeys({ data: [{ id: 'k1', name: '', key_prefix: 'sk_ff_abcd', scopes: ['content:read'], created_at: '2026-12-11T00:00:00Z', key_hash: 'x' }, { name: 'no id' }] });
assert.equal(keys.length, 1);
assert.equal(keys[0].name, '未命名密钥');
assert.equal('key_hash' in keys[0], false, '不把散列带到页面');
assert.equal(scopeNameZh('content:read'), '读取内容');
assert.equal(scopeNameZh('admin:*'), '其他权限', '未知权限不露英文代号');
for (const p of ['../src/app/(main)/developer/page.tsx', '../src/app/(main)/settings/developer/page.tsx']) {
  const page = readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(page, /<ApiKeySettings \/>/);
  assert.match(page, /developerSurfaceEnabled\(\)/);
  assert.match(page, /notFound\(\)/);
}
assert.match(readFileSync(new URL('../src/lib/developer-surface.ts', import.meta.url), 'utf8'), /DEVELOPER_SURFACE_ENABLED === 'true'/);
const card = readFileSync(new URL('../src/components/developer/ApiKeySettings.tsx', import.meta.url), 'utf8');
assert.match(card, /'\/developer\/keys'/);
assert.match(card, /只显示这一次/);
console.log('  PASS 开发者中心有 API 密钥列表与创建入口，关闭时显示后端中文原因');
