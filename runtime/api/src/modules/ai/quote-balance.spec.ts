import { balanceQuotes } from './quote-balance';

describe('标题和钩子的引号成对', () => {
  it('落单的后引号补回前引号', () => {
    expect(balanceQuotes('国家级认证”保健品别急着信')).toBe('“国家级认证”保健品别急着信');
    expect(balanceQuotes('认证」别信')).toBe('「认证」别信');
    expect(balanceQuotes('认证』别信')).toBe('『认证』别信');
    expect(balanceQuotes('国家级认证"保健品别急着信')).toBe('"国家级认证"保健品别急着信');
  });

  it('已经成对的引号保持原样，落单的前引号删掉', () => {
    expect(balanceQuotes('“国家级认证”保健品别急着信')).toBe('“国家级认证”保健品别急着信');
    expect(balanceQuotes('「标题」')).toBe('「标题」');
    expect(balanceQuotes('“只有前引号')).toBe('只有前引号');
    expect(balanceQuotes('"只有前引号')).toBe('只有前引号');
  });
});
