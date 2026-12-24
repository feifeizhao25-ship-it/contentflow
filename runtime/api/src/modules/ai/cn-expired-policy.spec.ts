import { readFileSync } from 'fs';
import { join } from 'path';
import { policyRecordExpired } from './rag-policy.service';

describe('清朗虚假人设专项', () => {
  const record = JSON.parse(readFileSync(join(__dirname, '../../../data/rag_cache/cac-qinglang-false-persona-2026.json'), 'utf8'));

  it('专项过期后仍保留正文，授权启用并附加时效角标，不自动延期', () => {
    expect(record.review_status).toBe('已启用');
    expect(record.published).toBe(true);
    expect(record.authorization_source).toBe('owner_approved');
    expect(record.freshness_badge).toBe('已过专项期');
    expect(record.auto_extend).toBe(false);
    expect(record.expires_at.startsWith('2026-12-01')).toBe(true);
    expect(String(record.content).length).toBeGreaterThan(20);
    expect(policyRecordExpired(record, Date.parse('2026-12-13T00:00:00+08:00'))).toBe(true);
  });

  it('过期状态不会因为把 published 改成 true 就重新生效', () => {
    expect(policyRecordExpired({ ...record, published: true, review_status: '已过期·待复核人决定' })).toBe(true);
    expect(policyRecordExpired({ review_status: 'verified', expires_at: '2026-12-01T00:00:00+08:00' }, Date.parse('2026-12-02T00:00:00+08:00'))).toBe(true);
    expect(policyRecordExpired({ review_status: 'verified' }, Date.parse('2026-12-13T00:00:00+08:00'))).toBe(false);
  });
});
