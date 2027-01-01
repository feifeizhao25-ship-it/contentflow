export default function Loading() {
    return (
        <div className="mx-auto max-w-5xl space-y-4 px-4 py-8" aria-busy="true" aria-live="polite">
            <div className="h-8 w-40 animate-pulse rounded-lg bg-zinc-200" />
            <div className="h-28 animate-pulse rounded-2xl bg-white" />
            <div className="grid gap-3 md:grid-cols-3">
                <div className="h-24 animate-pulse rounded-2xl bg-white" />
                <div className="h-24 animate-pulse rounded-2xl bg-white" />
                <div className="h-24 animate-pulse rounded-2xl bg-white" />
            </div>
            <p className="text-sm text-zinc-500">正在加载，请稍候。</p>
        </div>
    );
}
