'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import {
    Button,
    Card,
    Tag,
    Modal,
    Form,
    Input,
    Select,
    Empty,
    Segmented,
    Table,
    Badge,
    Tooltip,
    Avatar,
    Divider,
    Space,
} from 'antd';
import { message } from '@/lib/antd-app';
import {
    CalendarOutlined,
    PlusOutlined,
    ClockCircleOutlined,
    EditOutlined,
    DeleteOutlined,
    CheckCircleOutlined,
    ExclamationCircleOutlined,
    UnorderedListOutlined,
    GlobalOutlined,
    FilterOutlined,
    AppstoreOutlined,
    ExclamationCircleFilled,
    LoadingOutlined
} from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { useThemeStore } from '@/store/themeStore';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { mapPublishTasks, type CalendarTask } from '@/lib/page-data';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import clsx from 'clsx';
import dayjs from 'dayjs';

const { TextArea } = Input;
const { Option } = Select;

// ==================== Types ====================
type PublishTask = CalendarTask;

const STATUS_BADGE: Record<CalendarTask['status'], { badge: 'processing' | 'success' | 'error' | 'default' | 'warning'; text: string }> = {
    scheduled: { badge: 'processing', text: '待发布' },
    published: { badge: 'success', text: '已发布' },
    failed: { badge: 'error', text: '发布失败' },
    cancelled: { badge: 'default', text: '已取消' },
    manual_pending: { badge: 'warning', text: '待人工发布' },
    manual_done: { badge: 'success', text: '已人工发布' },
};

const PLATFORMS = [
    { id: 'xhs', name: '小红书', color: '#ef4444', icon: '📕' },
    { id: 'douyin', name: '抖音', color: '#1a1a1a', icon: '🎵' },
    { id: 'weixin', name: '视频号', color: '#07c160', icon: '💬' },
    { id: 'wechat_mp', name: '公众号', color: '#16a34a', icon: '📰' },
    { id: 'bilibili', name: 'B站', color: '#00a1d6', icon: '📺' },
    { id: 'weibo', name: '微博', color: '#ff8200', icon: '📣' },
    { id: 'zhihu', name: '知乎', color: '#0066ff', icon: '💡' },
];

