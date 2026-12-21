import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePlatformVariants, platformNameZh } from '../src/lib/platform-variants.ts';

const res = { success: true, data: { titles: ['甲', '乙', ''], platform_variants: [
  { platform: 'xhs', title: '小红书版', body: '正文', hashtags: ['#火锅'], char_count: 2, notes: ['分段'], rule_version: 'r1' },
  { platform: 'douyin', title: '', body: '  ', hashtags: [] },
] } };
const parsed = parsePlatformVariants(res);
assert.deepEqual(parsed.titles, ['甲', '乙']);
assert.equal(parsed.variants.length, 1, '空正文的平台版本不显示');
assert.equal(parsed.variants[0].platform, 'xhs');
assert.equal(platformNameZh('xhs'), '小红书');
assert.equal(platformNameZh('baijiahao'), '百家号');
assert.equal(platformNameZh('weixin'), '视频号');
assert.equal(platformNameZh('wechat_mp'), '微信公众号');
assert.equal(platformNameZh('unknown-x'), '其他平台', '未知平台不露出英文代号');
const page = readFileSync(new URL('../src/app/(main)/studio/page.tsx', import.meta.url), 'utf8');
assert.match(page, /<PlatformVariantsCard topic=\{topic\} platforms=\{selectedPlatforms\}/);
const card = readFileSync(new URL('../src/components/ai-create/PlatformVariantsCard.tsx', import.meta.url), 'utf8');
assert.match(card, /'\/content-pack\/generate'/);
assert.match(card, /人工确认发布/);
console.log('  PASS 创作工作室有多平台适配版入口，按所选平台调用内容包接口并逐平台展示');
