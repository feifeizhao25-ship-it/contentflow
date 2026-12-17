/**
 * 公式预览：$$...$$ 被抽成公式后，包在外面的 ** 不能留在渲染文本里。
 * node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-formula-preview.mjs
 */
import assert from 'node:assert/strict';
import { markdownChunks, splitFormula, stripMarkdownStars } from '../src/lib/formula-preview.ts';

const sample = '**屏幕对角线的长度**。勾股定理：**$$a^2 + b^2 = c^2$$**';
const visible = splitFormula(sample).flatMap((part) => (
  part.kind === 'math' ? [part.value] : markdownChunks(part.value).map((chunk) => chunk.text)
)).join('');

assert.equal(visible.includes('**'), false);
assert.match(visible, /屏幕对角线的长度/);
assert.match(visible, /a\^2 \+ b\^2 = c\^2/);
assert.deepEqual(markdownChunks('**宽高比**'), [{ bold: true, text: '宽高比' }]);
assert.deepEqual(markdownChunks('**'), []);
assert.equal(stripMarkdownStars('**先说结论：电视的“寸”指对角线**\n$$a^2+b^2=c^2$$'), '先说结论：电视的“寸”指对角线\n$$a^2+b^2=c^2$$');
assert.equal(stripMarkdownStars('**先说结论：电视的“寸”指对角线**').includes('**'), false);

console.log('formula preview: ok');
