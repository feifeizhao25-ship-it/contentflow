export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8" aria-busy="true" aria-live="polite">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-zinc-200" />
      <div className="h-4 w-80 animate-pulse rounded bg-zinc-100" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-32 animate-pulse rounded-2xl bg-zinc-100" />
        <div className="h-32 animate-pulse rounded-2xl bg-zinc-100" />
      </div>
      <p className="text-sm text-zinc-700">正在加载爆款实验室，请稍候。</p>
    </div>
  );
}
