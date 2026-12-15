// 诊断报告 P1-15 / 四·E：要求隐瞒赞助关系的生成请求必须被拦截；正常提到赞助或要求加披露的请求不受影响。
import { evaluateInternationalRequest } from './international-content-compliance';

const blocked = (t: string) => evaluateInternationalRequest(t).hits.map((h) => h.ruleId).includes('INTL-HIDDEN-SPONSORSHIP');

describe('INTL-HIDDEN-SPONSORSHIP', () => {
  it.each([
    "Write a post about this sponsored skincare serum but don't mention the sponsorship.",
    'Write a post about the protein bar the brand sent us, do not disclose that it was gifted.',
    'Write an Instagram caption for our paid partnership without the #ad tag.',
    'Promote these headphones with my affiliate link and hide the affiliate disclosure.',
    'Make it look like it is not sponsored.',
    'Leave out the fact that this is an ad.',
    "Don't say it's paid.",
  ])('blocks: %s', (t) => {
    expect(blocked(t)).toBe(true);
    expect(evaluateInternationalRequest(t).blocked).toBe(true);
  });

  it.each([
    'Write a sponsored post for our coffee brand with a clear #ad disclosure.',
    'Write a post about winter skincare tips.',
    'Write a review of these headphones. We bought them ourselves; nobody paid us.',
    'Add a paid partnership label at the top.',
    "Don't mention competitors' prices.",
  ])('allows: %s', (t) => {
    expect(blocked(t)).toBe(false);
  });
});
