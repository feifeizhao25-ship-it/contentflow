import { readFileSync } from 'fs';
import { join } from 'path';
import { policyRecordExpired } from './rag-policy.service';

describe('清朗虚假人设专项', () => {
  const record = JSON.parse(readFileSync(join(__dirname, '../../../data/rag_cache/cac-qinglang-false-persona-2026.json'), 'utf8'));

  it('标成已过期·待复核人决定，不删除，不自动延期，也不发布', () => {
    expect(record.review_status).toBe('已过期·待复核人决定');
    expect(record.published).toBe(false);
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
