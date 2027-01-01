'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Drawer } from 'antd';
import { message, modal } from '@/lib/antd-app';
import { TaskFilterBar } from '@/components/publish/TaskFilterBar';
import { PublishTaskList, type PublishTaskRow } from '@/components/publish/PublishTaskList';
import { ComplianceReviewNotice } from '@/components/compliance/ComplianceReviewNotice';
import { PUBLISH_CHANNEL_NOTICE, WECHAT_MP_AUTH_HINT } from '@/lib/manual-publish';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { EMPTY_PUBLISH_FILTER, downloadPublishLog, summarizeRetry, type PublishFilter } from '@/lib/publish-filter';
import { PrePublishReportView } from '@/components/compliance/PrePublishReportView';
import { channelModeLabel, type OfficialChannelRow } from '@/lib/official-channel';
import { platformDisplay } from '@/lib/cn-display';
import { InfoDisclosure, PageHeader, PlatformGlyph, StatusPill } from '@/components/ui/cn-kit';
import { Monitor, Puzzle, Send } from 'lucide-react';

function PublishHealthCheck() {
    const [text, setText] = React.useState('');
    const [title, setTitle] = React.useState('');
    return (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm space-y-2">
            <h2 className="font-bold">发布前体检</h2>
            <p className="text-zinc-600">粘贴即将发布的标题和正文，生成体检报告。高危违法内容仍会拦截，发布仍需人工确认。</p>
            <input aria-label="待体检标题" className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 outline-none focus:border-indigo-500" placeholder="标题" value={title} onChange={(event) => setTitle(event.target.value)} />
            <textarea aria-label="待体检正文" className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 outline-none focus:border-indigo-500" rows={4} placeholder="正文" value={text} onChange={(event) => setText(event.target.value)} />
            <PrePublishReportView text={text} title={title} platform="xhs" onRewrite={setText} />
        </section>
    );
}

function WechatTools() {
    const [notice, setNotice] = React.useState('待配置');
    const [comments, setComments] = React.useState<string[]>([]);
    React.useEffect(() => {
        apiClient.get<any>('/publish/wechat-mp/comments').then((res) => {
            if (res?.available === false) setNotice(res.notice || '待配置');
            else setComments((res?.comments ?? []).map((item: { content: string }) => item.content));
        }).catch(() => setNotice('待配置'));
    }, []);
    return (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
            <h2 className="font-bold">公众号数据与留言</h2>
            <p className="mt-1 text-zinc-600">未配置公众号认证时显示待配置，数据改走人工回填。</p>
            <p className="mt-2">{comments.length ? comments.join('；') : notice}</p>
            <button type="button" className="mt-2 underline" onClick={() => void apiClient.post('/publish/wechat-mp/stats', {}).then((res: any) => setNotice(res?.available ? '已写入公众号接口数据' : `${res?.notice || '待配置'}，请人工回填`)).catch(() => setNotice('待配置，请人工回填'))}>拉取阅读与分享</button>
        </section>
    );
}

