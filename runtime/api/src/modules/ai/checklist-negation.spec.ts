import { neutralizeNegatedChecklist } from './checklist-negation';

describe('neutralizeNegatedChecklist（实测缺陷 2026-12-12：清单否定句自我触发拦截）', () => {
  it('改写清单里含原词的否定行', () => {
    const src = '正文\n- [ ] 图片有授权\n- [ ] 不把花束写成有治疗、治愈疾病作用\n- [ ] 不写全网最低价';
    const r = neutralizeNegatedChecklist(src);
    expect(r.rewritten).toBe(2);
    expect(r.text).not.toMatch(/治愈|最低价/);
    expect(r.text).toContain('- [ ] 图片有授权');
    expect(r.text.match(/核对：没有夸大功效/g)).toHaveLength(1);
  });
  it('实测原句：全文无…治愈、未宣称…稳赚', () => {
    const src = '- [ ] 全文无医疗、治愈类功效表述\n- [ ] 未宣称任何“稳赚”“保本保收益”类效果\n- [ ] 价格写清楚';
    const r = neutralizeNegatedChecklist(src);
    expect(r.rewritten).toBe(2);
    expect(r.text).not.toMatch(/治愈|稳赚|保本/);
    expect(r.text).toContain('- [ ] 价格写清楚');
  });
  it('清单里没有否定词的风险句不改（照常被合规检查拦下）', () => {
    const src = '- [ ] 强调本品能治愈感冒';
    expect(neutralizeNegatedChecklist(src).text).toBe(src);
  });
  it('正文里的同样句子不动（仍交给合规检查）', () => {
    const src = '这束花能治愈疾病\n不把花写成能治愈疾病';
    expect(neutralizeNegatedChecklist(src)).toEqual({ text: src, rewritten: 0 });
  });
  it('不含风险原词的否定清单项保留', () => {
    const src = '- [ ] 不添加资料里没有的促销';
    expect(neutralizeNegatedChecklist(src).text).toBe(src);
  });
});
