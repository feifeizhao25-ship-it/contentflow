/**
 * 国内网页拍照识别要解析并展示 AI 生成标识。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-image-recognize-label.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseImageRecognizeResult } from '../src/lib/image-recognize.ts';

const labeled = parseImageRecognizeResult({
  summary: '桌上台灯',
  visibleText: '暖光',
  topics: ['台灯'],
  notice: '识别结果只根据这张图片整理，发布前请人工核对。',
  aiGenerated: true,
  aiLabel: '【本内容由 AI 生成】',
});
assert.equal(labeled.aiLabel, '【本内容由 AI 生成】');
assert.equal(labeled.aiGenerated, true);
assert.equal(labeled.summary, '桌上台灯');

assert.equal(
  parseImageRecognizeResult({ summary: '窗边绿植', ai_generated: true, ai_label: '【本内容由 AI 生成】' }).aiLabel,
  '【本内容由 AI 生成】',
);
assert.equal(parseImageRecognizeResult({ summary: '一杯咖啡', aiGenerated: true }).aiLabel, '【本内容由 AI 生成】');
assert.equal(parseImageRecognizeResult({ summary: '人工备注' }).aiLabel, '');

const card = readFileSync(new URL('../src/components/ai-create/ImageRecognizeResultCard.tsx', import.meta.url), 'utf8');
assert.match(card, /recognize-ai-label/);
assert.match(card, /result\.aiLabel/);
assert.match(card, /图中文字/);
assert.match(card, /可写主题/);

const panel = readFileSync(new URL('../src/components/ai-create/ImageRecognizePanel.tsx', import.meta.url), 'utf8');
assert.match(panel, /\/ai\/recognize-image/);
assert.match(panel, /parseImageRecognizeResult/);
assert.match(panel, /ImageRecognizeResultCard/);

const studio = readFileSync(new URL('../src/app/(main)/studio/page.tsx', import.meta.url), 'utf8');
assert.match(studio, /ImageRecognizePanel/);

console.log('image recognize label tests passed');
