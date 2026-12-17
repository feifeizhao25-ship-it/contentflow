import { HttpStatus } from '@nestjs/common';
import { classifyPublicError } from './error-catalog';
import { publishQuotaExceededException, quotaExceededException } from './quota-error';

describe('发布额度与 AI 额度的错误码', () => {
  it('发布次数用完返回 PUBLISH_MONTHLY_QUOTA，AI 额度用完仍是 AI_MONTHLY_QUOTA', () => {
    const publish = publishQuotaExceededException();
    expect(publish.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(publish.getResponse()).toMatchObject({
      error: 'PUBLISH_MONTHLY_QUOTA',
      code: 'PUBLISH_MONTHLY_QUOTA',
      message: expect.stringContaining('本月发布次数已达上限'),
    });
    const ai = quotaExceededException();
    expect(ai.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(ai.getResponse()).toMatchObject({ error: 'AI_MONTHLY_QUOTA' });
    expect((ai.getResponse() as { error?: string }).error).not.toBe('PUBLISH_MONTHLY_QUOTA');
    expect(classifyPublicError(429, 'PUBLISH_MONTHLY_QUOTA', '')).toBe('QUOTA_EXHAUSTED');
    expect(classifyPublicError(429, 'AI_MONTHLY_QUOTA', '')).toBe('QUOTA_EXHAUSTED');
  });
});
