'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FireFilled, ThunderboltFilled, ArrowRightOutlined, SearchOutlined, ClockCircleOutlined, RiseOutlined, LoadingOutlined, AreaChartOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { Input, Button, Tag, Empty, Card, Modal, Row, Col, Space, Typography, List, Divider, Alert } from 'antd';
import { message } from '@/lib/antd-app';
import { motion, AnimatePresence } from 'framer-motion';
import { apiClient } from '@/lib/api-client';
import { flattenViralAnalysis, parseHotTopics } from '@/lib/page-data';
import { formatCnDate, formatHeat, platformDisplay } from '@/lib/cn-display';
import { PlatformGlyph } from '@/components/ui/cn-kit';
import { AI_TEXT_LABEL } from '@/lib/ai-content-label';
import { safeErrorText } from '@/lib/api-error';
import { SpeakButton, VoiceField, VoiceMicButton, VoiceReadout, appendVoice } from '@/components/voice/VoiceControls';
import { useRouter } from 'next/navigation';
import { TopicInbox } from '@/components/hot/TopicInbox';
import clsx from 'clsx';
import { copyTextOrThrow } from '@/lib/copy-text';

const { TextArea } = Input;
const { Title, Text, Paragraph } = Typography;

interface HotTopic {
    id: string;
    title: string;
    heat: number;
    platform: string;
    prediction: 'rising' | 'stable' | 'falling';
    tags: string[];
    fetchedAt?: string;
    source?: string;
}