// ==================== Utils ====================
const getCalendarDays = (currentDate: dayjs.Dayjs) => {
    const days = [];
    const startOfMonth = currentDate.startOf('month');
    const endOfMonth = currentDate.endOf('month');
    const startDay = (startOfMonth.day() + 6) % 7;
    const daysInMonth = endOfMonth.date();

    for (let i = 0; i < startDay; i++) {
        days.push({ date: null, day: null, isCurrentMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = currentDate.date(day).format('YYYY-MM-DD');
        days.push({
            date: dateStr,
            day,
            isCurrentMonth: true,
            isToday: dateStr === dayjs().format('YYYY-MM-DD'),
        });
    }
    return days;
};

// ==================== Main Component ====================
export default function SchedulePage() {
    const { isDark } = useThemeStore();
    const searchParams = useSearchParams();
    const initialView = (searchParams.get('view') === 'list' ? 'list' : 'month') as 'month' | 'list';
    const [viewMode, setViewMode] = useState<'month' | 'list'>(initialView);
    const [currentMonth, setCurrentMonth] = useState(dayjs());
    const [isLoading, setIsLoading] = useState(false);
    const [tasks, setTasks] = useState<PublishTask[]>([]);
    const [selectedDate, setSelectedDate] = useState<string | null>(dayjs().format('YYYY-MM-DD'));
    const [filterPlatform, setFilterPlatform] = useState<string>('all');
    const highlightId = searchParams.get('highlight') || '';

    useEffect(() => {
        const view = searchParams.get('view');
        if (view === 'list' || view === 'month') {
            setViewMode(view);
        }
        const focus = searchParams.get('date');
        if (focus && /^\d{4}-\d{2}-\d{2}$/.test(focus)) {
            setSelectedDate(focus);
            setCurrentMonth(dayjs(focus));
        }
    }, [searchParams]);

    useEffect(() => {
        if (!highlightId) return;
        const hit = tasks.find((task) => task.id === highlightId);
        if (!hit) return;
        setSelectedDate(hit.date);
        setCurrentMonth(dayjs(hit.date));
    }, [highlightId, tasks]);

    const fetchTasks = useCallback(async () => {
        setIsLoading(true);
        try {
            // 平台筛选在前端做（filterPlatform 是平台，不是任务状态）；后端返回 { tasks, pagination }
            const res = await apiClient.get<any>('/publish/tasks?pageSize=100');
            setTasks(mapPublishTasks(res));
        } catch (e) {
            console.error('Failed to fetch tasks', e);
            message.error('发布任务加载失败，请稍后重试');
            setTasks([]);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        void fetchTasks();
    }, [fetchTasks]);

    const filteredTasks = filterPlatform === 'all' ? tasks : tasks.filter(t => t.platforms.includes(filterPlatform));
    const calendarDays = getCalendarDays(currentMonth);

    const getTasksForDate = (date: string | null) => filteredTasks.filter(task => task.date === date);

    const hasConflict = (task: PublishTask) => {
        return tasks.some((other) => {
            if (other.id === task.id || other.date !== task.date || other.time !== task.time) return false;
            if (other.status === 'cancelled' || other.status === 'failed' || task.status === 'cancelled' || task.status === 'failed') return false;
            if (task.account || other.account) return Boolean(task.account) && task.account === other.account;
            return task.platforms.some((platform) => other.platforms.includes(platform));
        });
    };

    const handleDateClick = (date: string | null) => {
        if (date) setSelectedDate(date);
    };

    // Monthly View
    const renderMonthView = () => (
        <div>
        {tasks.some((task) => hasConflict(task)) && <p role="alert" className="mb-3 text-sm text-amber-700">同一账号在这一分钟已有任务</p>}
        <div className="grid grid-cols-7 gap-px bg-zinc-200 dark:bg-zinc-800 rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 shadow-sm relative">
            {isLoading && <div className="absolute inset-0 bg-white/50 dark:bg-black/50 z-20 flex items-center justify-center"><LoadingOutlined aria-hidden className="text-3xl text-indigo-500" /></div>}
            {['一', '二', '三', '四', '五', '六', '日'].map(d => (
                <div key={d} className="bg-zinc-50 dark:bg-zinc-900 py-2 text-center text-xs font-bold text-zinc-700 dark:text-zinc-200 sm:py-3">{d}</div>
            ))}
            {calendarDays.map((day, i) => {
                const dayTasks = getTasksForDate(day.date);
                const isSelected = selectedDate === day.date;
                return (
                    <div
                        key={i}
                        onClick={() => handleDateClick(day.date)}
                        onDragOver={(event) => { if (window.innerWidth >= 640) event.preventDefault(); }}
                        onDrop={(event) => {
                            event.preventDefault();
                            const taskId = event.dataTransfer.getData('text/task-id');
                            const title = event.dataTransfer.getData('text/topic-title');
                            const when = `${day.date}T09:00:00+08:00`;
                            const moving = tasks.find((task) => task.id === taskId);
                            const sameMinute = (task: PublishTask) => task.date === day.date && task.time === '09:00' && task.status !== 'cancelled' && task.status !== 'failed' && task.id !== taskId;
                            const occupied = tasks.some((task) => sameMinute(task) && (
                                taskId
                                    ? (moving?.account ? task.account === moving.account : !task.account && task.platforms.includes(moving?.platforms[0] || 'xhs'))
                                    : !task.account && task.platforms.includes('xhs')
                            ));
                            if (occupied) {
                                message.warning('同一账号在这一分钟已有任务');
                                return;
                            }
                            const done = () => { message.success(taskId ? '已改期' : '已创建计划占位'); void fetchTasks(); };
                            const fail = (error: unknown) => {
                                const text = safeErrorText(error, taskId ? '改期失败' : '占位失败');
                                if (text.includes('同一账号')) message.warning(text);
                                else message.error(text);
                            };
                            if (taskId) void apiClient.post(`/publish/tasks/${taskId}/reschedule`, { scheduledAt: when }).then(done).catch(fail);
                            else if (title) void apiClient.post('/publish/placeholders', { title: title.slice(0, 80), platform: 'xhs', scheduledAt: when }).then(done).catch(fail);
                        }}
                        className={clsx(
                            "min-h-[56px] sm:min-h-[120px] min-w-0 p-1 sm:p-2 transition-all cursor-pointer relative",
                            day.isCurrentMonth ? "bg-white dark:bg-zinc-900" : "bg-zinc-50/50 dark:bg-zinc-950/50 opacity-50",
                            isSelected && "ring-2 ring-inset ring-indigo-500 z-10",
                            day.isToday && "bg-indigo-50/30"
                        )}
                    >
                        <span className={clsx("text-xs font-medium", day.isToday ? "text-indigo-600 font-bold" : "text-zinc-500")}>
                            {day.day}
                        </span>
                        {/* 手机上格子只有约 50px 宽：只显示任务数，详情看下方「本日任务」 */}
                        {dayTasks.length > 0 && (
                            <div className="mt-1 sm:hidden">
                                <span className="inline-block rounded bg-indigo-50 px-1 text-[10px] font-bold text-indigo-700">{dayTasks.length} 项</span>
                            </div>
                        )}
                        <div className="mt-1 space-y-1 hidden sm:block">
                            {dayTasks.slice(0, 3).map(t => (
                                <div
                                    key={t.id}
                                    draggable={t.status !== 'published' && t.status !== 'manual_done'}
                                    onDragStart={(event) => { event.stopPropagation(); event.dataTransfer.setData('text/task-id', t.id); }}
                                    className={clsx(
                                        "text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 truncate border flex items-center gap-1",
                                        t.id === highlightId ? "border-amber-400 ring-2 ring-amber-300 bg-amber-50" : "border-indigo-100"
                                    )}
                                    data-highlight={t.id === highlightId ? 'true' : undefined}
                                >
                                    {hasConflict(t) && <ExclamationCircleFilled aria-hidden className="text-amber-500 text-[8px]" />}
                                    {t.title}
                                </div>
                            ))}
                            {dayTasks.length > 3 && <div className="text-[9px] text-zinc-400 text-center">+{dayTasks.length - 3} 更多</div>}
                        </div>
                    </div>
                );
            })}
        </div>
        </div>
    );

    // List View
    const renderListView = () => (
        <div className="min-w-0 overflow-x-auto">
        <Table
            scroll={{ x: 'max-content' }}
            loading={isLoading}
            dataSource={filteredTasks}
            rowKey="id"
            pagination={false}
            className="custom-table"
            rowClassName={(record) => record.id === highlightId ? 'bg-amber-50' : ''}
            columns={[
                {
                    title: '内容',
                    dataIndex: 'title',
                    render: (text, record) => (
                        <div className="flex items-center gap-3">
                            {record.thumbnail ? <Image src={record.thumbnail} alt="内容缩略图" width={40} height={40} unoptimized className="w-10 h-10 rounded-lg object-cover" /> : <div className="w-10 h-10 rounded-lg bg-zinc-100 flex items-center justify-center" aria-label="暂无缩略图">📄</div>}
                            <div>
                                <div className="font-bold text-sm">{text}</div>
                                <div className="text-[10px] text-zinc-400">{record.account || '默认账号'}</div>
                            </div>
                        </div>
                    )
                },
                {
                    title: '平台',
                    dataIndex: 'platforms',
                    render: (pids: string[]) => (
                        <div className="flex gap-1">
                            {pids.map(id => <span key={id}>{PLATFORMS.find(x => x.id === id)?.icon || '🌐'}</span>)}
                        </div>
                    )
                },
                {
                    title: '发布时间',
                    render: (_, record) => (
                        <div className="text-xs">
                            <div className="font-medium text-zinc-700">{record.date}</div>
                            <div className="text-zinc-400">{record.time}</div>
                        </div>
                    )
                },
                {
                    title: '状态',
                    dataIndex: 'status',
                    render: (status: CalendarTask['status']) => (
                        <Badge status={STATUS_BADGE[status].badge} text={STATUS_BADGE[status].text} />
                    )
                }
            ]}
        />
        </div>
    );

    return (
        <div className="max-w-[1400px] mx-auto min-w-0 space-y-6">
            <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                    <h1 className="whitespace-nowrap text-2xl font-bold">排期日历</h1>
                    <p className="mt-1 text-sm text-zinc-500">{currentMonth.format('YYYY年M月')} · 周一起始</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button aria-label="上个月" onClick={() => setCurrentMonth(currentMonth.subtract(1, 'month'))}>上个月</Button>
                    <Button aria-label="下个月" onClick={() => setCurrentMonth(currentMonth.add(1, 'month'))}>下个月</Button>
                    <Select value={filterPlatform} onChange={setFilterPlatform} style={{ width: 140 }}>
                        <Option value="all">全部平台</Option>
                        {PLATFORMS.map(p => <Option key={p.id} value={p.id}>{p.icon} {p.name}</Option>)}
                    </Select>
                    <Segmented value={viewMode} onChange={(v) => setViewMode(v as any)} options={[{ label: '日历', value: 'month', icon: <CalendarOutlined aria-hidden /> }, { label: '列表', value: 'list', icon: <UnorderedListOutlined aria-hidden /> }]} />
                    {/* 排期必须绑定真实内容与平台账号，由内容工作室创建发布任务；这里不再有只存在于页面内存里、刷新即消失的「假排期」。 */}
                    <Link href="/studio"><Button type="primary" icon={<PlusOutlined aria-hidden />} className="bg-indigo-600 rounded-xl">去内容工作室排期</Button></Link>
                </div>
            </header>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="min-w-0 lg:col-span-9">{viewMode === 'month' ? renderMonthView() : renderListView()}</div>
                <div className="min-w-0 space-y-4 lg:col-span-3">
                    <Card title={<div className="flex justify-between items-center"><span className="text-sm">本日任务</span> <Tag className="m-0 text-[10px]">{selectedDate}</Tag></div>} className="glass-card shadow-sm">
                        <div className="space-y-3">
                            {getTasksForDate(selectedDate).length > 0 ? getTasksForDate(selectedDate).map(t => (
                                <div
                                    key={t.id}
                                    data-highlight={t.id === highlightId ? 'true' : undefined}
                                    className={clsx(
                                        "group p-3 rounded-xl border hover:border-indigo-200 transition-all",
                                        t.id === highlightId && "border-amber-400 bg-amber-50 ring-2 ring-amber-300"
                                    )}
                                >
                                    <h4 className="text-xs font-bold truncate">{t.title}</h4>
                                    <div className="text-[10px] text-zinc-500">{t.time}</div>
                                    {t.id === highlightId ? <p className="mt-1 text-[10px] font-bold text-amber-700">刚排进日历</p> : null}
                                </div>
                            )) : <Empty description="无排期任务" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                        </div>
                    </Card>
                </div>
            </div>

            <style jsx global>{`
                .glass-card { background: rgba(255,255,255,0.7); backdrop-filter: blur(10px); border-radius: 16px; }
            `}</style>
        </div>
    );
}
