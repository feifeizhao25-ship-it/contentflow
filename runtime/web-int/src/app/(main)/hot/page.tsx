'use client';

import { useEffect, useState } from 'react';
import { parseHotList } from '@/lib/hot-list';

export default function HotPage() {
  const [message, setMessage] = useState('No hot-topic source is connected. This list stays empty. Nothing is invented.');
  const [topics, setTopics] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    fetch('/api/v1/hot/list', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (!alive || !body) return;
        const view = parseHotList(body);
        setTopics(view.topics);
        if (view.message) setMessage(view.message);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  return (
    <main className="shell">
      <div className="eyebrow">Topics</div>
      <h1>No invented trend list.</h1>
      <p>A licensed source can be configured later. Until then this page stays empty.</p>
      {topics.length === 0
        ? <p data-testid="hot-empty">{message}</p>
        : <ul>{topics.map((topic) => <li key={topic}>{topic}</li>)}</ul>}
    </main>
  );
}
