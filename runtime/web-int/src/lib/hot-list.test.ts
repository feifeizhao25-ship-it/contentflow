import { parseHotList } from './hot-list';

it('keeps an empty list and the server reason when no source is connected', () => {
  const view = parseHotList({
    available: false,
    topics: [],
    message: 'No hot-topic source is connected. This list stays empty. Nothing is invented.',
  });
  expect(view.topics).toEqual([]);
  expect(view.message).toMatch(/Nothing is invented/);
});

it('does not invent a score when a topic is present', () => {
  const view = parseHotList({ topics: [{ topic: 'A real headline', heat: 99 }] });
  expect(view.topics).toEqual(['A real headline']);
  expect(JSON.stringify(view)).not.toMatch(/99/);
});