export default function HotPage() {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState('all');
    const [hotTopics, setHotTopics] = useState<HotTopic[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [showAnalyzer, setShowAnalyzer] = useState(false);
    const [analysisInput, setAnalysisInput] = useState('');
    const [analysisResult, setAnalysisResult] = useState<any>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);

    const [notice, setNotice] = useState('');

    const fetchHotTopics = useCallback(async () => {
        setIsLoading(true);
        try {
            // 真实路由是 GET /hot/list。没有数据源就如实显示原因，不再用写死的「热点」兜底。
            const query = activeTab === 'all' ? '' : `?platform=${encodeURIComponent(activeTab)}`;
            const res = await apiClient.get<any>(`/hot/list${query}`);
            const parsed = parseHotTopics(res);
            setHotTopics(parsed.topics);
            setNotice(parsed.notice);
        } catch (error) {
            setHotTopics([]);
            setNotice(safeErrorText(error, '热点加载失败，请稍后重试'));
        } finally {
            setIsLoading(false);
        }
    }, [activeTab]);

    useEffect(() => {
        void fetchHotTopics();
    }, [fetchHotTopics]);

    // 拆解失败的原因常驻在弹窗里（原来只有一闪而过的提示，生产构建里还显示不出来）
    const [analysisError, setAnalysisError] = useState('');
    const handleAnalyze = async () => {
        if (!analysisInput.trim()) { setAnalysisError('请先粘贴要拆解的内容'); return; }
        setIsAnalyzing(true);
        setAnalysisError('');
        setAnalysisResult(null);
        try {
            const res = await apiClient.post<any>('/ai/analyze/viral', { content: analysisInput });
            // 同上：需先解包 TransformInterceptor 的信封
            setAnalysisResult(res?.data?.analysis ?? res?.analysis);
        } catch (e) {
            const reason = safeErrorText(e, 'AI 服务暂不可用，请稍后再试');
            setAnalysisError(reason);
            message.error(reason);
        } finally {
            setIsAnalyzing(false);
        }
    };

    return (
        <div className="max-w-[1400px] mx-auto p-4 md:p-8 space-y-12">
            <div className="bg-zinc-900 rounded-3xl p-6 text-white relative overflow-hidden shadow-2xl sm:rounded-[40px] sm:p-10">
                <div aria-hidden className="pointer-events-none absolute top-0 right-0 w-[500px] h-[500px] bg-indigo-500/20 rounded-full blur-[120px] -translate-y-1/2 translate-x-1/2" />
                <div className="max-w-2xl relative z-10">
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                        <h1 className="text-3xl md:text-5xl font-black mb-4">热点与爆款拆解</h1>
                        <p className="text-zinc-300 text-base sm:text-lg mb-8">没有签约的授权热点源时，本页展示「待签约接入授权热点源」，不会编造热度。你可以手动录入热点或行业选题，再一键进入去 AI 味创作。</p>
                        <div className="flex gap-4">
                            <Button size="large" icon={<ThunderboltOutlined aria-hidden />} onClick={() => setShowAnalyzer(true)} className="h-14 px-8 rounded-2xl bg-white text-zinc-900 border-none font-bold hover:scale-105 transition-all">AI 爆款拆解</Button>
                        </div>
                    </motion.div>
                </div>
            </div>

            {!isLoading && hotTopics.length === 0 && (
                <div className="space-y-4">
                    <div className="rounded-3xl border border-dashed border-zinc-300 p-6 text-center text-zinc-700" data-testid="hot-unsigned-empty">
                        <p className="text-lg font-bold">{notice || '待签约接入授权热点源'}</p>
                        <p className="mt-2 text-sm text-zinc-500">尚未配置已签约的授权外部数据源。这里不展示模拟热榜，也不使用假抓取数据。</p>
                    </div>
                    <TopicInbox nativeTone />
                </div>
            )}
            {!isLoading && hotTopics.length > 0 && <TopicInbox nativeTone />}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {isLoading ? [1, 2, 3, 4].map(i => <div key={i} className="h-64 bg-zinc-100 animate-pulse rounded-3xl" />) :
                    hotTopics.map((topic, idx) => (
                        <motion.div key={topic.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: idx * 0.1 }}>
                            <Card className="rounded-[32px] border-none shadow-sm hover:shadow-xl transition-all cursor-pointer group hover:-translate-y-2 !bg-white dark:!bg-zinc-900" styles={{ body: { padding: '24px' } }}>
                                <div className="flex justify-between mb-6">
                                    <div data-testid="hot-platform" data-name={platformDisplay(topic.platform).name} className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-xl" aria-label={platformDisplay(topic.platform).name}>
                                        <PlatformGlyph platform={topic.platform} />
                                    </div>
                                    {topic.prediction === 'rising' && <Tag color="red" className="m-0 border-none font-bold px-2 rounded-lg">热度上升</Tag>}
                                </div>
                                <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-50 mb-2 line-clamp-2 min-h-14">{topic.title}</h3>
                                <p className="mb-4 text-xs leading-5 text-zinc-600 dark:text-zinc-300">来源平台/机构：{topic.source || '未标明'} · 抓取时间：{formatCnDate(topic.fetchedAt, true) || '时间未提供'}</p>
                                <div className="flex items-center justify-between mt-auto">
                                    <div data-testid="hot-heat" className="text-zinc-700 dark:text-zinc-200 text-xs font-bold"><AreaChartOutlined aria-hidden /> {formatHeat(topic.heat)} 热度</div>
                                    <Button shape="circle" aria-label="用这个选题去创作" icon={<ArrowRightOutlined aria-hidden />} onClick={() => router.push(`/studio?topic=${encodeURIComponent(topic.title)}&native=1`)} className="bg-zinc-900 border-none text-white transition-transform" />
                                </div>
                            </Card>
                        </motion.div>
                    ))}
            </div>

            <Modal title={null} open={showAnalyzer} footer={null} onCancel={() => { setShowAnalyzer(false); setAnalysisResult(null); setAnalysisError(''); }} width="min(800px, calc(100vw - 24px))" centered>
                <div className="p-4 space-y-6">
                    <Title level={3}>AI 爆款内容拆解</Title>
                    <VoiceField mic={<VoiceMicButton onFinal={(spoken) => setAnalysisInput((current) => appendVoice(current, spoken))} />}>
                        <TextArea rows={6} value={analysisInput} onChange={e => setAnalysisInput(e.target.value)} placeholder="粘贴爆款内容原文..." className="rounded-2xl border-zinc-200 bg-zinc-50 p-4 focus:bg-white transition-all text-lg" />
                    </VoiceField>
                    {analysisError && <Alert type="error" showIcon message="这次没有拆解成功" description={analysisError} />}
                    <Button type="primary" block size="large" onClick={handleAnalyze} loading={isAnalyzing} icon={<ThunderboltFilled aria-hidden />} className="h-16 rounded-2xl bg-indigo-600 font-bold text-lg">一键拆解</Button>
                    <AnimatePresence>
                        {analysisResult && (
                            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mt-8 bg-indigo-50/50 rounded-[32px] p-8 border border-indigo-100">
                                <Title level={4}><RiseOutlined aria-hidden /> 拆解结果</Title>
                                <p className="text-xs text-zinc-500">{AI_TEXT_LABEL}以下分析由 AI 根据你粘贴的内容生成，仅供参考，不代表平台的推荐规则。</p>
                                <Divider />
                                {(() => {
                                    const analysisCopyText = [AI_TEXT_LABEL, ...flattenViralAnalysis(analysisResult).flatMap((sec) => [sec.heading, ...sec.lines].filter(Boolean))].join('\n');
                                    return (
                                        <VoiceReadout speak={<SpeakButton text={analysisCopyText} />}>
                                            {flattenViralAnalysis(analysisResult).length === 0 ? (
                                                <p className="text-sm text-zinc-500">模型没有返回可显示的分析，请换一段内容再试。</p>
                                            ) : (
                                                <div className="space-y-4 text-sm leading-7 text-zinc-700">
                                                    {flattenViralAnalysis(analysisResult).map((section, i) => (
                                                        <div key={i}>
                                                            {section.heading && <div className="font-bold text-zinc-900">{section.heading}</div>}
                                                            {section.lines.map((line, j) => <p key={j} className="m-0 whitespace-pre-wrap break-words">{line}</p>)}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            <div className="mt-6 flex gap-4">
                                                <Button
                                                    onClick={() => {
                                                        void copyTextOrThrow(analysisCopyText).then(() => message.success('拆解结果已复制（含「AI 生成」标识）')).catch(() => message.error('复制失败，请手动选择文字复制'));
                                                    }}
                                                    className="h-12 px-8 rounded-xl"
                                                >
                                                    复制拆解结果
                                                </Button>
                                            </div>
                                        </VoiceReadout>
                                    );
                                })()}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </Modal>
        </div>
    );
}
