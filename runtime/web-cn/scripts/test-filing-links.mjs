/**
 * 页脚备案链接：真实号码才外链，没配置或「待填入」保持纯文本。
 * 号码用全 0 占位，不是任何真实备案号。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-filing-links.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ICP_FILING_URL,
  MPS_FILING_URL,
  PSB_FILING_URL,
  configuredFilingNumber,
  configuredPsbFilingNumber,
  filingSlot,
  isPendingFiling,
  psbFilingHref,
  psbRecordCode,
} from '../src/lib/filing-slot.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICP = '京ICP备00000000号';
const PSB = '京公网安备00000000000000号';
let failures = 0;

function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); }
  catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('Filing link tests');

check('没配置或「待填入」不是备案号', () => {
  for (const raw of ['', '   ', '待填入', '  待填入  ', '待填入：ICP 备案号']) {
    assert.equal(isPendingFiling(raw), true);
    assert.equal(configuredFilingNumber(raw), null);
    assert.equal(filingSlot(raw, 'ICP 备案号'), '');
  }
});

check('全 0 占位号可以识别，并生成固定外链', () => {
  assert.equal(configuredFilingNumber(ICP), ICP);
  assert.equal(ICP_FILING_URL, 'https://beian.miit.gov.cn/');
  assert.equal(psbRecordCode(PSB), '00000000000000');
  assert.equal(psbFilingHref(PSB), `${PSB_FILING_URL}?code=00000000000000`);
  assert.equal(psbFilingHref('备案占位ABCDE'), MPS_FILING_URL);
  assert.equal(psbFilingHref(PSB, '11010802000000'), `${PSB_FILING_URL}?code=11010802000000`);
  assert.equal(configuredPsbFilingNumber('', ''), null);
  assert.equal(configuredPsbFilingNumber(PSB, ''), PSB);
  assert.equal(configuredPsbFilingNumber('', PSB), PSB);
});

check('页脚源码把 ICP 和公安备案做成外链，未配置则隐藏槽位', () => {
  const footer = fs.readFileSync(path.join(ROOT, 'src/components/layout/FilingFooter.tsx'), 'utf8');
  for (const label of ['ICP 备案号', '算法备案', '生成式人工智能备案', '公安联网备案', 'ICP 经营许可证', '已备案大模型清单']) {
    assert.match(footer, new RegExp(label));
  }
  assert.match(footer, /configuredFilingNumber/);
  assert.doesNotMatch(footer, /待填入：/);
  assert.match(footer, /ICP_FILING_URL/);
  assert.match(footer, /psbFilingHref\(number/);
  assert.match(footer, /NEXT_PUBLIC_MPS_FILING/);
  assert.match(footer, /NEXT_PUBLIC_ICP_FILING/);
  assert.match(footer, /target="_blank"/);
  assert.match(footer, /rel="noopener noreferrer"/);
  const slot = fs.readFileSync(path.join(ROOT, 'src/lib/filing-slot.ts'), 'utf8');
  assert.match(slot, /https:\/\/beian\.miit\.gov\.cn\//);
  assert.match(slot, /beian\.mps\.gov\.cn\/#\/query\/webSearch/);
  assert.match(footer, /<svg/);
  assert.match(footer, /aria-hidden="true"/);
  assert.doesNotMatch(footer, /ICP备\d|公网安备\d/);
  const iconAt = footer.indexOf('<PsbFilingIcon />');
  const textAt = footer.indexOf('{text}', iconAt);
  assert.ok(iconAt > 0 && textAt > iconAt);
});

check('首页只有一个页脚，七个公开页都能看到六个备案位', () => {
  const home = fs.readFileSync(path.join(ROOT, 'src/app/page.tsx'), 'utf8');
  assert.equal((home.match(/<footer\b/g) || []).length, 0);
  assert.equal((home.match(/<FilingFooter\s*\/>/g) || []).length, 1);
  assert.doesNotMatch(home, /用户协议|隐私政策/);
  const direct = [
    'src/app/help/page.tsx',
    'src/app/terms/page.tsx',
    'src/app/privacy/page.tsx',
    'src/app/(auth)/login/page.tsx',
    'src/app/(auth)/register/page.tsx',
  ];
  for (const rel of direct) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal((src.match(/<FilingFooter[\s/>]/g) || []).length, 1, rel);
  }
  const pricing = fs.readFileSync(path.join(ROOT, 'src/app/(main)/pricing/page.tsx'), 'utf8');
  assert.doesNotMatch(pricing, /FilingFooter/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/app/(main)/layout.tsx'), 'utf8'), /MainLayout/);
  const layout = fs.readFileSync(path.join(ROOT, 'src/components/layout/MainLayout.tsx'), 'utf8');
  assert.equal((layout.match(/<FilingFooter\s*\/>/g) || []).length, 1);
});

if (failures) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nAll filing link tests passed');
