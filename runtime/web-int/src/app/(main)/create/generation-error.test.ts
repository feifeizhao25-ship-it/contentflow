import { ERROR_CATALOG as apiCatalog } from '../../../../../api/src/common/error-catalog';
import { ERROR_CATALOG } from '@/lib/error-catalog';
import { AI_PRODUCT_DAILY_LIMIT_MESSAGE, describeGenerationFailure } from './generation-error';

describe('create page error copy', () => {
  it('uses the same English sentences as the API catalog', () => {
    for (const key of Object.keys(apiCatalog) as Array<keyof typeof apiCatalog>) {
      expect(ERROR_CATALOG[key].en).toBe(apiCatalog[key].en);
    }
  });

  it('does not use the outage sentence for a compliance block or a refused request', () => {
    const compliance = describeGenerationFailure(400, { error: { code: 'CONTENT_COMPLIANCE_BLOCKED', message: 'Blocked by the compliance check.', stage: 'brief' } });
    const refused = describeGenerationFailure(400, { error: { code: 'REQUEST_NOT_ALLOWED', message: String.fromCharCode(0x4e0d, 0x80fd, 0x5904, 0x7406, 0x8fd9, 0x4e2a, 0x8bf7, 0x6c42) } });
    const outage = describeGenerationFailure(502, { error: { code: 'BAD_GATEWAY', message: 'Generation is unavailable right now. Your brief is preserved; please try again later.' } });
    expect(compliance.kind).toBe('blocked');
    expect(refused.kind).toBe('blocked');
    expect(outage.kind).toBe('outage');
    if (compliance.kind === 'blocked') expect(compliance.message).toBe('Blocked by the compliance check.');
    if (refused.kind === 'blocked') expect(refused.message).toBe(ERROR_CATALOG.REQUEST_NOT_ALLOWED.en);
    if (outage.kind === 'outage') expect(outage.message).toBe(ERROR_CATALOG.SERVICE_UNAVAILABLE.en);
    expect(outage.message).not.toBe(refused.message);
    expect(outage.message).not.toBe(compliance.kind === 'blocked' ? compliance.message : '');
  });

  it('keeps sign-in, quota and missing configuration apart', () => {
    expect(describeGenerationFailure(401, { error: { code: 'UNAUTHORIZED' } }).message).toBe(ERROR_CATALOG.AUTHENTICATION_REQUIRED.en);
    expect(describeGenerationFailure(429, { error: { code: 'AI_MONTHLY_QUOTA', message: 'Monthly allowance reached.' } }).message).toBe('Monthly allowance reached.');
    expect(describeGenerationFailure(429, { error: { code: 'PUBLISH_MONTHLY_QUOTA', message: 'Monthly publish allowance reached.' } })).toMatchObject({ kind: 'quota', message: 'Monthly publish allowance reached.' });
    expect(describeGenerationFailure(503, { error: { code: 'NOT_CONFIGURED' } }).message).toBe(ERROR_CATALOG.NOT_CONFIGURED.en);
  });

  it('answers the product daily cap with one fixed sentence: used up today, try tomorrow', () => {
    const failure = describeGenerationFailure(503, { error: { code: 'AI_PRODUCT_DAILY_LIMIT', message: 'The AI service has reached its daily limit. Please try again tomorrow.' } });
    expect(failure.kind).toBe('daily_limit');
    expect(failure.message).toBe(AI_PRODUCT_DAILY_LIMIT_MESSAGE);
    expect(failure.message).toMatch(/today/i);
    expect(failure.message).toMatch(/tomorrow/i);
    // Not the outage sentence, not the monthly allowance sentence.
    expect(failure.message).not.toBe(ERROR_CATALOG.SERVICE_UNAVAILABLE.en);
    expect(failure.message).not.toBe(ERROR_CATALOG.QUOTA_EXHAUSTED.en);
  });

  it('never shows an amount or the API text for the daily cap, and keeps plain 503 as an outage', () => {
    const failure = describeGenerationFailure(503, { error: { code: 'AI_PRODUCT_DAILY_LIMIT', message: 'Spent $123.45 of the $100 limit.' } });
    expect(failure.message).not.toMatch(/[$\u00a5\uffe5\u20ac\u00a3]|\d/);
    expect(failure.message).not.toMatch(/retry/i);
    expect(failure.message).not.toMatch(/spent|limit\.$/i);
    expect(describeGenerationFailure(503, { error: { code: 'AI_UNAVAILABLE' } }).kind).toBe('outage');
  });

  it('answers the tenant daily budget (429 AI_DAILY_LIMIT) with the same fixed sentence, never an amount', () => {
    const failure = describeGenerationFailure(429, { error: { code: 'AI_DAILY_LIMIT', message: 'Spent $123.45 of the $100 limit.' } });
    expect(failure.kind).toBe('daily_limit');
    expect(failure.message).toBe(AI_PRODUCT_DAILY_LIMIT_MESSAGE);
    expect(failure.message).not.toMatch(/[$\u00a5\uffe5\u20ac\u00a3]|\d/);
  });
});
