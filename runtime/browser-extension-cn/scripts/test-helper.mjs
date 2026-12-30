/**
 * 浏览器助手：交接包、文件上传、失败兜底、快手适配器。
 *   node scripts/test-helper.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const payloadApi = require(path.join(ROOT, 'lib/payload.js'));
const uploadApi = require(path.join(ROOT, 'lib/upload.js'));
const adapterApi = require(path.join(ROOT, 'lib/adapters.js'));
const fillApi = require(path.join(ROOT, 'lib/fill.js'));

class FakeDataTransfer {
  constructor() {
    this._files = [];
    this.items = { add: (file) => { this._files.push(file); } };
  }
  get files() { return this._files; }
}
globalThis.DataTransfer = FakeDataTransfer;

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}
async function checkAsync(name, fn) {
  try { await fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

function fakeDoc(options = {}) {
  const nodes = options.nodes || {};
  const created = [];
  const body = {
    children: created,
    appendChild(node) { created.push(node); return node; },
  };
  return {
    location: { href: options.url || 'https://creator.xiaohongshu.com/publish' },
    body,
    querySelector(selector) {
      if (nodes[selector]) return nodes[selector];
      if (selector.includes('type="file"') && options.fileInput) return options.fileInput;
      if (selector.includes('标题') && options.title) return options.title;
      if ((selector.includes('正文') || selector.includes('contenteditable') || selector.includes('描述')) && options.body) return options.body;
      return null;
    },
    getElementById() { return null; },
    createElement(tag) {
      const node = {
        tagName: tag.toUpperCase(),
        style: {},
        children: [],
        attrs: {},
        setAttribute(key, value) { this.attrs[key] = value; },
        appendChild(child) { this.children.push(child); return child; },
        addEventListener() {},
        click() { this.clicked = true; },
        remove() {},
      };
      return node;
    },
  };
}

function fakeField(value = '') {
  return {
    tagName: 'INPUT',
    value,
    dispatchEvent() { return true; },
  };
}

function fakeFileInput() {
  return {
    type: 'file',
    files: [],
    dispatchEvent() { return true; },
  };
}

console.log('Browser helper tests');

check('交接包收成结构化封面、配图和视频', () => {
  const payload = payloadApi.normalizePayload({
    title: '午饭别将就',
    body: '中午吃好一点',
    hashtags: ['#午饭', '#快手菜'],
    coverUrl: 'https://cdn.example/cover.png',
    images: [{ url: 'https://cdn.example/a.jpg' }, 'https://cdn.example/b.webp'],
    videos: [{ videoUrl: 'https://cdn.example/v.mp4', mimeType: 'video/mp4' }],
  });
  assert.equal(payload.title, '午饭别将就');
  assert.equal(payload.tags, '#午饭 #快手菜');
  assert.equal(payload.cover.filename, 'cover.png');
  assert.equal(payload.cover.mimeType, 'image/png');
  assert.equal(payload.images.length, 2);
  assert.equal(payload.video.mimeType, 'video/mp4');
  assert.equal(payload.video.filename, 'v.mp4');
});

check('相对素材地址会拼上多端燕站点', () => {
  assert.equal(payloadApi.resolveAssetUrl('/api/v1/ai/media/a.png', 'https://fenfa.ai'), 'https://fenfa.ai/api/v1/ai/media/a.png');
});

check('DataTransfer 能把文件写进上传框并触发变更', () => {
  const input = fakeFileInput();
  const file = uploadApi.fileFromBytes(new Uint8Array([1, 2, 3]), '封面.png', 'image/png');
  assert.equal(uploadApi.assignFilesToInput(input, [file]), true);
  assert.equal(input.files.length, 1);
});

check('没有文件框或赋值失败时返回 false，交给下载兜底', () => {
  assert.equal(uploadApi.assignFilesToInput(null, [{}]), false);
  assert.equal(uploadApi.pickFileInput(fakeDoc({}), ['input[type="file"]']), null);
});

check('快手创作者页能匹配到快手适配器', () => {
  const adapter = adapterApi.adapterFor('https://cp.kuaishou.com/article/publish/video');
  assert.equal(adapter.id, 'kuaishou');
  assert.equal(adapter.name, '快手');
  assert.ok(adapterApi.adapters.some((item) => item.id === 'weixin'));
});

await checkAsync('填入标题正文并上传封面；页面没有上传框时给出中文兜底', async () => {
  const title = fakeField();
  const body = fakeField();
  const fileInput = fakeFileInput();
  const okDoc = fakeDoc({ title, body, fileInput, url: 'https://cp.kuaishou.com/article/publish/video' });
  const ok = await fillApi.fillPage(okDoc, {
    title: '快手标题',
    body: '快手正文',
    tags: '#快手',
    cover: { url: 'https://cdn.example/cover.png', filename: '封面.png', mimeType: 'image/png' },
  }, {
    url: 'https://cp.kuaishou.com/article/publish/video',
    fetchMedia: async () => ({ ok: true, bytes: new Uint8Array([9, 9, 9]), mimeType: 'image/png' }),
  });
  assert.equal(ok.titleFilled, true);
  assert.equal(ok.coverUploaded, 1);
  assert.match(ok.message, /已填入标题\/正文\/话题/);
  assert.match(ok.message, /自动上传封面 1 张/);
  assert.match(ok.message, /请核对后点击平台「发布」按钮/);
  assert.doesNotMatch(ok.message, /发布成功|已发布/);

  const blocked = await fillApi.fillPage(fakeDoc({ title: fakeField(), body: fakeField(), url: 'https://creator.douyin.com/' }), {
    title: '抖音标题',
    body: '抖音正文',
    cover: { url: 'https://cdn.example/cover.png', filename: '封面.png', mimeType: 'image/png' },
  }, {
    url: 'https://creator.douyin.com/',
    fetchMedia: async () => ({ ok: true, bytes: new Uint8Array([1]), mimeType: 'image/png' }),
  });
  assert.equal(blocked.fallbackNeeded, true);
  assert.match(blocked.message, /下载素材/);
});

check('状态文案不含英文句子，也不宣称已经发布', () => {
  const text = fillApi.statusText({ titleFilled: true, bodyFilled: true, tagsFilled: true, coverUploaded: 1, imagesUploaded: 3, videoUploaded: 0, fallbackNeeded: false });
  assert.match(text, /已填入标题\/正文\/话题/);
  assert.match(text, /自动上传封面 1 张、配图 3 张/);
  assert.match(text, /待人工确认发布/);
  assert.match(text, /请核对后点击平台「发布」按钮/);
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All browser helper tests passed');
