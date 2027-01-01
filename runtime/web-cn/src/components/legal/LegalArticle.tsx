import type { ReactNode } from 'react';
import Link from 'next/link';

export function LegalArticle({
  title,
  updated,
  toc,
  children,
}: {
  title: string;
  updated: string;
  toc: Array<{ id: string; label: string }>;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#F6F7FB] px-4 py-12 text-slate-800">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[220px_minmax(0,680px)]">
        <nav aria-label="目录" className="cn-card hidden h-fit p-4 lg:block">
          <p className="text-sm font-semibold">目录</p>
          <ul className="mt-3 space-y-2 text-sm">
            {toc.map((item) => (
              <li key={item.id}><a href={`#${item.id}`} className="text-indigo-700 hover:underline">{item.label}</a></li>
            ))}
          </ul>
        </nav>
        <article className="cn-card p-6 sm:p-10">
          <Link href="/" className="text-sm font-bold text-indigo-600">← 返回多端燕</Link>
          <h1 className="cn-h1 mt-6">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">{updated}</p>
          <div className="mt-8 space-y-4">{children}</div>
        </article>
      </div>
    </main>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="cn-inset p-4">
      <h2 className="text-xl font-bold text-slate-950">{title}</h2>
      <div className="mt-2 max-w-[680px] leading-7">{children}</div>
    </section>
  );
}
