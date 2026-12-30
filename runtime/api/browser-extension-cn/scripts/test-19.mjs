/**
 * 升级完成后的 19 条核对：助手上传、安装包、快手、合规红线。
 *   node scripts/test-19.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(EXT, '../..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const adapters = require(path.join(EXT, 'lib/adapters.js'));

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('19-item upgrade checks');

check('1 清单是 Manifest V3，名称和说明全是中文', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.name, /[\u4e00-\u9fff]/);
  assert.match(manifest.description, /[\u4e00-\u9fff]/);
});

check('2 清单带 16/48/128 图标', () => {
  for (const size of ['16', '48', '128']) {
    assert.equal(manifest.icons[size], `icons/icon${size}.png`);
    assert.ok(fs.existsSync(path.join(EXT, `icons/icon${size}.png`)));
  }
});

check('3 主机权限覆盖国内发布页，含快手和视频号', () => {
  const hosts = manifest.host_permissions.join(' ');
  for (const host of ['creator.xiaohongshu.com', 'creator.douyin.com', 'mp.weixin.qq.com', 'member.bilibili.com', 'channels.weixin.qq.com', 'cp.kuaishou.com', 'weibo.com']) {
    assert.match(hosts, new RegExp(host.replace(/\./g, '\\.')));
  }
});

check('4 不申请 Cookie 权限，源码不读取平台 Cookie', () => {
  assert.equal((manifest.permissions || []).includes('cookies'), false);
  const files = ['background.js', 'content.js', 'bridge.js', 'popup.js', 'lib/fill.js', 'lib/upload.js', 'lib/metrics.js', 'lib/adapters.js'];
  for (const file of files) {
    const text = fs.readFileSync(path.join(EXT, file), 'utf8');
    assert.doesNotMatch(text, /document\.cookie|chrome\.cookies/);
  }
});

check('5 内容脚本会找标准文件上传框', () => {
  const upload = fs.readFileSync(path.join(EXT, 'lib/upload.js'), 'utf8');
  assert.match(upload, /input\[type="file"\]/);
  assert.match(upload, /DataTransfer/);
  assert.match(upload, /assignFilesToInput/);
});

check('6 后台下载素材时不带登录凭证', () => {
  const background = fs.readFileSync(path.join(EXT, 'background.js'), 'utf8');
  assert.match(background, /credentials:\s*'omit'/);
});

check('7 填入后提示用户自己点发布，不宣称发布成功', () => {
  const fill = fs.readFileSync(path.join(EXT, 'lib/fill.js'), 'utf8');
  assert.match(fill, /请核对后点击平台「发布」按钮/);
  assert.doesNotMatch(fill, /发布成功|已为你发布/);
});

check('8 源码不会去点平台发布按钮', () => {
  const files = ['content.js', 'lib/fill.js', 'popup.js', 'lib/metrics.js'];
  for (const file of files) {
    const text = fs.readFileSync(path.join(EXT, file), 'utf8');
    assert.doesNotMatch(text, /发布['"]\)\.click|querySelector\([^)]*发布/);
  }
});

check('9 上传失败时提供中文下载兜底', () => {
  const fill = fs.readFileSync(path.join(EXT, 'lib/fill.js'), 'utf8');
  assert.match(fill, /下载素材/);
  assert.match(fill, /手动选择/);
});

check('10 快手适配器指向创作者服务平台', () => {
  const adapter = adapters.adapterFor('https://cp.kuaishou.com/article/publish/video');
  assert.equal(adapter.id, 'kuaishou');
  assert.ok(adapter.video.length && adapter.cover.length);
});

check('11 后端人工发布清单包含快手', () => {
  const text = read('runtime/api/src/modules/publish/manual-publish.ts');
  assert.match(text, /kuaishou:/);
  assert.match(text, /cp\.kuaishou\.com/);
});

check('12 人工发布请求体接受快手', () => {
  const text = read('runtime/api/src/modules/publish/dto/create-manual-publish.dto.ts');
  assert.match(text, /kuaishou/);
});

check('13 网页人工发布清单包含快手', () => {
  const text = read('runtime/web-cn/src/lib/manual-publish.ts');
  assert.match(text, /id: 'kuaishou'/);
});

check('14 安卓和苹果人工排期清单包含快手', () => {
  assert.match(read('android-cn/lib/features/publish/manual_schedule.dart'), /kuaishou/);
  assert.match(read('ios-cn/lib/features/publish/manual_schedule.dart'), /kuaishou/);
});

check('15 网页交接包包含封面、配图和视频字段', () => {
  const text = read('runtime/web-cn/src/lib/extension-handoff.ts');
  assert.match(text, /cover:/);
  assert.match(text, /images:/);
  assert.match(text, /video:/);
});

check('16 发布中心可以把素材一键交给助手', () => {
  const text = read('runtime/web-cn/src/components/publish/PublishTaskList.tsx');
  assert.match(text, /一键填入发布页/);
  assert.match(text, /postHandoffToExtension/);
});

check('17 安装说明是中文，覆盖 360 极速并提供一键下载', () => {
  const page = read('runtime/web-cn/src/app/(main)/extension/page.tsx');
  const guide = read('runtime/api/src/modules/extension/extension.controller.ts');
  assert.match(page, /一键下载扩展压缩包/);
  assert.match(page, /360 极速浏览器/);
  assert.match(guide, /360 极速浏览器/);
  assert.match(guide, /快手/);
});

check('18 弹窗和说明不含英文界面句子', () => {
  const popup = fs.readFileSync(path.join(EXT, 'popup.html'), 'utf8');
  assert.match(popup, /填入当前发布页/);
  assert.doesNotMatch(popup, />\s*[A-Za-z]{3,}\s+[A-Za-z]{2,}/);
});

check('19 打包脚本能生成可下载压缩包', () => {
  const built = spawnSync(process.execPath, [path.join(EXT, 'scripts/build.mjs')], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const zip = fs.readFileSync(path.join(EXT, 'dist/fenfaxia-fill-helper.zip'));
  assert.equal(zip.subarray(0, 2).toString(), 'PK');
  assert.ok(zip.includes(Buffer.from('manifest.json')));
  assert.ok(zip.includes(Buffer.from('lib/upload.js')));
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All 19 upgrade checks passed');
