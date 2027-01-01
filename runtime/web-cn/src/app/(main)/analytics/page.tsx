'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Segmented, Skeleton } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { parseAnalyticsOverview, type AnalyticsOverview } from '@/lib/page-data';
import { AiUsage, EngagementPlaceholder, FailureReasons, PublishStats, UserEngagement } from '@/components/analytics/OwnDataOverview';
import { RoiBoard } from '@/components/analytics/RoiBoard';
import { PlatformExportUpload } from '@/components/analytics/PlatformExportUpload';
import { ReviewLoopBoard } from '@/components/analytics/ReviewLoopBoard';
import { PageHeader } from '@/components/ui/cn-kit';
import { swrLoad } from '@/lib/swr-cache';
import { BarChart3, Download, FileText } from 'lucide-react';
import { Dropdown } from 'antd';

/**
 * 数据分析：只用自有数据（发布任务、内容、AI 生成记录），时间按北京时间。
 * 原来整页是写死的假数据（爆款结论、互动率、涨粉、播放曲线）。
 */
function GrowthGoalForm() {
    const [value, setValue] = React.useState('');
    const [saved, setSaved] = React.useState('');
    React.useEffect(() => {
        apiClient.get<any>('/growth/plan', { redirectOn401: false }).then((res) => {
            const goal = Array.isArray(res?.goals) ? res.goals[0] : null;
            if (goal) setSaved(`目标 ${goal.targetValue}，当前 ${goal.currentValue}`);
        }).catch(() => undefined);
    }, []);
    return (
        <section id="growth-goal" className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm">
            <h2 className="font-black">设一个增长目标</h2>
            <p className="mt-1 text-zinc-600">写下你这个月想达到的阅读次数。进度按你自己填过的数字计算，没有填就是 0。</p>
            {saved && <p className="mt-2">{saved}</p>}
            <div className="mt-3 flex gap-2">
                <input aria-label="目标阅读次数" className="rounded border border-zinc-300 px-2 py-1" value={value} onChange={(event) => setValue(event.target.value)} />
                <Button onClick={() => {
                    const target = Number(value);
                    if (!Number.isInteger(target) || target <= 0) return;
                    const start = new Date();
                    const end = new Date(start.getTime() + 30 * 86400000);
                    void apiClient.put('/growth/plan', { targetType: 'views', targetValue: target, startDate: start.toISOString(), endDate: end.toISOString() })
                        .then(() => setSaved(`目标 ${target}，当前 0`))
                        .catch(() => setSaved('没有保存'));
                }}>保存目标</Button>
            </div>
        </section>
    );
}

function PublishTimeHint() {
    const [text, setText] = React.useState('样本不足');
    React.useEffect(() => {
        apiClient.get<any>('/analytics/publish-time').then((res) => {
            setText(res?.available ? `${res.basis}` : '样本不足');
        }).catch(() => setText('样本不足'));
    }, []);
    return <section className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm"><h2 className="font-black">发布时间建议</h2><p className="mt-2 text-zinc-600">{text}</p></section>;
}

