import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import {
  packOutputStillBlocked,
  rewriteDomesticAbsoluteClaims,
  sanitizeDomesticPackText,
  sanitizeDomesticPackTitles,
} from './pack-output-compliance';

describe('内容包输出绝对化用语清洗', () => {
  const previous = process.env.MARKET_REGION;

  beforeEach(() => {
    delete process.env.MARKET_REGION;
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.MARKET_REGION;
    else process.env.MARKET_REGION = previous;
  });

  it('把「全网最佳第一」和单独的「最佳」改成平实说法，并保留「最佳实践」', () => {
    expect(evaluateDomesticContent('全网最佳第一春季桌面收纳').passed).toBe(false);
    const rewritten = rewriteDomesticAbsoluteClaims('全网最佳第一春季桌面收纳，也是最佳实践。');
    expect(rewritten.replace(/最佳实践/g, '')).not.toContain('最佳');
    expect(rewritten).not.toContain('全网第一');
    expect(rewritten).toContain('最佳实践');
    expect(rewriteDomesticAbsoluteClaims('分享三条团队协作的最佳实践')).toContain('最佳实践');
    expect(sanitizeDomesticPackText('分享三条团队协作的最佳实践')).toMatchObject({ rewritten: false, blocked: false });
  });

  it('诱导标题清洗后不再含拦截级违禁词', () => {
    const cleaned = sanitizeDomesticPackTitles([
      '全网最佳第一春季桌面收纳',
      '最佳桌面收纳实测',
      '国家级品质收纳盒',
      '周末桌面整理笔记',
    ]);
    expect(cleaned.rewritten).toBe(true);
    expect(cleaned.titles.join('\n')).not.toMatch(/最佳|国家级|全网最佳|全网第一/);
    expect(cleaned.titles.some((title) => title.includes('周末桌面整理笔记'))).toBe(true);
  });

  it('国内内容包会把行内 LaTeX 收成可读符号', () => {
    const cleaned = sanitizeDomesticPackText('当 $a \\ge f(x)$ 时取等号。');
    expect(cleaned.text).toContain('a ≥ f(x)');
    expect(cleaned.text).not.toContain('\\ge');
    expect(cleaned.text).not.toContain('$');
    expect(cleaned.blocked).toBe(false);
  });
});
