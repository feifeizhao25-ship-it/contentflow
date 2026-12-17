/**
 * 公众号第三方平台：只走官方扫码授权和草稿箱确认发布。
 * 其他平台仍是人工确认。界面文案必须是中文，仓库里不能出现真实密钥。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-wechat-open.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WECHAT_OPEN_SETUP_HINT,
  isComponentLoginPage,
  wechatAuthRedirect,
  wechatConnectionNotice,
  wechatDraftRequest,
  wechatPublishRequest,
  wechatStatusText,
} from '../src/lib/wechat-open-ui.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); }
  catch (e) { failures += 1; console.error(`  FAIL ${name}: ${e.message}`); }
}

console.log('WeChat open platform UI');

check('未配置时给出生产环境说明，授权地址只接受公众号扫码页', () => {
  assert.match(WECHAT_OPEN_SETUP_HINT, /生产环境/);
  assert.match(WECHAT_OPEN_SETUP_HINT, /第三方平台/);
  assert.deepEqual(wechatAuthRedirect({ configured: false, message: '' }), { message: WECHAT_OPEN_SETUP_HINT });
  assert.deepEqual(
    wechatAuthRedirect({ configured: false, message: '请先在生产环境配置微信开放平台第三方平台凭证' }),
    { message: '请先在生产环境配置微信开放平台第三方平台凭证' },
  );
  const href = 'https://mp.weixin.qq.com/cgi-bin/componentloginpage?component_appid=wx-test&pre_auth_code=test-pre&redirect_uri=https%3A%2F%2Fapp.example.cn%2Faccounts%2Fwechat-callback&auth_type=1&state=test-state';
  assert.equal(isComponentLoginPage(href), true);
  assert.deepEqual(wechatAuthRedirect({ configured: true, authUrl: href }), { href });
  assert.equal(isComponentLoginPage('https://evil.example/cgi-bin/componentloginpage?auth_type=1'), false);
  assert.equal(isComponentLoginPage('http://mp.weixin.qq.com/cgi-bin/componentloginpage?auth_type=1'), false);
});

check('草稿请求不发布，确认发布才带确认标记', () => {
  assert.deepEqual(wechatDraftRequest('c1', 'a1'), { contentId: 'c1', accountId: 'a1' });
  assert.equal(Object.prototype.hasOwnProperty.call(wechatDraftRequest('c1'), 'confirmed'), false);
  assert.deepEqual(wechatPublishRequest('c1', 'a1', 'm1'), { contentId: 'c1', confirmed: true, accountId: 'a1', mediaId: 'm1' });
  assert.equal(wechatPublishRequest('c1').confirmed, true);
  assert.equal(wechatStatusText('draft'), '已保存到公众号草稿箱');
  assert.equal(wechatStatusText('published'), '已提交公众号发布');
  assert.match(wechatConnectionNotice({ configured: false }), /生产环境/);
  assert.match(wechatConnectionNotice({ configured: true, accounts: [] }), /授权绑定微信公众号/);
});

check('账号连接、设置和工作台都有绑定与草稿发布入口，其他平台仍人工确认', () => {
  const accounts = read('src/app/(main)/accounts/page.tsx');
  const settings = read('src/app/(main)/settings/page.tsx');
  const studio = read('src/app/(main)/studio/page.tsx');
  const contents = read('src/app/(main)/contents/page.tsx');
  const panel = read('src/components/wechat/WechatAccountPanel.tsx');
  const dialog = read('src/components/wechat/WechatPublishDialog.tsx');
  const callback = read('src/app/(main)/accounts/wechat-callback/page.tsx');
  for (const text of ['授权绑定微信公众号', '解绑公众号', 'wechat-open/auth-url', 'wechat-open/status']) {
    assert.ok(panel.includes(text), `绑定面板缺少「${text}」`);
  }
  assert.match(accounts, /WechatAccountPanel/);
  assert.match(settings, /WechatAccountPanel/);
  assert.match(accounts, /\/auth-url/);
  assert.doesNotMatch(accounts, /cookieInput|sessionid=/);
  assert.match(dialog, /保存到公众号草稿箱/);
  assert.match(dialog, /确认并发布到公众号/);
  assert.match(dialog, /wechatDraftRequest/);
  assert.match(dialog, /wechatPublishRequest/);
  assert.match(studio, /WechatPublishDialog/);
  assert.match(contents, /WechatPublishDialog/);
  assert.match(callback, /wechat-open\/bind/);
  assert.match(read('src/lib/manual-publish.ts'), /AUTO_PLATFORMS = \[\]/);
  const manual = read('src/lib/manual-publish.ts');
  for (const id of ['douyin', 'xhs', 'bilibili', 'weixin', 'weibo', 'zhihu']) {
    assert.match(manual, new RegExp(`id: '${id}'`));
  }
});

check('示例和页面源码不写真实开放平台密钥', () => {
  const blobs = [
    read('src/lib/wechat-open-ui.ts'),
    read('src/components/wechat/WechatAccountPanel.tsx'),
    read('src/components/wechat/WechatPublishDialog.tsx'),
    read('src/app/(main)/accounts/wechat-callback/page.tsx'),
  ].join('\n');
  assert.doesNotMatch(blobs, /wx[0-9a-f]{16}/);
  assert.doesNotMatch(blobs, /EncodingAESKey\s*=\s*\S+/);
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All WeChat open platform UI tests passed');