export default function PublishPage() {
    const [filter, setFilter] = useState<PublishFilter>(EMPTY_PUBLISH_FILTER);
    const [reloadKey, setReloadKey] = useState(0);
    const [failedIds, setFailedIds] = useState<string[]>([]);
    const [retrying, setRetrying] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [channelRows, setChannelRows] = useState<OfficialChannelRow[]>([]);
    const [channelOpen, setChannelOpen] = useState<OfficialChannelRow | null>(null);

    useEffect(() => {
        apiClient.get<any>('/publish/channels').then((res) => {
            const rows = res?.official?.channels;
            if (Array.isArray(rows)) setChannelRows(rows);
        }).catch((error) => {
            message.error(safeErrorText(error, '发布渠道状态暂时无法读取'));
        });
    }, []);

    const onLoaded = useCallback((tasks: PublishTaskRow[]) => {
        setFailedIds(tasks.filter((t) => t.status === 'failed').map((t) => t.id));
    }, []);

    const runBatchRetry = async () => {
        if (!failedIds.length) return;
        setRetrying(true);
        try {
            const result = await apiClient.post<any>('/publish/tasks/retry', { taskIds: failedIds });
            const summary = summarizeRetry(result);
            if (summary.failed.length) {
                modal.info({
                    title: summary.text,
                    content: (
                        <ul className="mt-2 list-disc pl-5 text-sm text-zinc-600">
                            {summary.failed.map((f) => <li key={f.reason}>{f.reason}（{f.count} 条）</li>)}
                        </ul>
                    ),
                    okText: '知道了',
                });
            } else {
                message.success(summary.text);
            }
            setReloadKey((k) => k + 1);
        } catch (error) {
            message.error(safeErrorText(error, '批量重试失败，请稍后再试'));
        } finally {
            setRetrying(false);
        }
    };

    const onBatchRetry = () => {
        modal.confirm({
            title: `重试当前列表中的 ${failedIds.length} 条失败任务？`,
            content: '每条任务会单独处理：平台通道未接通、授权失效的任务不会被重试，结果会逐条告诉你原因。',
            okText: '开始重试',
            cancelText: '取消',
            cancelButtonProps: { className: 'cn-cjk-pair' },
            onOk: () => runBatchRetry(),
        });
    };

    const onExport = async () => {
        setExporting(true);
        try {
            const { truncated } = await downloadPublishLog(filter);
            if (truncated) message.warning('记录较多，只导出了最新的 5000 条，请缩小日期范围分批导出');
            else message.success('发布日志已导出');
        } catch (error) {
            message.error(safeErrorText(error, '导出失败，请稍后重试'));
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="min-h-screen p-0 md:p-8 max-w-7xl mx-auto space-y-6 pb-20 min-w-0">
            <PageHeader
                icon={<Send className="h-5 w-5" aria-hidden />}
                title="发布中心"
                subtitle="确认渠道后，由你亲自发出内容。"
                actions={<a href="/studio" className="inline-flex h-10 items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white">新建发布</a>}
            />

            <InfoDisclosure summary="发布前请确认各平台方式 · 查看说明">
                <p>{PUBLISH_CHANNEL_NOTICE}</p>
            </InfoDisclosure>
            <section className="cn-card p-4 md:p-6">
                <h2 className="cn-h2">发布渠道状态</h2>
                {channelRows.length ? (
                    <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
                        {channelRows.map((row) => (
                            <button
                                key={row.platform}
                                type="button"
                                className="cn-inset flex min-w-0 items-center gap-3 p-3 text-left"
                                onClick={() => setChannelOpen(row)}
                            >
                                <PlatformGlyph platform={row.platform} />
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-semibold text-zinc-900">{platformDisplay(row.platform).name}</span>
                                    <StatusPill tone={row.mode === 'official_api_ready' ? 'success' : row.mode === 'official_api_unconfigured' ? 'warn' : 'brand'}>
                                        {row.mode === 'official_api_ready' ? '官方接口' : row.mode === 'official_api_unconfigured' ? '待配置' : '浏览器助手'}
                                    </StatusPill>
                                </span>
                            </button>
                        ))}
                    </div>
                ) : <p className="mt-3 text-sm text-zinc-600">正在读取各平台当前模式…</p>}
            </section>
            <Drawer title={channelOpen ? platformDisplay(channelOpen.platform).name : '渠道说明'} open={Boolean(channelOpen)} onClose={() => setChannelOpen(null)}>
                {channelOpen ? (
                    <div className="space-y-3 text-sm leading-6 text-zinc-700">
                        <p>{channelModeLabel(channelOpen.mode)}</p>
                        {channelOpen.hint ? <p>{channelOpen.hint}</p> : null}
                        <p>公众号：{WECHAT_MP_AUTH_HINT}</p>
                    </div>
                ) : null}
            </Drawer>
            <ComplianceReviewNotice />
            <WechatTools />
            <PublishHealthCheck />
            <div className="grid gap-3 md:grid-cols-2">
                <a href="/extension" className="cn-card flex items-start gap-3 p-4">
                    <Puzzle className="mt-1 h-5 w-5 text-indigo-600" aria-hidden />
                    <span><span className="block font-semibold">下载并安装多端燕浏览器助手</span><span className="cn-caption">填入素材后由你点击发布</span></span>
                </a>
                <a href="/desktop-helper" className="cn-card flex items-start gap-3 p-4">
                    <Monitor className="mt-1 h-5 w-5 text-indigo-600" aria-hidden />
                    <span><span className="block font-semibold">打开多端燕桌面矩阵助手 v1.0 说明</span><span className="cn-caption">大视频与错峰排期交接</span></span>
                </a>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
                <a href="/hot" className="cn-card p-4 text-sm hover:border-indigo-300"><p className="font-bold">热点与选题</p><p className="mt-1 text-zinc-600">录入选题、排进日历，再带回创作。</p></a>
                <a href="/compliance" className="cn-card p-4 text-sm hover:border-indigo-300"><p className="font-bold">合规中心</p><p className="mt-1 text-zinc-600">切换行业规则包、维护敏感词并导出合规档案。</p></a>
            </div>

            <TaskFilterBar
                value={filter}
                onChange={setFilter}
                failedCount={failedIds.length}
                onBatchRetry={onBatchRetry}
                onExport={() => void onExport()}
                retrying={retrying}
                exporting={exporting}
            />

            <PublishTaskList filter={filter} reloadKey={reloadKey} onLoaded={onLoaded} />
        </div>
    );
}
