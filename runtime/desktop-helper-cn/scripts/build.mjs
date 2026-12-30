/**
 * 编译校验：同步填单脚本、确认主进程产物和界面文件齐全。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'dist/main/index.js',
  'dist/preload/index.js',
  'dist/core/session-isolation.js',
  'dist/core/scheduler.js',
  'dist/core/file-validation.js',
  'dist/core/fill-state-machine.js',
  'shared-fill/adapters.js',
  'shared-fill/fill.js',
  'src/renderer/index.html',
  'src/renderer/app.js',
];

for (const rel of required) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    throw new Error(`构建缺少 ${rel}`);
  }
}

const main = fs.readFileSync(path.join(ROOT, 'dist/main/index.js'), 'utf8');
if (!main.includes('persist:account-') && !fs.readFileSync(path.join(ROOT, 'dist/core/session-isolation.js'), 'utf8').includes('persist:account-')) {
  throw new Error('会话隔离分区未写入构建产物');
}
if (/document\.cookie|session\.cookies/.test(main)) {
  throw new Error('主进程构建产物不能读取平台 Cookie');
}

const rendererDist = path.join(ROOT, 'dist', 'renderer');
fs.mkdirSync(rendererDist, { recursive: true });
for (const name of ['index.html', 'styles.css', 'app.js']) {
  fs.copyFileSync(path.join(ROOT, 'src', 'renderer', name), path.join(rendererDist, name));
}

console.log('多端燕桌面矩阵助手构建校验通过');
