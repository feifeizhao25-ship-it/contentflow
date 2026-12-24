/**
 * 国内网页复测剩余缺陷：分镜带上正文、排行显示中文平台名。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-cn-retest-fixes.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { storyboardPayload } from '../src/lib/storyboard-request.ts';
import { rankingPlatformNames, rankingPlatformName } from '../src/lib/platform-ranking.ts';
import { platformNameZh } from '../src/lib/platform-variants.ts';
import { contentStatusText } from '../src/lib/status-labels.ts';

const payload = storyboardPayload({
  title: '冬季手脚冰凉怎么调',
  body: '冬天手脚容易凉，先从热水泡脚开始。白天少喝冰饮，改喝温水。',
  platform: '抖音',
  contentId: 'c1',
});
assert.equal(payload.topic, '冬季手脚冰凉怎么调');
assert.equal(payload.body, '冬天手脚容易凉，先从热水泡脚开始。白天少喝冰饮，改喝温水。');
assert.equal(payload.content, payload.body);
assert.equal(payload.sourceText, payload.body);
assert.equal(payload.contentId, 'c1');

const aliasPayload = storyboardPayload({
  topic: '番茄炒蛋',
  sourceText: '先把番茄切块，鸡蛋打散。热锅凉油，先炒鸡蛋再下番茄。',
});
assert.equal(aliasPayload.body.includes('先把番茄切块'), true);

const web = readFileSync(new URL('../src/components/video/ShortVideoPanel.tsx', import.meta.url), 'utf8');
assert.match(web, /storyboardPayload/);
assert.match(web, /articleBody/);
assert.match(web, /articleBody \|\| promptHint/);
const studio = readFileSync(new URL('../src/app/(main)/studio/page.tsx', import.meta.url), 'utf8');
assert.match(studio, /articleTitle=\{selectedTitle \|\| topic\}/);
assert.match(studio, /articleBody=\{script\}/);

assert.equal(rankingPlatformName('wechat_mp'), '微信公众号');
assert.equal(rankingPlatformName('xiaohongshu'), '小红书');
assert.equal(rankingPlatformName('微信公众号'), '微信公众号');
assert.equal(rankingPlatformName('小红书'), '小红书');
assert.equal(rankingPlatformName('douyin'), '抖音');
assert.equal(rankingPlatformName('bilibili'), 'B站');
assert.equal(rankingPlatformName('weibo'), '微博');
assert.equal(rankingPlatformName('zhihu'), '知乎');
assert.equal(rankingPlatformName('toutiao'), '今日头条');
assert.equal(rankingPlatformName('kuaishou'), '快手');
assert.deepEqual(
  rankingPlatformNames({ platforms: ['wechat_mp', 'xhs', 'douyin'], platformNames: ['微信公众号', '小红书', '抖音'] }),
  ['微信公众号', '小红书', '抖音'],
);
assert.deepEqual(
  rankingPlatformNames({ platformNames: ['微信公众号', '小红书', '抖音', 'B站', '微博', '知乎', '今日头条', '快手'] }),
  ['微信公众号', '小红书', '抖音', 'B站', '微博', '知乎', '今日头条', '快手'],
);
assert.equal(platformNameZh('微信公众号'), '微信公众号');
assert.notEqual(rankingPlatformName('wechat'), '其他平台');
assert.equal(platformNameZh('baijiahao'), '百家号');
assert.equal(platformNameZh('weixin'), '视频号');
assert.equal(platformNameZh('wechat_mp'), '微信公众号');
assert.equal(platformNameZh('wechat'), '微信公众号');
assert.equal(platformNameZh('wechat_official'), '微信公众号');
assert.notEqual(platformNameZh('weixin'), '微信公众号');
assert.equal(contentStatusText('draft'), '草稿');
assert.equal(contentStatusText('published'), '已发布');
assert.equal(contentStatusText('pending_review'), '待审核');
assert.equal(contentStatusText('approved'), '已通过');
assert.equal(contentStatusText('rejected'), '已驳回');

const compliancePage = readFileSync(new URL('../src/app/(main)/compliance/page.tsx', import.meta.url), 'utf8');
assert.match(compliancePage, /contentStatusText\(row\.status\)/);
assert.match(compliancePage, /platformNameZh\(item\)/);
assert.doesNotMatch(compliancePage, /\{row\.status\}/);
assert.match(compliancePage, /from 'antd'/);
assert.match(compliancePage, /\bInput\b/);
assert.match(compliancePage, /\bSelect\b/);
assert.doesNotMatch(compliancePage, /<input\b/);
assert.doesNotMatch(compliancePage, /<select\b/);
assert.doesNotMatch(compliancePage, /<textarea\b/);

const helpPage = readFileSync(new URL('../src/app/help/page.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(helpPage, /待填入：/);
assert.match(helpPage, /站内工单/);

const contentsPage = readFileSync(new URL('../src/app/(main)/contents/page.tsx', import.meta.url), 'utf8');
assert.match(contentsPage, /Collapse/);
assert.match(contentsPage, /defaultActiveKey=\{\[\]\}/);
assert.match(contentsPage, /未勾选检查清单/);
assert.match(contentsPage, /风险依据与体检报告/);

const analyticsPage = readFileSync(new URL('../src/app/(main)/analytics/page.tsx', import.meta.url), 'utf8');
assert.match(analyticsPage, /analytics-empty-charts/);
assert.match(analyticsPage, /图表预览/);
assert.match(analyticsPage, /图表骨架/);

const topicInbox = readFileSync(new URL('../src/components/hot/TopicInbox.tsx', import.meta.url), 'utf8');
assert.match(topicInbox, /highlight/);
assert.match(topicInbox, /\/schedule\?/);

const schedulePage = readFileSync(new URL('../src/app/(main)/schedule/page.tsx', import.meta.url), 'utf8');
assert.match(schedulePage, /highlightId/);
assert.match(schedulePage, /刚排进日历/);

const rankingUi = readFileSync(new URL('../src/components/analytics/RoiBoard.tsx', import.meta.url), 'utf8');
assert.match(rankingUi, /rankingPlatformNames\(row\)/);
assert.doesNotMatch(rankingUi, /platformNames \|\| row\.platforms[\s\S]*platformNameZh/);

console.log('All CN retest frontend fixes passed');
