/**
 * 从浏览器助手 2.0 同步六大平台本地填单脚本。桌面助手复用同一套原生输入事件逻辑，
 * 不改扩展目录，也不读取平台 Cookie。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.resolve(ROOT, '..', 'browser-extension-cn', 'lib');
const TARGET = path.join(ROOT, 'shared-fill');
const FILES = ['payload.js', 'adapters.js', 'upload.js', 'fill.js', 'metrics.js'];

fs.mkdirSync(TARGET, { recursive: true });
for (const name of FILES) {
  const from = path.join(SOURCE, name);
  if (!fs.existsSync(from)) throw new Error(`缺少浏览器助手填单脚本 ${name}`);
  fs.copyFileSync(from, path.join(TARGET, name));
}
console.log(`已同步 ${FILES.length} 个填单脚本到 shared-fill`);
