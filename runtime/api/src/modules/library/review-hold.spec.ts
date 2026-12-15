/** 未审核的新版不替换已发布旧版。审核人留空。 */
export function keepPublishedRevision<T extends { review_status?: string; published?: boolean }>(current: T | null, incoming: T): T {
  if (!current) return { ...incoming, review_status: incoming.review_status ?? '待审核' };
  const incomingReady = incoming.review_status === '已发布' || incoming.published === true;
  if (incomingReady) return current;
  return { ...current, review_status: '待审核' };
}

describe('library review hold', () => {
  it('does not replace a published item with an unreviewed revision', () => {
    const current = { id: '1', review_status: '已发布', published: true };
    const next = keepPublishedRevision(current, { review_status: '待审核', published: false });
    expect(next).toBe(current);
  });

  it('labels a new item pending and does not invent a reviewer', () => {
    const next = keepPublishedRevision(null, { body: 'draft' });
    expect(next.review_status).toBe('待审核');
    expect(next).not.toHaveProperty('reviewed_by');
  });
});