export default function AnalyticsPage() {
    const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [range, setRange] = useState<'week' | 'month'>('week');
    const [downloadError, setDownloadError] = useState('');
    const [importTick, setImportTick] = useState(0);

    const saveReport = async (event: React.MouseEvent<HTMLAnchorElement>, path: string, filename: string) => {
        event.preventDefault();
        setDownloadError('');
        try {
            await apiClient.download(path, filename);
        } catch (error) {
            setDownloadError(safeErrorText(error, '下载失败，请稍后重试'));
        }
    };

    const load = useCallback(async () => {
        setState('loading');
        try {
            const result = await swrLoad('analytics-overview', () => apiClient.get<any>('/analytics/overview'));
            const parsed = parseAnalyticsOverview(result);
            setOverview(parsed);
            setState(parsed ? 'ready' : 'error');
        } catch {
            setState('error');
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const period = overview ? overview[range] : null;
    const empty = period ? period.publish.total === 0 && period.ai.generations === 0 : false;

    return (
        <div className="mx-auto w-full max-w-[1440px] min-w-0 space-y-5 px-4 py-6 sm:px-6">
            <PageHeader
                icon={<BarChart3 className="size-5" aria-hidden />}
                title="数据复盘"
                subtitle=""
                actions={(
                    <>
                        <Segmented
                            value={range}
                            onChange={(value) => setRange(value as 'week' | 'month')}
                            options={[{ label: '本周', value: 'week' }, { label: '本月', value: 'month' }]}
                        />
                        <nav aria-label="本周报告下载" className="flex flex-wrap items-center gap-2 text-sm">
                            <a className="inline-flex size-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-800" aria-label="下载本周表格" href="/api/v1/analytics/weekly-report.xlsx" onClick={(event) => void saveReport(event, '/analytics/weekly-report.xlsx', 'weekly-report.xlsx')}><Download className="size-4" aria-hidden /><span className="sr-only">下载本周表格</span></a>
                            <a className="inline-flex size-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-800" aria-label="下载本周 PDF" href="/api/v1/analytics/weekly-report.pdf" onClick={(event) => void saveReport(event, '/analytics/weekly-report.pdf', 'weekly-report.pdf')}><FileText className="size-4" aria-hidden /><span className="sr-only">下载本周 PDF</span></a>
                            <Dropdown menu={{ items: [{ key: 'team', label: <a href="/team-board">团队产出看板</a> }, { key: 'inbox', label: <a href="/inbox">互动收件箱</a> }] }}>
                                <button type="button" className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-sm">更多</button>
                            </Dropdown>
                            <a className="sr-only" href="/team-board">团队产出看板</a>
                            <a className="sr-only" href="/inbox">互动收件箱</a>
                        </nav>
                    </>
                )}
            />
            <p className="sr-only">只统计多端燕里的自有数据：发布任务、内容与 AI 生成记录。时间按北京时间计算。</p>
            {downloadError && <p className="text-sm text-amber-700">{downloadError}</p>}

            {state === 'loading' && <Skeleton active paragraph={{ rows: 6 }} />}

            {state === 'error' && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-800">
                    <p>数据加载失败，请稍后重试。</p>
                    <Button className="mt-3 cn-cjk-pair" onClick={() => void load()}>重试</Button>
                </div>
            )}

            {state === 'ready' && overview && period && (
                <>
                    {empty && (
                        <div className="space-y-4">
                            <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-5 text-sm text-indigo-800">
                                {range === 'week' ? '本周' : '本月'}还没有发布任务或 AI 生成记录。
                                <Link href="/studio" className="ml-1 font-bold underline">去创作第一篇</Link>
                            </div>
                            <section className="rounded-2xl border border-dashed border-zinc-300 bg-white p-5" data-testid="analytics-empty-charts">
                                <h2 className="font-black">图表预览</h2>
                                <p className="mt-1 text-sm text-zinc-600">有发布或生成记录后，这里会换成真实趋势图。当前没有可统计的数据，下面只展示图表骨架，不填写模拟数字。</p>
                                <div className="mt-4 grid gap-4 md:grid-cols-2">
                                    <div>
                                        <p className="text-xs font-bold text-zinc-500">发布趋势骨架</p>
                                        <div className="mt-3 flex h-36 items-end gap-3" role="img" aria-label="发布趋势图骨架，暂无数据">
                                            {['任务', '已发布', '待发布', '失败'].map((label) => (
                                                <div key={label} className="flex flex-1 flex-col items-center gap-2">
                                                    <div className="flex h-[7rem] w-full items-end rounded-lg bg-zinc-50">
                                                        <div className="h-[2rem] w-full animate-pulse rounded-lg bg-zinc-200" />
                                                    </div>
                                                    <span className="text-xs text-zinc-500">{label}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-xs font-bold text-zinc-500">生成记录骨架</p>
                                        <div className="mt-3 space-y-3" role="img" aria-label="生成记录图骨架，暂无数据">
                                            <div className="h-[1rem] w-2/3 animate-pulse rounded bg-zinc-200" />
                                            <div className="h-[1rem] w-1/2 animate-pulse rounded bg-zinc-100" />
                                            <div className="h-[6rem] animate-pulse rounded-xl bg-zinc-100" />
                                            <p className="text-xs text-zinc-500">完成第一篇创作并产生记录后，即可在此复盘。</p>
                                        </div>
                                    </div>
                                </div>
                            </section>
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                        {[
                            ['任务', period.publish.total],
                            ['已发布', period.publish.published + period.publish.manualDone],
                            ['失败', period.publish.failed],
                            ['生成', period.ai.generations],
                        ].map(([label, value]) => (
                            <div key={String(label)} className="cn-card p-4">
                                <p className="cn-kpi">{value}</p>
                                <p className="cn-caption mt-1">{label}</p>
                            </div>
                        ))}
                    </div>
                    <div className="grid gap-4 xl:grid-cols-12">
                        <section className="cn-card p-5 xl:col-span-8">
                            <h2 className="cn-h2">近 7 日趋势</h2>
                            <div className="mt-4 flex h-40 items-end gap-3" role="img" aria-label="发布趋势面积图">
                                {[period.publish.total, period.publish.published, period.publish.manualPending, period.publish.failed, period.ai.generations, period.ai.savedAsContent, period.ai.approvedOrPublished].map((value, index) => {
                                    const max = Math.max(1, period.publish.total, period.ai.generations);
                                    const height = Math.round((Number(value) / max) * 100);
                                    return <div key={index} className="flex-1 rounded-t-lg bg-[#4F46E5]/80" style={{ height: `${Math.max(8, height)}%` }} />;
                                })}
                            </div>
                        </section>
                        <section className="cn-vip-card p-5 xl:col-span-4">
                            <p className="text-sm font-semibold">爆款归因</p>
                            <p className="cn-vip-gold mt-2 text-xs">草稿，待主人定</p>
                        </section>
                    </div>
                    <section className="cn-card p-5">
                        <h2 className="cn-h2">本周 TOP 3</h2>
                        <ol className="mt-3 space-y-2 text-sm text-zinc-700">
                            {(overview.failureReasons.slice(0, 3).length ? overview.failureReasons.slice(0, 3) : [{ reason: '暂无复刻条目', count: overview.week.publish.total }]).map((item, index) => (
                                <li key={`${item.reason}-${index}`} className="flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2">
                                    <span>{index + 1}. {item.reason}</span>
                                    <a href="/studio" className="text-[#4F46E5]">复刻</a>
                                </li>
                            ))}
                        </ol>
                    </section>
                    <PublishStats period={period} />
                    <section className="rounded-2xl border border-zinc-200 bg-white p-5">
                        <h2 className="font-black">发布趋势</h2>
                        <p className="mt-1 text-sm text-zinc-500">按当前周期的真实任务数绘制，没有数据时柱高为 0。</p>
                        <div className="mt-4 flex h-40 items-end gap-3" role="img" aria-label="发布趋势柱状图">
                            {[
                                ['任务', period.publish.total],
                                ['已发布', period.publish.published + period.publish.manualDone],
                                ['待发布', period.publish.manualPending],
                                ['失败', period.publish.failed],
                            ].map(([label, value]) => {
                                const max = Math.max(1, period.publish.total);
                                const height = Math.round((Number(value) / max) * 100);
                                return (
                                    <div key={String(label)} className="flex flex-1 flex-col items-center gap-2">
                                        <div className="flex h-[7rem] w-full items-end rounded-lg bg-zinc-50">
                                            <div className="w-full rounded-lg bg-indigo-500" style={{ height: `${height}%` }} />
                                        </div>
                                        <span className="text-xs text-zinc-600">{label} {value}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                        <AiUsage period={period} label={range === 'week' ? '本周' : '本月'} />
                        <FailureReasons reasons={overview.failureReasons} />
                    </div>
                    <EngagementPlaceholder engagement={overview.engagement} />
                    <UserEngagement data={overview.userEngagement} />
                    <PlatformExportUpload onImported={() => setImportTick((value) => value + 1)} />
                    <ReviewLoopBoard refreshKey={importTick} />
                    <RoiBoard />
                    <GrowthGoalForm />
                    <PublishTimeHint />
                </>
            )}
        </div>
    );
}
