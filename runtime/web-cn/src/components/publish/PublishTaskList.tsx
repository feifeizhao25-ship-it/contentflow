'use client';

import React, { useEffect, useState } from 'react';
import { Button, Empty, Input, Modal, Pagination, QRCode, Skeleton, Tag } from 'antd';
import { message } from '@/lib/antd-app';
import {
    CheckCircleFilled,
    CloseCircleFilled,
    SyncOutlined,
    ClockCircleFilled,
    RightOutlined,
    WarningFilled,
    ReloadOutlined,
} from '@ant-design/icons';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'framer-motion';

import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { buildCopyText, downloadLabelledCover, isManualPlatform, manualPlatformName, manualPublishUrl, type ManualKit } from '@/lib/manual-publish';
import { buildExtensionHandoff, postHandoffToExtension } from '@/lib/extension-handoff';
import { buildDesktopHelperHandoff, downloadDesktopHelperHandoff, sendHandoffToDesktopHelper } from '@/lib/desktop-helper-handoff';
import { displayFailureReason, isFilterActive, publishFilterQuery, type PublishFilter } from '@/lib/publish-filter';
import { formatCnDate, platformDisplay } from '@/lib/cn-display';
import { titleLimitNote } from '@/lib/title-limit';
import { copyTextOrThrow } from '@/lib/copy-text';
import { ActionMenu, PlatformGlyph } from '@/components/ui/cn-kit';

type PublishTask = {
    id: string;
    title: string;
    platform: string;
    account: string;
    status: string;
    time: string;
    date: string;
    error?: string;
    errorCode?: string;
    externalUrl?: string;
};

type PublishTaskResponse = { tasks: any[]; pagination: { total: number; page: number; pageSize: number; totalPages: number } };

const PAGE_SIZE = 20;

export type PublishTaskRow = PublishTask;

interface Props {
    filter: PublishFilter;
    /** 变化时重新加载（批量重试之后） */
    reloadKey?: number;
    /** 每次加载完成后把当前页任务交给上层（批量重试只重试当前列表里的失败任务） */
    onLoaded?: (tasks: PublishTask[]) => void;
}

