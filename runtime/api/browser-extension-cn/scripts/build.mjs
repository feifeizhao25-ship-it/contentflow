/**
 * 打包可下载的扩展压缩包。只收录运行所需文件，不含测试脚本。
 *   node scripts/build.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const INCLUDE = [
  'manifest.json',
  'background.js',
  'bridge.js',
  'content.js',
  'popup.html',
  'popup.js',
  'README.md',
  'lib/payload.js',
  'lib/media-transfer.js',
  'lib/upload.js',
  'lib/adapters.js',
  'lib/fill.js',
  'lib/metrics.js',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

function zipStore(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name.replace(/\\/g, '/'), 'utf8');
    const crc = crc32(file.data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const localFull = Buffer.concat([local, name, file.data]);
    locals.push(localFull);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, end]);
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3) throw new Error('扩展必须使用 Manifest V3');
if (!/[\u4e00-\u9fff]/.test(manifest.name) || !/[\u4e00-\u9fff]/.test(manifest.description)) {
  throw new Error('扩展名称和说明必须是中文');
}

const files = INCLUDE.map((name) => {
  const full = path.join(ROOT, name);
  if (!fs.existsSync(full)) throw new Error(`缺少文件 ${name}`);
  return { name, data: fs.readFileSync(full) };
});

fs.mkdirSync(DIST, { recursive: true });
const zipPath = path.join(DIST, 'fenfaxia-fill-helper.zip');
fs.writeFileSync(zipPath, zipStore(files));
console.log(`已生成 ${zipPath}`);
