'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { libraryApi, tryLoad, type HomeCardData } from '@/lib/library-live';

/** 工作台首页的一张卡：只有规则库有新增/更新、或者和你的账号很贴近时才出现，其它时候什么都不显示。 */
export function LibraryHomeCard() {
    const [card, setCard] = useState<HomeCardData | null>(null);
    const [emptyReason, setEmptyReason] = useState<string | null>(null);
    useEffect(() => {
        let alive = true;
        void tryLoad(() => libraryApi.homeCard()).then((r) => {
            if (!alive) return;
            setCard(r?.card ?? null);
            setEmptyReason((r as { empty_reason?: string } | null)?.empty_reason ?? null);
        });
        return () => {
            alive = false;
        };
    }, []);
    // 第3轮实测：13 条资料全部待审核时卡片整周为空。待审核内容仍不展示，只说明原因，不放占位内容。
    if (!card && emptyReason === 'no_reviewed_entries') {
        return (
            <div className="rounded-[24px] border border-indigo-100 bg-indigo-50/40 px-5 py-3" data-testid="library-home-empty">
                <p className="text-xs font-bold text-indigo-700">规则库 · 为你推荐</p>
                <p className="mt-1 text-sm text-zinc-600 leading-6">规则资料正在等待人工审核，审核通过后会按你的行业和平台在这里推荐。生成内容时的合规检查照常进行。</p>
            </div>
        );
    }
    if (!card) return null;
    return (
        <Link href={card.href} className="block rounded-[24px] border border-indigo-100 bg-indigo-50/60 px-5 py-4" data-testid="library-home-card">
            <p className="text-xs font-bold text-indigo-700">规则库 · 为你推荐</p>
            <p className="mt-1 font-bold text-zinc-900 leading-snug">{card.title}</p>
            <p className="mt-1 text-sm text-zinc-600 leading-6 line-clamp-2">{card.description}</p>
            <p className="mt-2 text-xs text-indigo-700">为什么推荐：{card.reason}</p>
        </Link>
    );
}
