'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert } from 'antd';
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
            {/* Page Header */}
            <div>
                <h1 className="text-3xl font-black text-zinc-900 mb-2">发布中心</h1>
                <p className="text-zinc-500 font-medium">管理发布任务。公众号需企业主体并完成公众号认证；其他平台复制素材后自己发布。</p>
            </div>

            <Alert type="info" showIcon message="各平台的发布方式" description={PUBLISH_CHANNEL_NOTICE} />
            <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm space-y-2">
                <h2 className="font-bold">发布渠道状态</h2>
                {channelRows.length ? (
                    <>
                        {channelRows.map((row) => (
                            <p key={row.platform}>
                                <span className="font-medium">{platformDisplay(row.platform).name}</span>
                                ：{channelModeLabel(row.mode)}
                            </p>
                        ))}
                        {[...new Set(channelRows.map((row) => row.hint).filter(Boolean))].map((hint) => (
                            <p key={hint} className="text-zinc-600">{hint}</p>
                        ))}
                    </>
                ) : <p className="text-zinc-600">正在读取各平台当前模式…</p>}
            </section>
            <p className="text-sm text-amber-800">公众号：{WECHAT_MP_AUTH_HINT}</p>
            <ComplianceReviewNotice />
            <WechatTools />
            <PublishHealthCheck />
            <p className="text-sm"><a className="underline" href="/extension">下载并安装多端燕浏览器助手</a>，在已登录的发布页填入素材后由你亲自点击发布。</p>
            <p className="text-sm"><a className="underline" href="/desktop-helper">打开多端燕桌面矩阵助手 v1.0 说明</a>，用独立账号会话处理大视频和同平台错峰排期。交接包不含平台登录信息，发布仍由你亲自点击。</p>
            <div className="grid gap-3 md:grid-cols-2">
                <a href="/hot" className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm hover:border-indigo-300"><p className="font-bold">热点与选题</p><p className="mt-1 text-zinc-600">录入选题、排进日历，再带回创作。</p></a>
                <a href="/compliance" className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm hover:border-indigo-300"><p className="font-bold">合规中心</p><p className="mt-1 text-zinc-600">切换行业规则包、维护敏感词并导出合规档案。</p></a>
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
