'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api-client';

const JUMPS = [
  { href: '/studio', label: '去创作' },
  { href: '/viral-lab', label: '去爆款实验室' },
  { href: '/contents', label: '去内容库' },
  { href: '/publish', label: '去发布' },
  { href: '/schedule', label: '去日历' },
  { href: '/analytics', label: '去数据' },
  { href: '/inbox', label: '去互动收件箱' },
  { href: '/team-board', label: '去团队产出看板' },
  { href: '/settings', label: '去设置' },
  { href: '/persona', label: '去品牌人设' },
];

const SHORTCUTS = [
  ['⌘K 或 Ctrl+K', '打开命令面板'],
  ['Esc', '关闭命令面板'],
  ['新建', '去创作工作室'],
];

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [titles, setTitles] = useState<Array<{ id: string; title: string }>>([]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => {
      const q = query.trim();
      if (!q) { setTitles([]); return; }
      apiClient.get<any>(`/contents?keyword=${encodeURIComponent(q)}&pageSize=8`).then((res) => {
        const rows = Array.isArray(res?.contents) ? res.contents : [];
        setTitles(rows.map((row: any) => ({ id: String(row.id), title: String(row.title || '未命名内容') })));
      }).catch(() => setTitles([]));
    }, 200);
    return () => window.clearTimeout(handle);
  }, [open, query]);

  const jumps = useMemo(() => JUMPS.filter((item) => !query.trim() || item.label.includes(query.trim())), [query]);

  if (!open) {
    return (
      <button type="button" className="hidden rounded-full px-3 py-1 text-sm text-zinc-500 md:inline" onClick={() => setOpen(true)}>
        搜索或跳转
      </button>
    );
  }

  const go = (href: string) => { setOpen(false); setQuery(''); router.push(href); };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4" role="dialog" aria-label="命令面板" onClick={() => setOpen(false)}>
      <div className="mt-16 w-full max-w-lg rounded-2xl bg-white p-4 text-zinc-900" onClick={(event) => event.stopPropagation()}>
        <input autoFocus aria-label="命令" className="w-full rounded-xl border border-zinc-200 px-3 py-2" placeholder="搜索内容或跳转" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="mt-3 space-y-1 text-sm">
          <button type="button" className="block w-full rounded-lg px-2 py-1 text-left hover:bg-zinc-100" onClick={() => go('/studio')}>新建内容</button>
          {jumps.map((item) => <button key={item.href} type="button" className="block w-full rounded-lg px-2 py-1 text-left hover:bg-zinc-100" onClick={() => go(item.href)}>{item.label}</button>)}
          {titles.length === 0 && query.trim() ? <p className="px-2 text-zinc-500">没有匹配的内容</p> : titles.map((item) => (
            <button key={item.id} type="button" className="block w-full rounded-lg px-2 py-1 text-left hover:bg-zinc-100" onClick={() => go(`/contents?keyword=${encodeURIComponent(item.title)}`)}>{item.title}</button>
          ))}
        </div>
        <ul className="mt-4 space-y-1 border-t border-zinc-100 pt-3 text-xs text-zinc-500">
          {SHORTCUTS.map(([key, label]) => <li key={key}>{key} · {label}</li>)}
        </ul>
      </div>
    </div>
  );
}
