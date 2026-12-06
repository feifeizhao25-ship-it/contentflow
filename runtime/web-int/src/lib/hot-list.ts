export interface HotListView {
  message: string;
  topics: string[];
}

const EMPTY = 'No hot-topic source is connected. This list stays empty. Nothing is invented.';

export function parseHotList(payload: unknown): HotListView {
  const body = payload && typeof payload === 'object' && 'data' in (payload as object)
    ? (payload as { data?: unknown }).data
    : payload;
  const row = body && typeof body === 'object' ? body as { message?: unknown; topics?: unknown } : {};
  const topics = Array.isArray(row.topics)
    ? row.topics.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const topic = (item as { topic?: unknown }).topic;
        return typeof topic === 'string' && topic.trim() ? [topic.trim()] : [];
      })
    : [];
  const message = typeof row.message === 'string' && row.message.trim() ? row.message.trim() : EMPTY;
  return { message: topics.length ? '' : message, topics };
}
