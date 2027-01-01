'use client';

import React, { useEffect, useState } from 'react';
import { Card, Table, Button, Space, Tag, Input, Select, Modal, Typography, Checkbox, Alert, Collapse } from 'antd';
import { message, modal } from '@/lib/antd-app';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
const { Text } = Typography;
import {
    PlusOutlined,
    EditOutlined,
    DeleteOutlined,
    SearchOutlined,
    EyeOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { apiClient } from '@/lib/api-client';
import { contentCoverUrl, parseContentList } from '@/lib/page-data';
import { safeErrorText } from '@/lib/api-error';
import { textDiff } from '@/lib/variant-board';
import { CONTENT_STATUS_COLORS, contentStatusText, contentTypeText } from '@/lib/status-labels';
import { MANUAL_PLATFORMS, PUBLISH_CHANNEL_NOTICE } from '@/lib/manual-publish';
import { WechatPublishDialog } from '@/components/wechat/WechatPublishDialog';
import { ComplianceReviewNotice } from '@/components/compliance/ComplianceReviewNotice';
import { ComplianceResultView } from '@/components/compliance/ComplianceResultView';
import { complianceFromError, parseCompliance, type ComplianceView } from '@/lib/compliance-view';
import { FriendlyApiError } from '@/lib/api-client';
import { contentReviewState, parseReviewPolicy, reviewNote, validateRejectReason, type ReviewPolicy } from '@/lib/content-review';
import { PRE_PUBLISH_CHECKLIST } from '@/lib/pre-publish-checklist';
import { PrePublishReportView } from '@/components/compliance/PrePublishReportView';
import { batchDeleteSummary, continueCreatingHref } from '@/lib/content-continue';
import { SpeakButton, VoiceField, VoiceMicButton, VoiceReadout, appendVoice, stopSpeech } from '@/components/voice/VoiceControls';
import { readableMarkdown } from '@/lib/plain-markdown';
import { copyTextOrThrow } from '@/lib/copy-text';
import { ActionMenu, CoverPlaceholder, PageHeader, PlatformGlyph, StatusPill } from '@/components/ui/cn-kit';
import { Eye, MoreHorizontal, Pencil } from 'lucide-react';
import type { MenuProps } from 'antd';

const { Search } = Input;
const { Option } = Select;

interface ContentItem {
    key: string;
    title: string;
    type: 'article' | 'video' | 'image';
    status: 'draft' | 'pending' | 'approved' | 'published';
    platforms: string[];
    created_at: string;
    views?: number;
}

interface ContentAsset {
    type: string;
    url: string;
    label?: string;
    meta?: any;
}

function ContentsContent() {
    const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<any[]>([]);
    const [keyword, setKeyword] = useState('');
    // 预览：原来「预览」打开的是封面地址，没有封面时打开一张示例图；现在在弹窗里看标题、正文与封面
    const [previewFor, setPreviewFor] = useState<any>(null);
    useEffect(() => {
        if (!previewFor) stopSpeech();
    }, [previewFor]);

    const keywordRef = React.useRef(keyword);
    React.useEffect(() => { keywordRef.current = keyword; }, [keyword]);
    const fetchContents = React.useCallback(async (kw?: string) => {
        const queryText = (kw ?? keywordRef.current).trim();
        setLoading(true);
        try {
            const query = queryText ? `&keyword=${encodeURIComponent(queryText)}` : '';
            const result: any = await apiClient.get(`/contents?pageSize=100${query}`);
            // apiClient 已解开 { success, data } 信封，拿到的就是 { contents, pagination }
            setData(parseContentList(result) as any);
        } catch {
            message.error('获取内容列表失败');
        } finally {
            setLoading(false);
        }
    }, []);

    // 审核权限：能否审核、能否自行确认（单人工作区）。读不到就不给审核按钮（只少给，不多给）。
    const [policy, setPolicy] = useState<ReviewPolicy | null>(null);
    React.useEffect(() => {
        void fetchContents();
        apiClient.get('/contents/review-policy').then((r) => setPolicy(parseReviewPolicy(r))).catch(() => setPolicy(null));
    }, [fetchContents]);

    // ── 新建 / 编辑（只有草稿和已驳回的内容能改，后端同样限制）──
    const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; record?: any } | null>(null);
    const [draftTitle, setDraftTitle] = useState('');
    const [draftBody, setDraftBody] = useState('');
    const [noteText, setNoteText] = useState('');
    const [noteQuote, setNoteQuote] = useState('');
    const [editorCompliance, setEditorCompliance] = useState<ComplianceView | null>(null);
    const [saving, setSaving] = useState(false);
    React.useEffect(() => {
        if (!editor) {
            setEditorCompliance(null);
            return;
        }
        const text = [draftTitle, draftBody].filter(Boolean).join('\n');
        if (!text.trim()) {
            setEditorCompliance(null);
            return;
        }
        let cancelled = false;
        const timer = window.setTimeout(() => {
            apiClient.post('/ai/compliance/check', { text, automatic: true }).then((res) => {
                if (!cancelled) setEditorCompliance(parseCompliance(res));
            }).catch(() => {
                if (!cancelled) setEditorCompliance(null);
            });
        }, 500);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [editor, draftTitle, draftBody]);
    const editorError = !draftTitle.trim() ? '请填写标题' : draftTitle.trim().length > 200 ? '标题不能超过 200 字' : !draftBody.trim() ? '请填写正文' : null;
    const openEditor = (mode: 'create' | 'edit', record?: any) => {
        setEditor({ mode, record });
        setDraftTitle(record?.title ?? '');
        setDraftBody(readableMarkdown(record?.body ?? ''));
    };
    const saveEditor = async () => {
        if (!editor || editorError) return;
        const values = { title: draftTitle, body: draftBody };
        setSaving(true);
        try {
            if (editor.mode === 'create') {
                await apiClient.post('/contents', { content_type: 'article', title: values.title.trim(), body: values.body, source: 'manual' });
                message.success('已保存为草稿，确认无误后点「提交审核」');
            } else {
                await apiClient.put(`/contents/${editor.record.id}`, { title: values.title.trim(), body: values.body });
                message.success('已保存修改');
            }
            setEditor(null);
            fetchContents();
        } catch (error: any) {
            message.error(safeErrorText(error, '保存失败，请稍后重试'));
        } finally {
            setSaving(false);
        }
    };

    // ── 审核流：提交审核 / 通过 / 驳回（附原因）/ 所有者自行确认（二次确认）──
    const submitForReview = (record: any) => {
        modal.confirm({
            title: '提交审核？',
            content: '提交后进入「待审核」，审核期间不能修改。审核通过后才能发布；被驳回可以按原因修改后再提交。',
            okText: '提交审核',
            cancelText: '取消',
            cancelButtonProps: { className: 'cn-cjk-pair' },
            onOk: async () => {
                try {
                    await apiClient.post(`/contents/${record.id}/submit`, {});
                    message.success('已提交审核');
                    fetchContents();
                } catch (error: any) {
                    message.error(safeErrorText(error, '提交失败，请稍后重试'));
                }
            },
        });
    };
    const approve = (record: any) => {
        modal.confirm({
            title: `通过「${record.title || '未命名内容'}」？`,
            content: '通过后作者即可创建发布任务。',
            okText: '通过',
            okButtonProps: { className: 'cn-cjk-pair' },
            cancelText: '取消',
            cancelButtonProps: { className: 'cn-cjk-pair' },
            onOk: async () => {
                try {
                    await apiClient.post(`/contents/${record.id}/review`, { action: 'approve' });
                    message.success('已通过审核');
                    fetchContents();
                } catch (error: any) {
                    message.error(safeErrorText(error, '操作失败，请稍后重试'));
                }
            },
        });
    };
    const [rejectFor, setRejectFor] = useState<any>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [rejecting, setRejecting] = useState(false);
    const rejectError = rejectFor ? validateRejectReason(rejectReason) : null;
    const submitReject = async () => {
        if (!rejectFor || rejectError) return;
        setRejecting(true);
        try {
            await apiClient.post(`/contents/${rejectFor.id}/review`, { action: 'reject', comment: rejectReason.trim() });
            message.success('已驳回，作者会看到原因');
            setRejectFor(null);
            setRejectReason('');
            fetchContents();
        } catch (error: any) {
            message.error(safeErrorText(error, '操作失败，请稍后重试'));
        } finally {
            setRejecting(false);
        }
    };
    const [selfConfirmFor, setSelfConfirmFor] = useState<any>(null);
    const [selfChecked, setSelfChecked] = useState(false);
    const [selfNote, setSelfNote] = useState('');
    const [selfConfirming, setSelfConfirming] = useState(false);
    const [selfBlock, setSelfBlock] = useState('');
    React.useEffect(() => {
        if (!selfConfirmFor) {
            setSelfBlock('');
            return;
        }
        const text = [selfConfirmFor.title, selfConfirmFor.body].filter(Boolean).join('\n');
        if (!text.trim()) {
            setSelfBlock('');
            return;
        }
        let cancelled = false;
        apiClient.post('/ai/compliance/check', { text, automatic: true }).then((res) => {
            if (cancelled) return;
            const view = parseCompliance(res);
            setSelfBlock(view?.level === 'violation' ? '正文里还有拦截项，请先修改后再自行确认。这不是法律意见。' : '');
        }).catch(() => {
            if (!cancelled) setSelfBlock('');
        });
        return () => { cancelled = true; };
    }, [selfConfirmFor]);
    const submitSelfConfirm = async () => {
        if (!selfConfirmFor || !selfChecked || selfBlock) return;
        setSelfConfirming(true);
        try {
            await apiClient.post(`/contents/${selfConfirmFor.id}/self-confirm`, { confirm: true, note: selfNote.trim() || undefined });
            message.success('已记录为「所有者自行确认」，现在可以发布了');
            setSelfConfirmFor(null);
            fetchContents();
        } catch (error: any) {
            message.error(safeErrorText(error, '确认失败，请稍后重试'));
        } finally {
            setSelfConfirming(false);
        }
    };

    // Sync tab with URL
    const searchParams = useSearchParams();
    React.useEffect(() => {
        const status = searchParams.get('status');
        if (status) {
            setStatusFilter(status);
        }
    }, [searchParams]);

    const statusColors = CONTENT_STATUS_COLORS;

    // 人工确认发布（小红书 / 视频号 / 公众号）：只对已通过审核的内容开放
    const [manualFor, setManualFor] = useState<any>(null);
    const [manualPlatforms, setManualPlatforms] = useState<string[]>(['xhs']);
    const [creatingManual, setCreatingManual] = useState(false);
    const [compliance, setCompliance] = useState<ComplianceView | null>(null);
    const [riskAck, setRiskAck] = useState(false);
    const [publishError, setPublishError] = useState('');
    const router = useRouter();
    const canPublish = (record: any) => record.status === 'approved' || record.status === 'published';
    React.useEffect(() => {
        if (!manualFor) {
            setCompliance(null);
            setRiskAck(false);
            setPublishError('');
            return;
        }
        const text = [manualFor.title, manualFor.body].filter(Boolean).join('\n');
        let cancelled = false;
        apiClient.post('/ai/compliance/check', { text, automatic: true }).then((res) => {
            if (!cancelled) setCompliance(parseCompliance(res));
        }).catch(() => {
            if (!cancelled) setCompliance(null);
        });
        return () => { cancelled = true; };
    }, [manualFor]);
    const createManualTasks = async () => {
        if (!manualFor || !manualPlatforms.length) return;
        if (compliance?.level === 'violation') return;
        if (compliance?.level === 'risk' && !riskAck) return;
        setCreatingManual(true);
        setPublishError('');
        try {
            await apiClient.post('/publish/manual-tasks', {
                contentId: manualFor.id,
                platforms: manualPlatforms,
                ...(riskAck ? { riskAcknowledged: true } : {}),
            });
            message.success('已创建人工发布任务，去发布中心复制文案、下载封面');
            setManualFor(null);
            router.push('/publish');
        } catch (error: any) {
            const fromError = error instanceof FriendlyApiError ? complianceFromError(error) : null;
            if (fromError) setCompliance(fromError);
            const text = safeErrorText(error, '创建失败，请稍后重试');
            setPublishError(text);
            message.error(text);
        } finally {
            setCreatingManual(false);
        }
    };

    const filteredData = statusFilter === 'all'
        ? data
        : data.filter(item => item.status === statusFilter);

    const handleDelete = async (id: string) => {
        try {
            // 失败会抛出（apiClient 对非 2xx 抛错），走到这里就是删除成功
            await apiClient.delete(`/contents/${id}`);
            message.success('内容已删除');
            fetchContents();
        } catch (error: any) {
            message.error('删除失败：' + safeErrorText(error, '请稍后重试'));
        }
    };

    const [versionFor, setVersionFor] = useState<any>(null);
    const [versionRows, setVersionRows] = useState<any[]>([]);
    const [versionPick, setVersionPick] = useState<any>(null);
    const [shareFor, setShareFor] = useState<any>(null);
    const [shares, setShares] = useState<any[]>([]);
    const [shareLink, setShareLink] = useState('');

    const openVersions = (record: any) => {
        setVersionFor(record);
        setVersionPick(null);
        void apiClient.get<any>(`/contents/${record.id}/versions`).then((res) => {
            const rows = Array.isArray(res?.versions) ? res.versions : [];
            setVersionRows(rows);
            if (!rows.length) message.info('还没有历史版本');
        }).catch((error) => message.error(safeErrorText(error, '版本没有读取成功')));
    };

    const rollbackVersion = async () => {
        if (!versionFor || !versionPick) return;
        try {
            await apiClient.post(`/contents/${versionFor.id}/versions/${versionPick.id}/rollback`, {});
            message.success('已回滚');
            setVersionFor(null);
            fetchContents();
        } catch (error) {
            message.error(safeErrorText(error, '回滚失败'));
        }
    };

    const loadShares = async (record: any) => {
        const res = await apiClient.get<any>(`/review-shares?contentId=${encodeURIComponent(record.id)}`);
        setShares(Array.isArray(res?.shares) ? res.shares : []);
    };

    const openShares = (record: any) => {
        setShareFor(record);
        setShareLink('');
        void loadShares(record).catch((error) => message.error(safeErrorText(error, '审阅链接没有读取成功')));
    };

    const createShare = async () => {
        if (!shareFor) return;
        try {
            const res = await apiClient.post<any>('/review-shares', { contentId: shareFor.id });
            if (!res?.token || !res?.id) { message.error('没有生成'); return; }
            setShareLink(`${window.location.origin}/review/${res.token}`);
            await loadShares(shareFor);
        } catch (error) {
            message.error(safeErrorText(error, '生成失败'));
        }
    };

    const copyShare = async () => {
        if (!shareLink) return;
        try {
            await copyTextOrThrow(shareLink);
            message.success('已复制审阅链接');
        } catch {
            message.info('请手动选择链接复制');
        }
    };

    const revokeShare = async (id: string) => {
        if (!shareFor) return;
        try {
            await apiClient.post(`/review-shares/${id}/revoke`, {});
            message.success('已撤销');
            await loadShares(shareFor);
        } catch (error) {
            message.error(safeErrorText(error, '撤销失败'));
        }
    };

    /** 每条内容按状态与审核权限给出可做的事；做不了时说明在等谁。 */
    const renderReviewActions = (record: any) => {
        const state = contentReviewState(record, policy);
        return (
            <>
                {state.actions.includes('edit') && <Button type="link" size="small" icon={<EditOutlined aria-hidden />} onClick={() => openEditor('edit', record)}>编辑</Button>}
                {state.actions.includes('submit') && <Button type="link" size="small" onClick={() => submitForReview(record)}>提交审核</Button>}
                {state.actions.includes('review') && (
                    <>
                        <Button type="link" size="small" onClick={() => approve(record)}>通过</Button>
                        <Button type="link" size="small" danger onClick={() => { setRejectFor(record); setRejectReason(''); }}>驳回</Button>
                    </>
                )}
                {state.actions.includes('self_confirm') && (
                    <Button type="link" size="small" onClick={() => { setSelfConfirmFor(record); setSelfChecked(false); setSelfNote(''); }}>确认可发布</Button>
                )}
                {state.actions.includes('publish') && canPublish(record) && <Button type="link" size="small" onClick={() => setManualFor(record)}>发布</Button>}
            </>
        );
    };
    const renderStatus = (record: any) => {
        const state = contentReviewState(record, policy);
        const note = reviewNote(record);
        const status = record.status;
        return (
            <div className="min-w-0">
                <Tag color={statusColors[status] || 'default'}>{contentStatusText(status)}</Tag>
                {note && <div className={note.kind === 'rejected' ? 'mt-1 text-xs text-red-600 break-words' : 'mt-1 text-xs text-zinc-500 break-words'}>{note.text}</div>}
                {!note && state.hint && <div className="mt-1 text-xs text-zinc-600">{state.hint}</div>}
            </div>
        );
    };

    // 桌面表格：原来 7 列总宽约 1217px，可见区只有约 910px，「操作」列被挤到可视区外。
    // 现在类型与来源合并成一列、标题与时间限宽换行，「操作」固定在右侧，始终可见。
    const continueCreating = (record: any) => (
        <Link href={continueCreatingHref(record?.id)} className="inline-flex items-center px-1 text-sm text-indigo-600">在创作页继续</Link>
    );
    const contentMenu = (record: any): MenuProps['items'] => [
        { key: 'preview', label: '预览', onClick: () => setPreviewFor(record) },
        { key: 'archive', label: '导出合规档案', onClick: () => void apiClient.download(`/contents/${record.id}/compliance-archive.pdf`, '合规档案.pdf').catch((error) => message.error(safeErrorText(error, '导出失败'))) },
        { key: 'versions', label: '版本历史', onClick: () => openVersions(record) },
        { key: 'share', label: '外部审阅', onClick: () => openShares(record) },
        { key: 'continue', label: <Link href={continueCreatingHref(record?.id)}>在创作页继续</Link> },
        { key: 'submit', label: '提交审核', onClick: () => submitForReview(record) },
        { key: 'delete', danger: true, label: '删除', onClick: () => handleDelete(record.id) },
    ];

    const columns: ColumnsType<ContentItem> = [
        {
            title: '封面',
            key: 'cover',
            width: 64,
            // 有封面才显示；没有就留空，不再用通用示例图冒充内容封面
            render: (_: unknown, record: any) => {
                const cover = contentCoverUrl(record);
                return cover ? (
                    <Image
                        src={cover}
                        alt="封面"
                        width={40}
                        height={40}
                        unoptimized
                        style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4 }}
                        onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                    />
                ) : <CoverPlaceholder type={record.type} />;
            },
        },
        {
            title: '内容标题',
            dataIndex: 'title',
            key: 'title',
            width: 220,
            render: (text, record: any) => (
                <div className="flex min-w-0 items-start justify-between gap-2">
                    <Text strong className="min-w-0 flex-1 line-clamp-2 break-words">{text || '未命名内容'}</Text>
                    {record.body ? <SpeakButton compact text={readableMarkdown(String(record.body))} /> : null}
                </div>
            ),
        },
        {
            title: '类型',
            key: 'type',
            width: 100,
            render: (_: unknown, record: any) => (
                <div className="flex flex-col items-start gap-1">
                    <Tag className="m-0">{contentTypeText(record.type)}</Tag>
                    {record.source === 'ai' ? <Tag className="m-0" color="purple">AI 生成</Tag> : <Tag className="m-0">手动创建</Tag>}
                </div>
            ),
        },
        {
            title: '状态',
            dataIndex: 'status',
            key: 'status',
            width: 200,
            render: (_status, record: any) => renderStatus(record),
        },
        {
            title: '创建时间',
            dataIndex: 'created_at',
            key: 'created_at',
            width: 110,
            render: (text: string) => <span className="text-xs text-zinc-500 whitespace-pre-line">{String(text || '').replace(' ', '\n')}</span>,
        },
        {
            title: '操作',
            key: 'action',
            width: 190,
            fixed: 'right',
            render: (_, record: any) => (
                <Space size={[4, 0]} wrap>
                    <Button type="text" size="small" aria-label="预览" icon={<EyeOutlined aria-hidden />} onClick={() => setPreviewFor(record)} />
                    <Button type="text" size="small" aria-label="编辑" icon={<EditOutlined aria-hidden />} onClick={() => openEditor('edit', record)} />
                    <span className="sr-only">{continueCreating(record)}</span>
                    <ActionMenu items={contentMenu(record)} />
                </Space>
            ),
        },
    ];

    const rowSelection = {
        selectedRowKeys,
        onChange: (newSelectedRowKeys: React.Key[]) => {
            setSelectedRowKeys(newSelectedRowKeys);
        },
        columnTitle: '全选',
    };

    const handleBatchDelete = () => {
        modal.confirm({
            title: '确认一键清理',
            content: `确定要删除选中的 ${selectedRowKeys.length} 条内容吗？此操作不可撤销。`,
            okButtonProps: { className: 'cn-cjk-pair' },
            cancelButtonProps: { className: 'cn-cjk-pair' },
            onOk: async () => {
                try {
                    const result: any = await apiClient.post('/contents/batch-delete', {
                        ids: selectedRowKeys.map(String),
                    });
                    const text = batchDeleteSummary(result);
                    const failed = Number(result?.failed ?? 0);
                    const succeeded = Number(result?.succeeded ?? 0);
                    if (failed > 0 && succeeded > 0) message.warning(text);
                    else if (failed > 0) message.error(text);
                    else message.success(text);
                    setSelectedRowKeys([]);
                    fetchContents();
                } catch (error: any) {
                    message.error(safeErrorText(error, '批量删除失败，请稍后重试'));
                }
            },
        });
    };

    // 手机（<768px）上表格横向溢出、标题一字一行：窄屏改为卡片列表，标题区单列。
    const stripAiPrefix = (text: string) => text.replace(/^【本内容由 AI 生成】\s*/, '');
    const renderCard = (record: any) => (
        <div key={record.key} className="cn-card min-w-0 p-4">
            <div className="flex items-start gap-3">
                <input
                    type="checkbox"
                    aria-label="选择这条内容"
                    className="mt-1 h-4 w-4 shrink-0"
                    checked={selectedRowKeys.includes(record.key)}
                    onChange={(e) => setSelectedRowKeys(e.target.checked
                        ? [...selectedRowKeys, record.key]
                        : selectedRowKeys.filter((k) => k !== record.key))}
                />
                {contentCoverUrl(record) ? (
                    <Image src={contentCoverUrl(record)!} alt="封面" width={64} height={64} unoptimized className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                ) : <CoverPlaceholder type={record.type} />}
                <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold leading-6 text-zinc-900">{record.title || '未命名内容'}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                        <StatusPill>{contentTypeText(record.type)}</StatusPill>
                        {record.source === 'ai' ? <StatusPill tone="brand">AI 生成</StatusPill> : <StatusPill>手动创建</StatusPill>}
                    </div>
                    <div className="mt-2">{renderStatus(record)}</div>
                    <p className="mt-2 text-xs text-zinc-600">{record.created_at}</p>
                    {record.body ? (
                        <p className="mt-3 line-clamp-2 text-sm leading-6 text-zinc-600">{stripAiPrefix(readableMarkdown(String(record.body)))}</p>
                    ) : null}
                </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 border-t border-zinc-100 pt-2">
                {record.body ? <SpeakButton compact text={readableMarkdown(String(record.body))} /> : null}
                <span className="sr-only">{continueCreating(record)}</span>
                <ActionMenu items={contentMenu(record)} />
            </div>
        </div>
    );

    return (
        <div className="min-w-0 px-0 sm:px-6">
            <ComplianceReviewNotice highRisk={compliance?.level === 'violation'} />
            <div className="mb-6 mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="m-0 whitespace-nowrap text-2xl font-bold">内容库管理</h1>
                    <Text type="secondary">管理您的所有 AI 创作与手动上传的内容</Text>
                </div>
                <Button type="primary" icon={<PlusOutlined aria-hidden />} size="large" className="self-start sm:self-auto" style={{ borderRadius: 8 }} onClick={() => openEditor('create')}>
                    新建内容
                </Button>
            </div>

            <Card style={{ borderRadius: 12, border: '1px solid #f1f5f9' }} styles={{ body: { padding: 16 } }}>
                <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 flex-col gap-3 sm:flex-row">
                        <Search
                            placeholder="搜索标题或正文"
                            allowClear
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                            onSearch={(value) => fetchContents(value)}
                            className="w-full sm:w-80"
                            prefix={<SearchOutlined aria-hidden />}
                            size="large"
                        />
                        <Select
                            className="w-full sm:w-40"
                            value={statusFilter}
                            onChange={setStatusFilter}
                            size="large"
                        >
                            <Option value="all">全部内容状态</Option>
                            <Option value="draft">草稿</Option>
                            <Option value="pending_review">待审核</Option>
                            <Option value="approved">已通过</Option>
                            <Option value="rejected">已驳回</Option>
                            <Option value="published">已发布</Option>
                        </Select>
                    </div>

                    {selectedRowKeys.length > 0 && (
                        <Space wrap>
                            <Tag color="blue">已选中 {selectedRowKeys.length} 项</Tag>
                            <Button danger onClick={handleBatchDelete}>批量永久删除</Button>
                        </Space>
                    )}
                </div>

                <div className="space-y-3 md:hidden">
                    {loading ? (
                        <p className="text-sm text-zinc-500">内容加载中…</p>
                    ) : filteredData.length === 0 ? (
                        <p className="text-sm text-zinc-500">暂无内容</p>
                    ) : (
                        filteredData.map(renderCard)
                    )}
                    {!loading && filteredData.length > 0 && <p className="text-center text-xs text-zinc-600">共 {filteredData.length} 条内容</p>}
                </div>

                <div className="hidden md:block">
                <Table
                    rowSelection={rowSelection}
                    columns={columns}
                    dataSource={filteredData}
                    loading={loading}
                    pagination={{
                        total: filteredData.length,
                        pageSize: 10,
                        showSizeChanger: true,
                        showTotal: (total) => `共 ${total} 条内容`,
                    }}
                    style={{ background: '#fff' }}
                    scroll={{ x: 'max-content' }}
                />
                </div>
            </Card>

            <Modal
                open={editor !== null}
                title={editor?.mode === 'create' ? '新建内容' : '编辑内容'}
                okText="保存"
                cancelText="取消"
                confirmLoading={saving}
                okButtonProps={{ disabled: Boolean(editorError), className: 'cn-cjk-pair' }}
                cancelButtonProps={{ className: 'cn-cjk-pair' }}
                onOk={() => void saveEditor()}
                onCancel={() => setEditor(null)}
                width={720}
                style={{ maxWidth: 'calc(100vw - 32px)' }}
                destroyOnHidden
            >
                {editor?.record?.status === 'rejected' && reviewNote(editor.record) && (
                    <Alert type="error" showIcon className="mb-4" message={reviewNote(editor.record)!.text} />
                )}
                {editor?.record?.source === 'ai' && (
                    <Alert type="info" showIcon className="mb-4" message="这是 AI 生成的内容，保存时会自动保留开头的「AI 生成」标识。" />
                )}
                <label className="mb-1 block text-sm text-zinc-600" htmlFor="content-editor-title">标题</label>
                <Input id="content-editor-title" className="mb-4" maxLength={200} value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} placeholder="内容标题" />
                <label className="mb-1 block text-sm text-zinc-600" htmlFor="content-editor-body">正文</label>
                <VoiceField mic={<VoiceMicButton onFinal={(spoken) => setDraftBody((current) => appendVoice(current, spoken))} />}>
                    <Input.TextArea id="content-editor-body" rows={10} value={draftBody} onChange={(e) => setDraftBody(e.target.value)} onMouseUp={(event) => {
                        const selected = window.getSelection()?.toString().trim();
                        if (selected) setNoteQuote(selected.slice(0, 200));
                        else setNoteQuote((event.target as HTMLTextAreaElement).value.slice(0, 0));
                    }} placeholder="正文内容" />
                </VoiceField>
                <p className="mt-2 text-xs text-zinc-600">{editorError && (draftTitle || draftBody) ? editorError : '保存后是草稿，点「提交审核」，审核通过后才能发布。'}</p>
                {editor?.mode === 'edit' && editor.record?.status !== 'published' && (
                    <div className="mt-3 space-y-2">
                        <Input aria-label="批注引用的段落" placeholder="选中的段落" value={noteQuote} onChange={(e) => setNoteQuote(e.target.value)} />
                        <Input.TextArea aria-label="批注" rows={2} placeholder="批注。要@成员时填写成员编号" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
                        <Button onClick={() => void apiClient.post(`/contents/${editor.record.id}/notes`, { quote: noteQuote, note: noteText }).then(() => { message.success('批注已保存'); setNoteText(''); }).catch((error) => message.error(safeErrorText(error, '批注失败')))}>添加批注</Button>
                    </div>
                )}
                {editor?.record?.status === 'published' && <p className="mt-2 text-xs text-zinc-500">已发布内容的批注只读。</p>}
                {editorCompliance && (
                    <ComplianceResultView
                        view={editorCompliance}
                        text={[draftTitle, draftBody].filter(Boolean).join('\n')}
                        contentId={editor?.mode === 'edit' && typeof editor.record?.id === 'string' ? editor.record.id : undefined}
                        onFixed={(next) => {
                            const title = draftTitle;
                            const prefix = title ? `${title}\n` : '';
                            if (prefix && next.text.startsWith(prefix)) setDraftBody(next.text.slice(prefix.length));
                            else if (!title) setDraftBody(next.text);
                            else {
                                const splitAt = next.text.indexOf('\n');
                                if (splitAt === -1) setDraftBody(next.text);
                                else {
                                    setDraftTitle(next.text.slice(0, splitAt));
                                    setDraftBody(next.text.slice(splitAt + 1));
                                }
                            }
                            setEditorCompliance(next.view);
                        }}
                    />
                )}
            </Modal>

            <Modal
                open={rejectFor !== null}
                title={`驳回：${rejectFor?.title || '未命名内容'}`}
                okText="驳回"
                okButtonProps={{ danger: true, disabled: Boolean(rejectError), className: 'cn-cjk-pair' }}
                cancelText="取消"
                cancelButtonProps={{ className: 'cn-cjk-pair' }}
                confirmLoading={rejecting}
                onOk={() => void submitReject()}
                onCancel={() => setRejectFor(null)}
                style={{ maxWidth: 'calc(100vw - 32px)' }}
            >
                <p className="mb-2 text-sm text-zinc-600">请写明需要修改的地方，作者会在内容库看到这段原因。</p>
                <Input.TextArea rows={4} maxLength={500} showCount value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="例如：标题里的「最好」属于绝对化用语，请改为具体描述" />
                {rejectReason && rejectError && <p className="mt-1 text-xs text-red-600">{rejectError}</p>}
            </Modal>

            <Modal
                open={selfConfirmFor !== null}
                title="自行确认后发布"
                okText="确认可以发布"
                cancelText="取消"
                okButtonProps={{ disabled: !selfChecked || Boolean(selfBlock) }}
                cancelButtonProps={{ className: 'cn-cjk-pair' }}
                confirmLoading={selfConfirming}
                onOk={() => void submitSelfConfirm()}
                onCancel={() => setSelfConfirmFor(null)}
                style={{ maxWidth: 'calc(100vw - 32px)' }}
            >
                <Alert
                    type="warning"
                    showIcon
                    className="mb-4"
                    message="你的工作区里没有其他所有者或管理员，没有人能替你审核"
                    description="确认后这条内容会标记为「所有者自行确认」，并记录确认人和时间，以后添加的团队成员也能在内容库看到。如需他人把关，可以在团队页邀请管理员后再由对方审核。"
                />
                {selfBlock && <Alert type="error" showIcon className="mb-3" message={selfBlock} />}
                <p className="mb-2 text-sm font-medium text-zinc-800">「{selfConfirmFor?.title || '未命名内容'}」</p>
                <ul className="mb-3 list-disc pl-5 text-sm text-zinc-700">
                    {PRE_PUBLISH_CHECKLIST.map((item) => <li key={item.id}>{item.label}：{item.detail}</li>)}
                </ul>
                <Checkbox checked={selfChecked} onChange={(e) => setSelfChecked(e.target.checked)}>
                    我已自行检查：没有违禁词和「最好」「第一」之类的绝对化用语；AI 生成的内容保留了「AI 生成」标识；图文不侵犯他人权利。
                </Checkbox>
                <Input className="mt-3" maxLength={200} value={selfNote} onChange={(e) => setSelfNote(e.target.value)} placeholder="备注（选填），例如：已核对产品功效描述" />
            </Modal>

            <Modal
                open={manualFor !== null}
                transitionName=""
                maskTransitionName=""
                title={`发布：${manualFor?.title || '未命名内容'}`}
                okText="创建人工发布任务"
                cancelText="取消"
                cancelButtonProps={{ className: 'cn-cjk-pair' }}
                confirmLoading={creatingManual}
                okButtonProps={{
                    disabled: manualPlatforms.length === 0
                        || compliance?.level === 'violation'
                        || (compliance?.level === 'risk' && !riskAck),
                }}
                onOk={() => void createManualTasks()}
                onCancel={() => setManualFor(null)}
                style={{ maxWidth: 'calc(100vw - 32px)' }}
                styles={{ body: { maxHeight: 'calc(100vh - 180px)', overflowY: 'auto' } }}
            >
                <div role="group" aria-label="发布平台" className="mb-4 flex flex-wrap gap-x-3 gap-y-2">
                    {MANUAL_PLATFORMS.map((platform) => (
                        <Checkbox
                            key={platform.id}
                            checked={manualPlatforms.includes(platform.id)}
                            onChange={(event) => {
                                const on = event.target.checked;
                                setManualPlatforms((current) => (
                                    on
                                        ? (current.includes(platform.id) ? current : [...current, platform.id])
                                        : current.filter((id) => id !== platform.id)
                                ));
                            }}
                        >
                            <PlatformGlyph platform={platform.id} /> <span>{platform.name}</span>
                        </Checkbox>
                    ))}
                </div>
                <Alert type="info" showIcon className="mb-4" message={PUBLISH_CHANNEL_NOTICE} />
                <Collapse
                    className="mb-3"
                    defaultActiveKey={[]}
                    items={[
                        {
                            key: 'checklist',
                            label: '未勾选检查清单',
                            children: (
                                <ul className="mb-0 list-disc pl-5 text-sm text-zinc-700">
                                    {PRE_PUBLISH_CHECKLIST.map((item) => <li key={item.id}>{item.label}：{item.detail}</li>)}
                                </ul>
                            ),
                        },
                        {
                            key: 'risk',
                            label: '风险依据与体检报告',
                            children: (
                                <div className="space-y-3">
                                    {compliance ? <ComplianceResultView view={compliance} /> : <p className="text-sm text-zinc-500">正在读取风险依据…</p>}
                                    {manualFor ? <PrePublishReportView text={String(manualFor.content || manualFor.body || manualFor.title || '')} title={manualFor.title} platform={manualPlatforms[0] || 'xhs'} /> : null}
                                </div>
                            ),
                        },
                    ]}
                />
                {compliance?.level === 'risk' && (
                    <Checkbox className="mt-3" checked={riskAck} onChange={(e) => setRiskAck(e.target.checked)}>
                        我已自行核对以上风险。这不是法律意见。
                    </Checkbox>
                )}
                {publishError && <p className="mt-2 text-sm text-red-600" role="alert">{publishError}</p>}
                <WechatPublishDialog
                    embedded
                    open={manualFor !== null}
                    contentId={manualFor?.id || ''}
                    onClose={() => undefined}
                    onFinished={(text) => {
                        message.success(text);
                        setManualFor(null);
                        router.push('/publish');
                    }}
                />
            </Modal>

            <Modal open={versionFor !== null} title="版本历史" onCancel={() => setVersionFor(null)} footer={null} width={720}>
                {versionRows.length === 0 ? <p>还没有历史版本</p> : (
                    <div className="space-y-3">
                        <div className="flex flex-wrap gap-2">
                            {versionRows.map((row) => (
                                <Button key={row.id} size="small" type={versionPick?.id === row.id ? 'primary' : 'default'} onClick={() => setVersionPick(row)}>第 {row.version} 版</Button>
                            ))}
                        </div>
                        {versionPick && (
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-sm">
                                <div>
                                    <p className="font-medium">当前</p>
                                    <p className="whitespace-pre-wrap">{versionFor?.title}</p>
                                    <p className="whitespace-pre-wrap">{versionFor?.body || '没有正文'}</p>
                                </div>
                                <div>
                                    <p className="font-medium">所选版本</p>
                                    <p className="whitespace-pre-wrap">{versionPick.title || '未命名'}</p>
                                    <p className="whitespace-pre-wrap">{textDiff(String(versionFor?.body || ''), String(versionPick.body || '')).map((part, index) => part.kind === 'del' ? <del key={index}>{part.text}</del> : part.kind === 'add' ? <ins key={index}>{part.text}</ins> : <span key={index}>{part.text}</span>)}</p>
                                    <Button className="mt-2" onClick={() => void rollbackVersion()}>回滚到这一版</Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            <Modal open={shareFor !== null} title="外部审阅" onCancel={() => setShareFor(null)} footer={null}>
                <Button onClick={() => void createShare()}>生成审阅链接</Button>
                {shareLink && (
                    <div className="mt-3 flex gap-2">
                        <Input aria-label="审阅链接" readOnly value={shareLink} />
                        <Button onClick={() => void copyShare()}>复制链接</Button>
                    </div>
                )}
                <ul className="mt-3 space-y-2 text-sm">
                    {shares.length === 0 ? <li>还没有审阅链接</li> : shares.map((share) => (
                        <li key={share.id} className="flex items-center justify-between gap-2">
                            <span>{share.revokedAt ? '已撤销' : '有效'} · {String(share.expiresAt || '').slice(0, 16)}</span>
                            {!share.revokedAt && <Button size="small" onClick={() => void revokeShare(share.id)}>撤销</Button>}
                        </li>
                    ))}
                </ul>
            </Modal>

            <Modal
                open={previewFor !== null}
                title={previewFor?.title || '未命名内容'}
                footer={null}
                onCancel={() => { stopSpeech(); setPreviewFor(null); }}
                destroyOnClose
                width={720}
                style={{ maxWidth: 'calc(100vw - 32px)' }}
            >
                <div className="space-y-3">
                    <div className="flex flex-wrap gap-1">
                        <Tag>{contentTypeText(previewFor?.type)}</Tag>
                        <Tag color={statusColors[previewFor?.status] || 'default'}>{contentStatusText(previewFor?.status)}</Tag>
                        {previewFor?.source === 'ai' ? <Tag color="purple">AI 生成</Tag> : <Tag>手动创建</Tag>}
                    </div>
                    {previewFor?.cover_url && (
                        <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100">
                            <Image src={previewFor.cover_url} alt="封面" fill unoptimized className="object-cover" sizes="448px" />
                            {previewFor.source === 'ai' && <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">AI 生成</div>}
                        </div>
                    )}
                    <VoiceReadout speak={previewFor?.body ? <SpeakButton compact text={readableMarkdown(String(previewFor.body))} /> : <span />}>
                        <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap break-words text-sm leading-7 text-zinc-700">
                            {previewFor?.body ? readableMarkdown(String(previewFor.body)) : '这条内容还没有正文'}
                        </div>
                    </VoiceReadout>
                    <div>{continueCreating(previewFor)}</div>
                </div>
            </Modal>
        </div>
    );
}

export default function ContentsPage() {
    return (
        <React.Suspense fallback={<div>内容加载中…</div>}>
            <ContentsContent />
        </React.Suspense>
    );
}
