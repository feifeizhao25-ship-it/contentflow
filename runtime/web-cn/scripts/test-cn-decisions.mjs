/**
 * 2026-12-13 产品决定的页面检查：价格、年付、发布说明、开发者入口、视频文案。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const home = read('src/app/page.tsx') + read('src/components/home/HomePlanCards.tsx');
const pricing = read('src/app/(main)/pricing/page.tsx');
const publish = read('src/app/(main)/publish/page.tsx') + read('src/lib/manual-publish.ts');
const developer = read('src/app/(main)/developer/page.tsx') + read('src/app/(main)/settings/developer/page.tsx');
const registry = JSON.parse(read('src/lib/entitlements.json'));

assert.deepEqual(Object.keys(registry.tiers), ['free', 'creator', 'pro', 'team', 'enterprise']);
assert.equal(registry.tiers.creator.priceMonthlyCny, 59);
assert.equal(registry.tiers.creator.priceYearlyCny, 590);
assert.equal(registry.tiers.pro.priceYearlyCny, 990);
assert.equal(registry.tiers.team.priceMonthlyCny, 299);
assert.equal(registry.tiers.team.priceYearlyCny, 2990);
assert.equal(registry.tiers.enterprise.priceYearlyCny, 29990);
assert.equal(registry.tiers.enterprise.priceMonthlyCny, null);
assert.equal(registry.tiers.pro.quotas.platformAccounts, 20);
assert.equal(registry.tiers.pro.quotas.monthlyPosts, 500);
assert.equal(registry.tiers.pro.quotas.monthlyAiTokens, 4000000);
assert.equal(registry.tiers.pro.quotas.monthlyImages, 120);
assert.equal(registry.tiers.pro.quotas.monthlyTtsChars, 60000);
assert.equal(registry.tiers.pro.quotas.monthlyCreationPoints, 30);
assert.equal(registry.tiers.team.quotas.monthlyCreationPoints, 100);
assert.equal(registry.tiers.pro.quotas.monthlyVideos, 0);
assert.equal(registry.tiers.creator.quotas.monthlyTtsChars, 30000);
assert.equal(registry.entitlementStatus['quotas.monthlyVideos'].status, 'coming_soon');
assert.match(home, /月付/);
assert.match(home, /年付/);
assert.match(home, /即将上线/);
assert.doesNotMatch(home + pricing, /¥990\/年|¥499|¥1999|商务版|一键全平台发布/);
assert.match(pricing, /月价 × 10/);
assert.match(publish, /需企业主体并完成公众号认证/);
assert.match(publish, /微博不接接口/);
assert.match(developer, /notFound\(\)/);
assert.match(developer, /developerSurfaceEnabled/);
console.log('  PASS 2026-12-13 产品决定的页面文案');
