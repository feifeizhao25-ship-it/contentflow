'use client';

import { useEffect } from 'react';

export default function Error({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F7FB] px-4">
            <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
                <h2 className="text-xl font-semibold text-zinc-900">这一页暂时打不开</h2>
                <p className="mt-2 text-sm leading-6 text-zinc-600">请重新加载。你的内容没有被发布。</p>
                <button
                    type="button"
                    onClick={reset}
                    className="mt-5 h-11 rounded-xl bg-[#4F46E5] px-5 text-sm font-semibold text-white"
                >
                    重新加载
                </button>
                {error.digest ? <p className="mt-4 text-xs text-zinc-500">错误编号：{error.digest}</p> : null}
            </div>
        </div>
    );
}