export const PublishTaskList = ({ filter, reloadKey = 0, onLoaded }: Props) => {
    const [expandedRow, setExpandedRow] = useState<string | null>(null);
    const [tasks, setTasks] = useState<PublishTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);

    // 换筛选条件回到第 1 页
    const filterKey = publishFilterQuery(filter);
    useEffect(() => { setPage(1); }, [filterKey]);

    useEffect(() => {
        onLoaded?.(tasks);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tasks]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        apiClient.get<PublishTaskResponse>(`/publish/tasks?${publishFilterQuery(filter, { page, pageSize: PAGE_SIZE })}`)
            .then((result) => {
                if (cancelled) return;
                setTotal(Number(result?.pagination?.total) || 0);
                setTasks((result.tasks || []).map((task: any) => {
                const scheduledAt = task.scheduled_at ? new Date(task.scheduled_at) : null;
                return {
                    id: String(task.id),
                    title: task.content?.title || '未命名内容',
                    platform: task.platform_account?.platform || task.platform_content?.platform || 'unknown',
                    // 人工确认发布的任务没有绑定账号：显示平台名与「人工发布」，不再显示「未命名账号」
                    account: task.platform_account
                        ? (task.platform_account.account_nickname || task.platform_account.account_name || '已授权账号')
                        : isManualPlatform(task.platform_content?.platform ?? '')
                            ? `${manualPlatformName(task.platform_content.platform)} · 人工发布`
                            : '未绑定账号',
                    status: task.status || 'pending',
                    date: scheduledAt ? formatCnDate(scheduledAt) : '尚未排期',
                    time: scheduledAt ? formatCnDate(scheduledAt, true).slice(11) : '',
                    error: task.error_message,
                    errorCode: task.error_code,
                    externalUrl: task.platform_post_url,
                };
            }));
            })
            .catch((error) => { if (!cancelled) message.error(safeErrorText(error, '发布任务加载失败，请稍后重试')); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
        // filterKey 已涵盖 filter 的全部字段
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filterKey, page, reloadKey]);

    const toggleRow = (id: string) => {
        setExpandedRow(expandedRow === id ? null : id);
    };

    const runAction = async (task: PublishTask, action: 'retry' | 'cancel') => {
        try {
            await apiClient.post(`/publish/tasks/${task.id}/${action}`, {});
            message.success(action === 'retry' ? '任务已重新加入队列' : '任务已取消');
            setTasks(current => current.map(item => item.id === task.id ? { ...item, status: action === 'retry' ? 'queued' : 'cancelled' } : item));
            setExpandedRow(null);
        } catch (error) {
            message.error(safeErrorText(error, '操作失败，请稍后重试'));
        }
    };

    // ── 人工确认发布：复制文案 / 下载封面 / 我已手动发布 ──
    const [kits, setKits] = useState<Record<string, ManualKit>>({});
    const [confirmTask, setConfirmTask] = useState<PublishTask | null>(null);
    const [postUrl, setPostUrl] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [confirmKit, setConfirmKit] = useState<ManualKit | null>(null);
    const [confirmReport, setConfirmReport] = useState<{ overall?: string; disclaimer?: string; items?: Array<{ id: string; title: string; status: string; reason: string }> } | null>(null);
    const [aiChecked, setAiChecked] = useState(false);
    const [publishedChecked, setPublishedChecked] = useState(false);
    const [handoff, setHandoff] = useState<{ title: string; body: string; hashtags: string[]; aiLabel: string | null; coverUrl: string | null; url: string; videos: Array<{ id: string; durationSeconds: number; posterUrl: string | null; videoUrl: string | null; aiGeneratedLabel: string }> } | null>(null);

    const openHandoff = async (task: PublishTask) => {
        try {
            const res = await apiClient.post<any>(`/publish/tasks/${task.id}/handoff`, {});
            if (res?.available === false) { message.info(res.notice || '待配置'); return; }
            const pack = res.pack;
            setHandoff({
                title: pack.title || '',
                body: pack.body || '',
                hashtags: pack.hashtags || [],
                aiLabel: pack.aiLabel,
                coverUrl: pack.coverUrl,
                url: `${window.location.origin}/p/${res.token}`,
                videos: Array.isArray(pack.videos) ? pack.videos : [],
            });
        } catch (error) {
            message.error(safeErrorText(error, '发布材料没有生成'));
        }
    };

    const copyPiece = async (text: string) => {
        await copyTextOrThrow(text);
        message.success('已复制');
    };

    const loadKit = async (task: PublishTask): Promise<ManualKit> => {
        if (kits[task.id]) return kits[task.id];
        const kit = await apiClient.get<ManualKit>(`/publish/tasks/${task.id}/manual-kit`);
        setKits((current) => ({ ...current, [task.id]: kit }));
        return kit;
    };

    const copyText = async (task: PublishTask) => {
        try {
            const kit = await loadKit(task);
            await copyTextOrThrow(buildCopyText(kit));
            message.success(kit.aiGenerated ? '文案已复制（含「AI 生成」标识，请勿删除）' : '文案已复制');
        } catch (error) {
            message.error(safeErrorText(error, '复制失败，请稍后重试'));
        }
    };

    const sendToHelper = async (task: PublishTask) => {
        try {
            const kit = await loadKit(task);
            const payload = buildExtensionHandoff({
                origin: window.location.origin,
                platform: kit.platform || task.platform,
                title: kit.title,
                body: kit.body,
                hashtags: kit.hashtags,
                coverUrl: kit.coverImageUrl || kit.coverUrl,
                images: kit.images,
                videos: kit.videos,
            });
            postHandoffToExtension(payload);
            message.success('素材已交给浏览器助手。请打开对应平台发布页，再点助手里的「填入当前发布页」。助手不会替你点击发布。');
        } catch (error) {
            message.error(safeErrorText(error, '交给浏览器助手失败，请稍后重试'));
        }
    };

    const desktopHandoff = async (task: PublishTask) => {
        const kit = await loadKit(task);
        return buildDesktopHelperHandoff({
            origin: window.location.origin,
            platform: kit.platform || task.platform,
            title: kit.title,
            body: kit.body,
            hashtags: kit.hashtags,
            coverUrl: kit.coverImageUrl || kit.coverUrl,
            images: kit.images,
            videos: kit.videos,
            taskId: task.id,
        });
    };

    const downloadDesktopHandoff = async (task: PublishTask) => {
        try {
            downloadDesktopHelperHandoff(await desktopHandoff(task));
            message.success('交接包已下载。请在多端燕桌面矩阵助手中导入，核对后由你亲自发布。');
        } catch (error) {
            message.error(safeErrorText(error, '下载桌面助手交接包失败，请稍后重试'));
        }
    };

    const sendToDesktopHelper = async (task: PublishTask) => {
        try {
            const notice = await sendHandoffToDesktopHelper(await desktopHandoff(task));
            message.success(notice);
        } catch (error) {
            message.error(safeErrorText(error, '桌面矩阵助手没有响应，请先在本机启动助手，或改为下载交接包'));
        }
    };

    const downloadCover = async (task: PublishTask) => {
        try {
            const kit = await loadKit(task);
            if (!kit.coverUrl) { message.warning('当前内容还没有封面图，请先到封面工坊生成'); return; }
            await downloadLabelledCover(kit.coverUrl, `${kit.title || '封面'}-${kit.platformName}`, { contentId: kit.contentId, providerCode: kit.providerCode });
        } catch (error) {
            message.error(safeErrorText(error, '封面下载失败，请稍后重试'));
        }
    };

    const openManualConfirm = async (task: PublishTask) => {
        setConfirmTask(task);
        setPostUrl('');
        setAiChecked(false);
        setPublishedChecked(false);
        setConfirmKit(null);
        setConfirmReport(null);
        try {
            const kit = await loadKit(task);
            setConfirmKit(kit);
            const report = await apiClient.post<any>('/publish/pre-publish-report', { text: kit.body, title: kit.title, platform: kit.platform || task.platform, aiGenerated: kit.aiGenerated, source: kit.aiGenerated ? 'ai' : 'manual' });
            setConfirmReport(report);
        } catch (error) {
            message.error(safeErrorText(error, '体检结论暂时无法读取，请稍后重试'));
        }
    };

    const submitManualDone = async () => {
        if (!confirmTask) return;
        if ((confirmKit?.aiGenerated && !aiChecked) || !publishedChecked) {
            message.info(confirmKit?.aiGenerated ? '请先确认人工智能生成标识，并勾选「已确认发布」' : '请勾选「已确认发布」');
            return;
        }
        if (postUrl.trim() && !/^https:\/\//i.test(postUrl.trim())) {
            message.info('作品链接需要以 https:// 开头');
            return;
        }
        setConfirming(true);
        try {
            await apiClient.post(`/publish/tasks/${confirmTask.id}/manual-done`, postUrl.trim() ? { postUrl: postUrl.trim() } : {});
            message.success('已记录为「已人工发布」。可到数据复盘按三条路径回流作品数据。');
            setTasks(current => current.map(item => item.id === confirmTask.id ? { ...item, status: 'manual_done', externalUrl: postUrl.trim() || item.externalUrl } : item));
            setConfirmTask(null);
            setPostUrl('');
        } catch (error) {
            message.error(safeErrorText(error, '保存失败，请检查作品链接'));
        } finally {
            setConfirming(false);
        }
    };

    const getStatusConfig = (status: string) => {
        switch (status) {
            case 'manual_pending': return { color: 'orange', icon: <ClockCircleFilled aria-hidden />, text: '待人工发布' };
            case 'manual_done': return { color: 'green', icon: <CheckCircleFilled aria-hidden />, text: '已人工发布' };
            case 'submitted_unconfirmed': return { color: 'cyan', icon: <ClockCircleFilled aria-hidden />, text: '已提交待平台确认' };
            case 'published': return { color: 'green', icon: <CheckCircleFilled aria-hidden />, text: '发布成功' };
            case 'submitted': return { color: 'cyan', icon: <ClockCircleFilled aria-hidden />, text: '平台审核中' };
            case 'failed': return { color: 'red', icon: <CloseCircleFilled aria-hidden />, text: '发布失败' };
            case 'processing': return { color: 'blue', icon: <SyncOutlined aria-hidden spin />, text: '发布中' };
            case 'cancelled': return { color: 'default', icon: <CloseCircleFilled aria-hidden />, text: '已取消' };
            case 'queued': return { color: 'gold', icon: <ClockCircleFilled aria-hidden />, text: '队列中' };
            default: return { color: 'default', icon: <ClockCircleFilled aria-hidden />, text: '待发布' };
        }
    };

    const getPlatformIcon = (key: string) => <PlatformGlyph platform={key} />;

    if (loading) return <Skeleton active paragraph={{ rows: 4 }} />;
    if (tasks.length === 0) {
        return isFilterActive(filter)
            ? <Empty description="没有符合筛选条件的任务，可以换个条件或点「清除筛选」。" />
            : <Empty description="暂无发布任务。完成内容创作并选择平台后，任务会显示在这里。" />;
    }

    return (
        <div className="space-y-3">
            <Modal open={handoff !== null} title="复制到平台的材料" footer={null} onCancel={() => setHandoff(null)}>
                {handoff && (
                    <div className="space-y-3 text-sm">
                        <div><div className="font-bold">标题</div><p>{handoff.title || '未填写标题'}</p><Button size="small" onClick={() => void copyPiece(handoff.title)}>复制标题</Button></div>
                        <div><div className="font-bold">正文</div><p className="whitespace-pre-wrap">{handoff.body}</p><Button size="small" onClick={() => void copyPiece(handoff.body)}>复制正文</Button></div>
                        <div><div className="font-bold">话题</div><p>{handoff.hashtags.join(' ') || '没有话题'}</p><Button size="small" onClick={() => void copyPiece(handoff.hashtags.join(' '))}>复制话题</Button></div>
                        {handoff.aiLabel && <div><div className="font-bold">显式标识</div><p>{handoff.aiLabel}</p><Button size="small" onClick={() => void copyPiece(handoff.aiLabel || '')}>复制标识</Button></div>}
                        {handoff.coverUrl ? <a href={handoff.coverUrl} download>下载封面</a> : <p>没有封面</p>}
                        {handoff.videos.map((video) => (
                            <div key={video.id}>
                                <p>{video.durationSeconds} 秒 · {video.aiGeneratedLabel || '本视频由 AI 生成'}</p>
                                {video.videoUrl ? <video className="w-full" controls poster={video.posterUrl || undefined} src={video.videoUrl} /> : null}
                            </div>
                        ))}
                        <div>
                            <p className="mb-2">手机扫码后可复制。链接 15 分钟后失效。</p>
                            <QRCode value={handoff.url} />
                        </div>
                    </div>
                )}
            </Modal>
            <Modal
                open={confirmTask !== null}
                title="人工确认发布"
                okText="确认已发布"
                cancelText="取消"
                cancelButtonProps={{ className: 'cn-cjk-pair' }}
                confirmLoading={confirming}
                okButtonProps={{ disabled: (!confirmKit?.aiGenerated ? false : !aiChecked) || !publishedChecked }}
                onOk={() => void submitManualDone()}
                onCancel={() => setConfirmTask(null)}
            >
                <div className="space-y-3 text-sm">
                    <p className="text-zinc-600">
                        流程：查看体检结论 → 确认人工智能生成标识 → 复制各平台适配文案与封面 → 你自己到平台发布 → 勾选「已确认发布」并回填链接。系统不会自动外发。
                    </p>
                    {confirmReport ? (
                        <div className="rounded-lg border border-zinc-200 p-3">
                            <p className="font-medium">体检结论：{confirmReport.overall || '需人工确认'}</p>
                            <p className="text-zinc-600">{confirmReport.disclaimer}</p>
                            {(confirmReport.items || []).slice(0, 4).map((item) => (
                                <p key={item.id} className="mt-1">{item.status} · {item.title}。{item.reason}</p>
                            ))}
                        </div>
                    ) : <p>正在读取发布前体检报告…</p>}
                    {confirmKit ? (
                        <div className="flex flex-wrap gap-2">
                            <Button size="small" onClick={() => void copyText(confirmTask!)}>复制平台适配文案</Button>
                            <Button size="small" onClick={() => void downloadCover(confirmTask!)}>复制或下载封面</Button>
                        </div>
                    ) : null}
                    {confirmKit?.aiGenerated ? (
                    <label className="flex items-start gap-2">
                        <input type="checkbox" checked={aiChecked} onChange={(event) => setAiChecked(event.target.checked)} />
                        <span>我已确认正文和封面保留「AI 生成」标识，发布时不会删除或隐藏。</span>
                    </label>
                    ) : <p className="text-zinc-600">这条内容是手动创建，无需人工智能生成标识。</p>}
                    <label className="flex items-start gap-2">
                        <input type="checkbox" checked={publishedChecked} onChange={(event) => setPublishedChecked(event.target.checked)} />
                        <span>已确认发布：我已在{confirmTask ? manualPlatformName(confirmTask.platform) : '平台'}亲自发出这条内容。</span>
                    </label>
                    <Input
                        placeholder="作品链接（建议回填），以 https:// 开头"
                        value={postUrl}
                        onChange={(e) => setPostUrl(e.target.value)}
                        maxLength={500}
                    />
                    <p className="text-xs text-zinc-500">回填链接后，可到数据复盘用表格导入、浏览器助手或公众号配置继续回流。多端燕只保存链接，不会去平台读取数据。</p>
                </div>
            </Modal>
            {tasks.map(task => {
                const status = getStatusConfig(task.status);
                const isFailed = task.status === 'failed';
                const isExpanded = expandedRow === task.id;

                return (
                    <div key={task.id} className="bg-white rounded-xl border border-zinc-200 overflow-hidden shadow-sm hover:shadow-md transition-all">
                        {/* Task Row */}
                        <div
                            className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4 cursor-pointer hover:bg-zinc-50/50"
                            onClick={() => isFailed && toggleRow(task.id)}
                        >
                            {/* Left: Icon & Title（手机上标题占满一行，不再被右侧两栏挤掉） */}
                            <div className="flex items-center gap-4 flex-1 min-w-[12rem]">
                                <div className="shrink-0">
                                    {getPlatformIcon(task.platform)}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="font-bold text-sm text-zinc-900 break-words">{task.title}</div>
                                    {titleLimitNote(task.title, task.platform) && <div className="text-xs text-red-700">{titleLimitNote(task.title, task.platform)}</div>}
                                    <div className="text-xs text-zinc-500">{task.account}</div>
                                    {isFailed && (
                                        <div className="mt-1 text-xs text-red-600 break-words">失败原因：{displayFailureReason(task.error)}</div>
                                    )}
                                </div>
                            </div>

                            {/* Center: Status & Time */}
                            <div className="flex items-center gap-2 sm:w-48 sm:flex-col">
                                <Tag icon={status.icon} color={status.color} className="border-0 px-2 py-0.5 rounded-full text-xs font-medium">
                                    {status.text}
                                </Tag>
                                <div className="text-[11px] text-zinc-600 mt-1">
                                    {task.date} {task.time}
                                </div>
                            </div>

                            {/* Right: Actions */}
                            <div className="flex flex-wrap items-center gap-2 sm:max-w-xl sm:justify-end" onClick={(e) => e.stopPropagation()}>
                                {task.status === 'manual_pending' && (
                                    <>
                                        <Button size="small" type="primary" onClick={() => void openManualConfirm(task)}>我已手动发布</Button>
                                        <Button size="small" onClick={() => void copyText(task)}>复制素材包</Button>
                                        <ActionMenu
                                            items={[
                                                { key: 'handoff', label: '发布材料', onClick: () => void openHandoff(task) },
                                                ...(manualPublishUrl(task.platform) ? [{ key: 'official', label: <a href={manualPublishUrl(task.platform) ?? undefined} target="_blank" rel="noopener noreferrer">打开官方发布页</a> }] : []),
                                                { key: 'helper', label: '一键填入发布页', onClick: () => void sendToHelper(task) },
                                                { key: 'desktop-dl', label: '下载桌面助手交接包', onClick: () => void downloadDesktopHandoff(task) },
                                                { key: 'desktop-send', label: '发送到桌面矩阵助手', onClick: () => void sendToDesktopHelper(task) },
                                                { key: 'cover', label: '下载封面', onClick: () => void downloadCover(task) },
                                            ]}
                                        />
                                    </>
                                )}
                                {task.status === 'manual_done' && task.externalUrl && (
                                    <Button size="small" type="link" href={task.externalUrl} target="_blank" rel="noopener noreferrer">查看作品</Button>
                                )}
                                {task.status === 'published' && task.externalUrl && (
                                    <>
                                        <Button size="small" type="link" href={task.externalUrl} target="_blank" rel="noopener noreferrer">查看链接</Button>
                                    </>
                                )}
                                {task.status === 'failed' && (
                                    <>
                                        <Button
                                            size="small"
                                            type="primary"
                                            danger
                                            onClick={() => toggleRow(task.id)}
                                        >
                                            处理办法
                                        </Button>
                                        <Button size="small" aria-label={isExpanded ? '收起失败原因' : '展开失败原因'} icon={<RightOutlined aria-hidden rotate={isExpanded ? 90 : 0} />} type="text" />
                                    </>
                                )}
                                {task.status === 'processing' && <Button size="small" loading>正在同步</Button>}
                            </div>
                        </div>

                        {/* Failure Detail Card (Expandable) */}
                        <AnimatePresence>
                            {isExpanded && isFailed && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="bg-red-50/50 border-t border-red-100"
                                >
                                    <div className="p-4 px-6 flex items-start gap-6">
                                        <div className="w-10 h-10 rounded-full bg-red-100 text-red-500 flex items-center justify-center flex-none">
                                            <WarningFilled aria-hidden className="text-xl" />
                                        </div>
                                        <div className="flex-1">
                                            <h4 className="font-bold text-red-600 mb-1">失败原因：{displayFailureReason(task.error)}</h4>
                                            <p className="text-sm text-zinc-600 mb-4">请根据真实错误处理。账号授权或平台通道未恢复前，重复重试不会被标记为成功。</p>

                                            <div className="flex gap-3 mb-4">
                                                <Button icon={<ReloadOutlined aria-hidden />} onClick={() => runAction(task, 'retry')}>重试</Button>
                                                <Button type="text" danger onClick={() => runAction(task, 'cancel')}>取消任务</Button>
                                            </div>

                                            <div className="bg-red-100/50 p-3 rounded-lg text-[10px] font-mono text-pink-700">
                                                <div>错误码：{task.errorCode || '未记录'}</div>
                                            </div>
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                );
            })}
            {total > PAGE_SIZE && (
                <div className="flex justify-center pt-2">
                    <Pagination current={page} pageSize={PAGE_SIZE} total={total} showSizeChanger={false} onChange={setPage} showTotal={(n) => `共 ${n} 条任务`} />
                </div>
            )}
        </div>
    );
};