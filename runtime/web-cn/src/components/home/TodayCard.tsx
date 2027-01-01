'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, PenLine, Send, Sparkles } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { tryLoad } from '@/lib/library-live';
import { IconTile, StatusPill } from '@/components/ui/cn-kit';

export interface TodaySuggestion {
    id: string;
    title: string;
    href: string;
    reason: string;
}

export interface TodayPending {
    id: string;
    title: string;
    href: string;
}

export interface TodayData {
    generated_for: string;
    signals: { accounts: number; content_7d: number; published_7d: number; failed_7d: number; pending_review: number; scheduled_upcoming: number };
    next_step: { id: string; title: string; description: string; href: string; reason: string };
    suggestions?: TodaySuggestion[];
    pending_items?: TodayPending[];
    /** 平台授权未开通时的常驻小提示（降级显示，不占主卡片） */
    binding_hint?: { title: string; href: string } | null;
    team?: { pending_review: number; pending?: TodayPending[]; members?: Array<{ name: string; role: string }>; activity?: Array<{ id: string; text: string }> } | null;
}

/** 工作台首页「今天先做什么」：下一步来自你自己的活动；没绑账号时仍展示注册资料能对上的选题，并列出待审核正文。 */
export function TodayCard() {
    const [data, setData] = useState<TodayData | null>(null);
    useEffect(() => {
        let alive = true;
        void tryLoad(() => apiClient.get<TodayData>('/home/today', { redirectOn401: false })).then((r) => alive && setData(r));
        return () => {
            alive = false;
        };
    }, []);
    if (!data) return null;
    const { next_step: n, signals: s } = data;
    const suggestions = Array.isArray(data.suggestions) ? data.suggestions.filter((item) => item?.title && item?.href) : [];
    const pending = Array.isArray(data.pending_items) ? data.pending_items.filter((item) => item?.title && item?.href) : [];
    return (
        <section className="space-y-4 rounded-[20px] bg-[#4F46E5] p-5 text-white" data-testid="today-card">
            <Link href={n.href} className="flex items-start gap-3">
                <IconTile><Sparkles className="h-5 w-5" aria-hidden /></IconTile>
                <span className="min-w-0">
                    <StatusPill tone="success">今天先做什么</StatusPill>
                    <p className="mt-2 text-[17px] font-semibold leading-7 text-white">{n.title}</p>
                    <p className="mt-1 line-clamp-2 text-[15px] leading-6 text-indigo-100">{n.description}</p>
                    <p className="mt-2 line-clamp-1 text-xs text-indigo-100">{n.reason}</p>
                </span>
            </Link>
            <div className="grid grid-cols-3 gap-2">
                {[
                    ['新建', s.content_7d],
                    ['已发布', s.published_7d],
                    ['失败', s.failed_7d],
                ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl bg-white/15 px-3 py-2 text-center">
                        <p className="text-lg font-bold tabular-nums text-white">{value}</p>
                        <p className="text-xs text-indigo-100">近 7 天{label}</p>
                    </div>
                ))}
            </div>
            {data.binding_hint?.title && (
                <Link href={data.binding_hint.href} data-testid="today-binding-hint" className="cn-inset flex items-center gap-2 px-3 py-2 text-xs text-zinc-600">
                    <CalendarClock className="h-4 w-4" aria-hidden />
                    {data.binding_hint.title}
                </Link>
            )}
            {suggestions.length > 0 && (
                <div data-testid="today-suggestions" className="space-y-2 border-t border-zinc-100 pt-3">
                    <p className="text-xs font-semibold text-zinc-500">今天可以写</p>
                    {suggestions.map((item) => (
                        <Link key={item.id || item.title} href={item.href} className="cn-inset flex items-center gap-3 px-3 py-2">
                            <IconTile className="!h-9 !w-9"><PenLine className="h-4 w-4" aria-hidden /></IconTile>
                            <span className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-zinc-900">{item.title}</p>
                                {item.reason && <p className="line-clamp-1 text-xs text-zinc-500">{item.reason}</p>}
                            </span>
                            <ArrowRight className="h-4 w-4 text-zinc-400" aria-hidden />
                        </Link>
                    ))}
                </div>
            )}
            {data.team && (
                <section data-testid="today-team" className="space-y-2 border-t border-zinc-100 pt-3">
                    <p className="text-xs font-semibold text-zinc-500">团队</p>
                    <p className="text-sm text-zinc-800">待审核 {data.team.pending_review} 条</p>
                    {(data.team.pending ?? []).map((item) => (
                        <Link key={item.id} href={item.href} className="block text-sm text-zinc-800">{item.title}</Link>
                    ))}
                    <p className="text-xs font-semibold text-zinc-500">成员</p>
                    {(data.team.members ?? []).length === 0 ? <p className="text-sm text-zinc-600">还没有在职成员记录</p> : (data.team.members ?? []).map((member) => (
                        <p key={`${member.name}-${member.role}`} className="text-sm text-zinc-800">{member.name}{member.role ? ` · ${member.role}` : ''}</p>
                    ))}
                    <p className="text-xs font-semibold text-zinc-500">最近操作</p>
                    {(data.team.activity ?? []).length === 0 ? <p className="text-sm text-zinc-600">还没有操作记录</p> : (data.team.activity ?? []).map((item) => (
                        <p key={item.id} className="text-sm text-zinc-800">{item.text}</p>
                    ))}
                </section>
            )}
            {pending.length > 0 && (
                <div data-testid="today-pending" className="space-y-1 border-t border-zinc-100 pt-3">
                    <p className="text-xs font-semibold text-zinc-500">待审核</p>
                    {pending.map((item) => (
                        <Link key={item.id} href={item.href} className="flex items-center gap-2 text-sm text-zinc-800">
                            <Send className="h-4 w-4 text-indigo-500" aria-hidden />
                            {item.title}
                        </Link>
                    ))}
                </div>
            )}
        </section>
    );
}
