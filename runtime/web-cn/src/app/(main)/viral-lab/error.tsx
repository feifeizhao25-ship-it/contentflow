'use client';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-2xl font-black text-zinc-950">这一页暂时打不开</h1>
      <p className="mt-3 text-sm leading-6 text-zinc-700">页面遇到问题，你的内容没有被发布。可以重试，或返回工作台。</p>
      <div className="mt-6 flex justify-center gap-3">
        <button type="button" className="rounded-xl bg-zinc-900 px-4 py-2 text-white" onClick={reset}>重新加载</button>
        <a href="/studio" className="rounded-xl px-4 py-2 text-sm font-semibold" style={{ color: '#18181b', backgroundColor: '#e4e4e7' }}>返回工作台</a>
      </div>
    </div>
  );
}
