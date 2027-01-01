'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import NextImage from 'next/image';
import { Button, Card, Input, Select, Tag, Steps, Divider, DatePicker, TimePicker, Skeleton } from 'antd';
import { message } from '@/lib/antd-app';
import { Sparkles, Send, Image as ImageIcon, CalendarClock, Layers } from 'lucide-react';
import { ShortVideoPanel } from '@/components/video/ShortVideoPanel';
import Link from 'next/link';
import dayjs from 'dayjs';
import clsx from 'clsx';
import { apiClient } from '@/lib/api-client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAchievementStore } from '@/store/appStore';
import { trackEvent } from '@/lib/analytics';
import { isDailyLimitError, safeErrorText } from '@/lib/api-error';
import { isAiGeneratedText } from '@/lib/ai-content-label';
import { LibraryHomeCard } from '@/components/library/LibraryHomeCard';
import { PlatformVariantsCard } from '@/components/ai-create/PlatformVariantsCard';
import { ImageRecognizePanel } from '@/components/ai-create/ImageRecognizePanel';
import { TodayCard } from '@/components/home/TodayCard';
import { ComplianceReviewNotice } from '@/components/compliance/ComplianceReviewNotice';
import { ComplianceResultView } from '@/components/compliance/ComplianceResultView';
import { PlatformPreviewBoard } from '@/components/preview/PlatformPreview';
import { VariantBoard } from '@/components/ai-create/VariantBoard';
import { titleCharCount, titleLimitNote } from '@/lib/title-limit';
import { OnboardingFlow, WeekChecklist, onboardingShouldOpen } from '@/components/onboarding/OnboardingFlow';
import { highlightTerms } from '@/lib/variant-board';
import { parseCompliance, type ComplianceView } from '@/lib/compliance-view';
import { cleanDisplayedTitles, requestedTitleCount, titleStatusLabel, type TitleStatusText } from '@/lib/title-compliance';
import { isManualPlatform, PUBLISH_CHANNEL_NOTICE } from '@/lib/manual-publish';
import { WechatPublishDialog } from '@/components/wechat/WechatPublishDialog';
import { describeAiAllowance, generatedCoverUrl, parseAccountList, type AiAllowanceView } from '@/lib/page-data';
import { FormulaText, hasFormula } from '@/components/content/FormulaText';
import { stripMarkdownStars } from '@/lib/formula-preview';
import { readableMarkdown } from '@/lib/plain-markdown';
import { clearStudioDraft, readStudioDraft, writeStudioDraft } from '@/lib/studio-draft';
import { fetchCurrentUser } from '@/lib/session';
import { SpeakButton, VoiceField, VoiceMicButton, VoiceReadout, appendVoice } from '@/components/voice/VoiceControls';
import { NativeTonePanel } from '@/components/ai-create/NativeTonePanel';
import { CoverQuotePanel } from '@/components/ai-create/CoverQuotePanel';
import { PrePublishReportView } from '@/components/compliance/PrePublishReportView';
import { IconTile, InfoDisclosure, PageHeader, PlatformGlyph, QuotaCapsule } from '@/components/ui/cn-kit';
import { StructuredResult } from '@/components/common/StructuredResult';
import { Camera, Clapperboard, FileUp, PenLine } from 'lucide-react';

const { TextArea } = Input;

const PLATFORMS = [
  { id: 'xhs', name: '小红书', color: '#ff2442' },
  { id: 'douyin', name: '抖音', color: '#111111' },
  { id: 'weixin', name: '视频号', color: '#07c160' },
  { id: 'bilibili', name: 'B站', color: '#00a1d6' },
  { id: 'wechat_mp', name: '公众号', color: '#16a34a' },
  { id: 'weibo', name: '微博', color: '#ff8200' },
  { id: 'zhihu', name: '知乎', color: '#0066ff' },
  { id: 'toutiao', name: '头条号', color: '#f04142' },
  { id: 'kuaishou', name: '快手', color: '#ff4906' },
  { id: 'baijiahao', name: '百家号', color: '#2932e1' },
];

function StudioContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // 本月 AI 额度：来自 GET /billing/subscription（与 AI 接口的额度闸同一算法），不再显示签到积分
  const [allowance, setAllowance] = useState<AiAllowanceView>(() => describeAiAllowance(null));
  const { unlockAchievement, isUnlocked } = useAchievementStore();

  const [topic, setTopic] = useState('');
  // 三步向导（第3轮实测：整页纵向堆叠）：0 选主题与平台 → 1 预览内容包 → 2 适配与排期
  const [wizardStep, setWizardStep] = useState(0);
  const [style, setStyle] = useState<'professional' | 'humorous' | 'xhs_influencer' | 'cinematic' | 'storytelling'>('professional');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['xhs']);
  const [personaId, setPersonaId] = useState<string>('');
  const [skillId, setSkillId] = useState('');
  const [skillNotice, setSkillNotice] = useState('');
  const [personas, setPersonas] = useState<Array<{ id: string; name: string; banned_terms?: string }>>([]);
  const [brandCitations, setBrandCitations] = useState<Array<{ chunkId: string; heading: string; excerpt: string }>>([]);
  const [personaFields, setPersonaFields] = useState<string[]>([]);
  const [packReady, setPackReady] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [titles, setTitles] = useState<string[]>([]);
  const [titleStatuses, setTitleStatuses] = useState<TitleStatusText[]>([]);
  const [selectedTitle, setSelectedTitle] = useState('');
  const [script, setScript] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverError, setCoverError] = useState('');
  // 本次会话里的内容 / 封面是 AI 生成的：保存到内容库时标记 source=ai，分发时才会保留 AI 生成标识
  const [scriptIsAi, setScriptIsAi] = useState(false);
  const [coverIsAi, setCoverIsAi] = useState(false);
  const [linkedContentId, setLinkedContentId] = useState('');
  const [visualPrompts, setVisualPrompts] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState('');
  // 今天的 AI 总量用完：生成入口全部停用，不给重试；刷新页面也不会恢复，次日再用
  const [dailyLimit, setDailyLimit] = useState(false);
  const [complianceView, setComplianceView] = useState<ComplianceView | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);

  const [accounts, setAccounts] = useState<any[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  const [publishType, setPublishType] = useState<'immediate' | 'scheduled'>('immediate');
  const [wechatDialog, setWechatDialog] = useState<{ contentId: string } | null>(null);
  const [scheduledDate, setScheduledDate] = useState<dayjs.Dayjs | null>(null);
  const [scheduledTime, setScheduledTime] = useState<dayjs.Dayjs | null>(null);
  const [draftOwner, setDraftOwner] = useState({ userId: '', tenantId: '' });
  const [draftReady, setDraftReady] = useState(false);

  useEffect(() => {
    setShowOnboarding(onboardingShouldOpen() || searchParams.get('onboarding') === '1');
    apiClient.get<Array<{ id: string; name: string; banned_terms?: string }>>('/persona').then((rows) => {
      if (Array.isArray(rows)) setPersonas(rows);
    }).catch(() => setPersonas([]));
  }, [searchParams]);

  useEffect(() => {
    setScheduledDate(dayjs());
    setScheduledTime(dayjs().add(1, 'hour'));
  }, []);

  const derivedPrompt = useMemo(() => visualPrompts[0] || topic, [visualPrompts, topic]);

  // 每个标题单独过合规检查。生成结果里的「鼻炎根治？」不能未经检查就展示。
  useEffect(() => {
    if (!titles.length) {
      setTitleStatuses([]);
      return;
    }
    let cancelled = false;
    setTitleStatuses(titles.map(() => '检查中'));
    Promise.all(titles.map(async (title) => {
      try {
        return titleStatusLabel(parseCompliance(await apiClient.post('/ai/compliance/check', { text: title, automatic: true })));
      } catch {
        return '未能检查' as const;
      }
    })).then((labels) => {
      if (!cancelled) setTitleStatuses(labels);
    });
    return () => {
      cancelled = true;
    };
  }, [titles]);

  useEffect(() => {
    const fetchAccounts = async () => {
      setLoadingAccounts(true);
      try {
        setAccounts(parseAccountList(await apiClient.get('/accounts')));
      } catch (e) {
        console.error('Failed to fetch accounts', e);
      } finally {
        setLoadingAccounts(false);
      }
    };
    fetchAccounts();
  }, []);

  const refreshBalance = useCallback(async () => {
    try {
      setAllowance(describeAiAllowance(await apiClient.get('/billing/subscription')));
    } catch {
      setAllowance(describeAiAllowance(null));
    }
  }, []);

  useEffect(() => {
    refreshBalance();
  }, [refreshBalance]);

  // 从热点页点进来：带上选题（只预填主题，不自动生成）
  useEffect(() => {
    const preset = searchParams.get('topic');
    if (preset && !searchParams.get('contentId')) setTopic(preset.slice(0, 200));
    const platform = searchParams.get('platform');
    if (platform && !searchParams.get('contentId')) setSelectedPlatforms([platform]);
  }, [searchParams]);

  const nativeHint = searchParams.get('native') === '1';
  const analyticsHint = searchParams.get('fromAnalytics') === '1';
  const analyticsPerf = searchParams.get('perf') || '';
  const analyticsPlatform = searchParams.get('platform') || '';

  useEffect(() => {
    const contentId = searchParams.get('contentId');
    if (!contentId) return;
    setLinkedContentId(contentId);

    const loadTemplate = async () => {
      try {
        const res: any = await apiClient.get(`/contents/${contentId}`);
        const data = res?.data || res;
        if (data?.title) {
          setTopic(data.title);
          setTitles([data.title]);
          setSelectedTitle(data.title);
        }
        if (data?.body) {
          setScript(readableMarkdown(stripMarkdownStars(data.body)));
        }
        if (data?.cover_url) {
          setCoverUrl(data.cover_url);
        }

        try {
          const assetsRes: any = await apiClient.get(`/contents/${contentId}/assets`);
          const assets = assetsRes?.data?.assets || assetsRes?.assets || [];
          const scriptAsset = assets.find((asset: any) => asset.type === 'script');
          if (scriptAsset?.meta?.content) {
            setScript(readableMarkdown(stripMarkdownStars(scriptAsset.meta.content)));
          }
          const coverAsset = assets.find((asset: any) => asset.type === 'cover' && asset.url);
          if (coverAsset?.url) {
            setCoverUrl(coverAsset.url);
          }
        } catch (e) {
          // 素材读不到时正文和封面已按内容本身预填，但要让用户知道（原来静默吞掉）
          message.warning({ content: `素材没有读取成功（${safeErrorText(e, '请稍后重试')}），已用内容里保存的正文和封面。`, key: 'assets-load', duration: 5 });
        }
      } catch (e) {
        console.warn('Failed to load template content', e);
      }
    };

    loadTemplate();
  }, [searchParams]);

  const handleGeneratePack = async () => {
    if (!topic.trim()) {
      message.warning('请输入主题或一句话灵感');
      return;
    }
    setGenerationError('');
    setComplianceView(null);
    setIsGenerating(true);
    try {
      message.loading({ content: '正在构建内容包...', key: 'gen' });
      const articleRes: any = await apiClient.post('/ai/generate/article', {
        topic,
        style,
        platform: selectedPlatforms[0] || 'xhs',
        ...(personaId ? { personaId } : {}),
        ...(skillId ? { skillId } : {}),
      });

      const articleData = articleRes?.data || articleRes;
      if (typeof articleData?.content !== 'string' || !articleData.content.trim()) {
        throw new Error('没有收到有效正文，请重试；已有正文已保留');
      }
      setScript(readableMarkdown(stripMarkdownStars(articleData.content)));
      setBrandCitations(Array.isArray(articleData.brand_citations) ? articleData.brand_citations : []);
      setPersonaFields(Array.isArray(articleData.referenced_fields) ? articleData.referenced_fields.map(String) : []);
      setPackReady(true);
      setScriptIsAi(true);
      setSkillNotice(typeof articleData?.skill_notice === 'string' ? articleData.skill_notice : '');
      try {
        setComplianceView(parseCompliance(await apiClient.post('/ai/compliance/check', { text: articleData.content, automatic: true })));
      } catch {
        setComplianceView(null);
      }
      setVisualPrompts(Array.isArray(articleData?.visualPrompts) ? articleData.visualPrompts.filter((p: unknown) => typeof p === 'string') : []);

      const titleRes: any = await apiClient.post('/ai/generate/titles', {
        topic,
        platform: selectedPlatforms[0] || 'xhs',
        count: requestedTitleCount(topic, 10),
      });
      const rawTitles = titleRes?.data?.titles || titleRes?.titles || [];
      const nextTitles = cleanDisplayedTitles(Array.isArray(rawTitles) ? rawTitles : [], topic, 10);
      if (!Array.isArray(nextTitles) || !nextTitles.length || nextTitles.some((t: unknown) => typeof t !== 'string' || !t.trim())) {
        throw new Error('正文已生成，但没有收到有效标题；正文已保留，请手动填写标题或稍后重试');
      }
      setTitles(nextTitles);
      if (nextTitles.length > 0) {
        setSelectedTitle(nextTitles[0]);
      }

      await refreshBalance();
      trackEvent('content_pack_generated', {
        platform: selectedPlatforms[0] || 'xhs',
        style,
      });
      message.success({ content: '内容包生成完成', key: 'gen' });
    } catch (e: any) {
      console.error('Generation Error Detail:', e);
      if (isDailyLimitError(e)) setDailyLimit(true);
      const errorText = safeErrorText(e, '生成失败，请稍后重试');
      setGenerationError(errorText);
      message.error({ content: errorText, key: 'gen' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateCover = async () => {
    if (!derivedPrompt) {
      message.warning('请先生成内容包或填写主题');
      return;
    }
    setCoverError('');
    setIsGeneratingImage(true);
    try {
      message.loading({ content: '正在生成封面...', key: 'cover' });
      const res: any = await apiClient.post('/ai/generate/image', {
        prompt: derivedPrompt,
        style: style === 'xhs_influencer' ? 'xhs_influencer' : 'professional',
      });
      const nextCoverUrl = generatedCoverUrl(res);
      // 先确认图片可加载，再替换用户已有封面；接口返回 URL 不等于图片可用。
      await new Promise<void>((resolve, reject) => {
        const preview = new window.Image();
        const finish = (error?: Error) => {
          clearTimeout(timer);
          preview.onload = null;
          preview.onerror = null;
          if (error) reject(error); else resolve();
        };
        const timer = setTimeout(() => finish(new Error('封面图片加载超时，请重试；已有封面已保留')), 20000);
        preview.onload = () => finish();
        preview.onerror = () => finish(new Error('封面图片加载失败，请重试；已有封面已保留'));
        preview.src = nextCoverUrl;
      });
      setCoverUrl(nextCoverUrl);
      setCoverIsAi(true);
      await refreshBalance();
      trackEvent('cover_generated', {
        style,
      });
      message.success({ content: '封面已生成', key: 'cover' });
    } catch (e: any) {
      if (isDailyLimitError(e)) setDailyLimit(true);
      const errorText = safeErrorText(e, '封面生成失败');
      setCoverError(errorText);
      message.error({ content: errorText, key: 'cover' });
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleCreatePublishTasks = async () => {
    if (!script.trim()) {
      message.warning('请先生成内容包');
      return;
    }
    if (selectedPlatforms.length === 0) {
      message.warning('请选择至少一个发布平台');
      return;
    }
    if (publishType === 'scheduled' && (!scheduledDate || !scheduledTime)) {
      message.warning('请选择定时发布的日期和时间');
      return;
    }

    try {
      message.loading({ content: '正在创建发布任务...', key: 'publish' });
      const payload = {
        title: selectedTitle || topic || '未命名内容',
        body: script,
        content_type: 'article',
        cover_url: coverUrl || undefined,
        media_urls: coverUrl ? [coverUrl] : [],
        tags: ['内容工作室'],
        source: isAiGeneratedText(script, scriptIsAi || coverIsAi) ? 'ai' : 'manual',
      };
      let contentId = linkedContentId;
      let contentStatus = '';
      if (contentId) {
        const existing: any = await apiClient.get(`/contents/${contentId}`);
        const data = existing?.data || existing;
        contentStatus = String(data?.status || '');
        if (contentStatus === 'draft' || contentStatus === 'rejected') {
          await apiClient.put(`/contents/${contentId}`, {
            title: payload.title,
            body: payload.body,
            cover_url: payload.cover_url,
            media_urls: payload.media_urls,
          });
        }
      } else {
        const contentRes: any = await apiClient.post('/contents', payload);
        contentId = contentRes?.data?.id || contentRes?.content?.id || contentRes?.id;
        contentStatus = String(contentRes?.data?.status || contentRes?.content?.status || contentRes?.status || 'draft');
      }
      if (!contentId) {
        throw new Error('内容创建失败');
      }
      setLinkedContentId(String(contentId));

      try {
        const assets: Array<{ type: string; url: string; label: string; meta?: any }> = [
          { type: 'script', url: '', label: '正文脚本', meta: { content: script } },
        ];
        if (coverUrl) {
          assets.push({ type: 'cover', url: coverUrl, label: '封面图' });
        }
        await apiClient.post(`/contents/${contentId}/assets`, { assets });
      } catch (e) {
        // 素材没存上不影响内容本身已保存，但要让用户看到（原来只打 console.warn）
        message.warning({ content: `内容已保存，但脚本和封面素材没有存上（${safeErrorText(e, '请稍后重试')}），可在内容库打开后重新保存。`, key: 'assets-save', duration: 6 });
      }

      // 新内容是草稿：自动发布和人工确认发布都要求内容先审核通过（后端会拒绝）。
      // 已有内容若已审核通过，直接排期，不再新建草稿。
      if (contentStatus !== 'approved' && contentStatus !== 'published') {
        try {
          await apiClient.post(`/contents/${contentId}/submit`, {});
          message.info({ content: '内容已保存并提交审核。审核通过后，在内容库点「发布」。公众号需企业主体并完成公众号认证；其他平台复制素材后自己发布。', key: 'publish', duration: 6 });
          router.push('/contents?status=pending_review');
        } catch (e: any) {
          message.info({ content: `内容已保存为草稿，但提交审核没有成功（${safeErrorText(e, '请稍后重试')}），可在内容库点「提交审核」。`, key: 'publish', duration: 6 });
          router.push('/contents?status=draft');
        }
        return;
      }

      const scheduleAt = publishType === 'scheduled' && scheduledDate && scheduledTime
        ? dayjs(`${scheduledDate.format('YYYY-MM-DD')} ${scheduledTime.format('HH:mm')}`).toISOString()
        : undefined;

      const wantsWechat = selectedPlatforms.includes('wechat_mp');
      const manualPlatforms = selectedPlatforms.filter((platform) => isManualPlatform(platform));
      if (manualPlatforms.length) {
        await apiClient.post('/publish/manual-tasks', { contentId, platforms: manualPlatforms, scheduledAt: scheduleAt });
      }

      // 抖音/B站已纳入人工确认发布（见 isManualPlatform）。此分支只剩未支持平台；官方自动发布未开通前不创建自动任务
      const autoPlatforms = selectedPlatforms.filter((p) => !isManualPlatform(p) && p !== 'wechat_mp');
      let nextAccounts = accounts;
      if (autoPlatforms.length && !nextAccounts.length) {
        try {
          const accountRes: any = await apiClient.get('/accounts');
          nextAccounts = parseAccountList(accountRes);
          setAccounts(nextAccounts);
        } catch (e) {
          console.warn('Failed to refresh accounts before publish', e);
        }
      }
      const autoAccounts = autoPlatforms
        .map((platform) => nextAccounts.find((a) => a.platform === platform))
        .filter(Boolean) as any[];
      if (autoAccounts.length) {
        await apiClient.post('/publish/tasks', {
          contentId,
          platformAccountIds: autoAccounts.map((a) => a.id),
          publishType,
          scheduledAt: scheduleAt,
        });
      } else if (autoPlatforms.length) {
        message.warning('所选平台暂不支持发布，本次没有为它们创建任务');
      }

      if (wantsWechat) {
        setWechatDialog({ contentId });
        message.info({ content: '请选择已绑定的公众号，保存到草稿箱或确认发布。需企业主体并完成公众号认证。', key: 'publish', duration: 6 });
        return;
      }

      trackEvent('publish_task_created', {
        platforms: [...manualPlatforms, ...autoAccounts.map((a) => a.platform)],
        publishType,
      });
      if (draftOwner.userId) clearStudioDraft(draftOwner.userId, draftOwner.tenantId);
      message.success({ content: publishType === 'scheduled' ? '定时发布任务已创建' : '发布任务已创建', key: 'publish' });

      if (!isUnlocked('first_publish_task')) {
        unlockAchievement('first_publish_task');
        message.open({
          type: 'success',
          content: '徽章已点亮：首个发布任务',
          duration: 3,
        });
      }

      router.push('/publish');
    } catch (e: any) {
      message.error({ content: safeErrorText(e, '发布失败'), key: 'publish' });
    }
  };

  useEffect(() => {
    if (script) setWizardStep((cur) => (cur === 0 ? 1 : cur));
  }, [script]);

  useEffect(() => {
    let cancelled = false;
    void fetchCurrentUser().then((current) => {
      if (cancelled || !current) {
        setDraftReady(true);
        return;
      }
      const owner = { userId: current.profile.id, tenantId: current.profile.tenant_id };
      setDraftOwner(owner);
      if (!searchParams.get('contentId') && !searchParams.get('topic')) {
        const draft = readStudioDraft(owner.userId, owner.tenantId);
        if (draft) {
          setTopic(draft.topic);
          setTitles(draft.titles);
          setSelectedTitle(draft.selectedTitle);
          setScript(draft.script);
          setCoverUrl(draft.coverUrl);
          setSelectedPlatforms(draft.selectedPlatforms.length ? draft.selectedPlatforms : ['xhs']);
          setVisualPrompts(draft.visualPrompts);
          setScriptIsAi(draft.scriptIsAi);
          setCoverIsAi(draft.coverIsAi);
          setWizardStep(draft.wizardStep || 1);
          if (draft.linkedContentId) setLinkedContentId(draft.linkedContentId);
          setPackReady(true);
        }
      }
      setDraftReady(true);
    });
    return () => { cancelled = true; };
  }, [searchParams]);

  useEffect(() => {
    if (!draftReady || !draftOwner.userId) return;
    writeStudioDraft(draftOwner.userId, draftOwner.tenantId, {
      topic, titles, selectedTitle, script, coverUrl, selectedPlatforms, visualPrompts, scriptIsAi, coverIsAi, wizardStep, linkedContentId,
    });
  }, [draftReady, draftOwner, topic, titles, selectedTitle, script, coverUrl, selectedPlatforms, visualPrompts, scriptIsAi, coverIsAi, wizardStep, linkedContentId]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 space-y-6 pb-24 md:pb-6">
      <div className="cn-card p-5 md:p-6">
        <PageHeader
          icon={<PenLine className="h-5 w-5" aria-hidden />}
          title="创作工作室"
          subtitle="今天完成一篇。"
          actions={(
            <>
              <Tag style={{ color: '#78350f', background: '#fef3c7', borderColor: '#d97706' }}>发布完成为核心目标</Tag>
              <Button onClick={() => router.push('/publish')}>查看发布中心</Button>
              <Link
                href="/viral-lab"
                className="inline-flex h-10 items-center rounded-xl bg-zinc-900 px-3 text-sm font-semibold text-white"
              >
                爆款诊断与一键复刻
              </Link>
              <label className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl border border-zinc-300 px-3 text-sm">
                <FileUp className="h-4 w-4" aria-hidden />
                导入文稿
                <input className="sr-only" type="file" accept=".md,.txt,.docx" onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const finish = (payload: { text?: string; base64?: string }) => {
                    void apiClient.post('/contents/import', { filename: file.name, ...payload }).then(() => message.success('已导入为草稿')).catch((error) => message.error(safeErrorText(error, '导入失败')));
                  };
                  if (file.name.toLowerCase().endsWith('.docx')) {
                    file.arrayBuffer().then((buf) => {
                      let binary = '';
                      for (const byte of new Uint8Array(buf)) binary += String.fromCharCode(byte);
                      finish({ base64: btoa(binary) });
                    });
                  } else file.text().then((text) => finish({ text }));
                  event.target.value = '';
                }} />
              </label>
            </>
          )}
        />
      </div>

      {showOnboarding && <OnboardingFlow onClose={() => setShowOnboarding(false)} />}
      <details className="rounded-2xl border border-zinc-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-bold">清单和资料</summary>
        <div className="mt-3 space-y-4">
          <WeekChecklist />
          <LibraryHomeCard />
        </div>
      </details>
      <ComplianceReviewNotice highRisk={complianceView?.level === 'violation'} />

      <div className={clsx('grid gap-4 lg:grid-cols-[3fr_2fr]', wizardStep !== 0 && 'hidden')}>
        <div className="space-y-4 lg:hidden">
          <TodayCard />
          <Button type="primary" onClick={() => document.getElementById('studio-topic')?.scrollIntoView({ block: 'start' })}>下一步：开始写一篇</Button>
        </div>
        <div className="hidden space-y-4 lg:block">
          <Button type="primary" onClick={() => document.getElementById('studio-topic')?.scrollIntoView({ block: 'start' })}>下一步：开始写一篇</Button>
        </div>
        <div className="grid gap-3">
          <Link href="/hot" className="cn-card flex items-start gap-3 p-4 text-sm hover:border-indigo-300"><IconTile><Sparkles className="h-4 w-4" aria-hidden /></IconTile><span><p className="font-bold">去选题</p><p className="mt-1 text-zinc-600">从热点收集箱带入主题。</p></span></Link>
          <Link href="/compliance" className="cn-card flex items-start gap-3 p-4 text-sm hover:border-indigo-300"><IconTile><PenLine className="h-4 w-4" aria-hidden /></IconTile><span><p className="font-bold">去合规检查</p><p className="mt-1 text-zinc-600">发布前核对规则包和敏感词。</p></span></Link>
        </div>
      </div>

      <Card className="rounded-[24px] border-none">
        <Steps
          current={wizardStep}
          onChange={(next) => { if (next === 0 || script) setWizardStep(next); }}
          items={[
            { title: '主题与平台', description: <span className="text-zinc-700">定义核心方向</span> },
            { title: '内容生成', description: <span className="text-zinc-700">AI 文案与封面</span> },
            { title: '分发排期', description: <span className="text-zinc-700">人工确认后发出</span> },
          ]}
        />
      </Card>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card id="studio-topic" className={clsx('rounded-[24px] border-none', wizardStep !== 0 && 'hidden')} data-testid="wizard-step-1">
          <h3 className="text-lg font-serif mb-4 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            主题输入
          </h3>
          <VoiceField mic={<VoiceMicButton onFinal={(spoken) => setTopic((current) => appendVoice(current, spoken))} />}>
            <Input
              aria-label="内容主题"
              placeholder="一句话描述你想做的内容"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="rounded-xl"
            />
          </VoiceField>
          {nativeHint ? <p className="mt-2 text-sm text-zinc-600">已带入手动录入的选题。生成内容包后，请用「一键去 AI 味重写」再人工确认发布。</p> : null}
          {analyticsHint ? <p className="mt-2 text-sm text-zinc-600">已从数据复盘带入选题{analyticsPlatform ? `，目标平台已预选` : ''}。{analyticsPerf ? `历史表现：${analyticsPerf}` : '下面数字来自你导入的真实平台数据。'} 打开本页不会自动生成。</p> : null}
          <div className="mt-4 space-y-3">
            <div>
              <div className="text-xs text-zinc-700 mb-2">选择平台</div>
              <div className="flex gap-2 overflow-x-auto pb-1 md:flex-wrap">
                {PLATFORMS.map((p) => {
                  const on = selectedPlatforms.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={clsx('inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-sm', on ? 'border-indigo-400 bg-indigo-50 text-indigo-800' : 'border-zinc-200 bg-white text-zinc-700')}
                      onClick={() => setSelectedPlatforms(on ? selectedPlatforms.filter((id) => id !== p.id) : [...selectedPlatforms, p.id])}
                    >
                      <PlatformGlyph platform={p.id} size={14} />
                      {p.name}
                    </button>
                  );
                })}
              </div>
              <Select
                id="studio-platforms"
                aria-label="选择平台"
                mode="multiple"
                value={selectedPlatforms}
                onChange={setSelectedPlatforms}
                className="sr-only"
                options={PLATFORMS.map(p => ({ label: p.name, value: p.id }))}
              />
            </div>
            <div>
              <div className="text-xs text-zinc-700 mb-2">品牌人设</div>
              <Select
                aria-label="品牌人设"
                allowClear
                placeholder="不使用人设"
                value={personaId || undefined}
                onChange={(value) => setPersonaId(value || '')}
                className="w-full"
                options={personas.map((item) => ({ label: item.name, value: item.id }))}
              />
            </div>
            <div>
              <div className="text-xs text-zinc-700 mb-2">风格偏好</div>
              <Select
                id="studio-style"
                aria-label="风格偏好"
                value={style}
                onChange={setStyle}
                className="w-full"
                options={[
                  { label: '专业干货', value: 'professional' },
                  { label: '幽默轻松', value: 'humorous' },
                  { label: '小红书种草', value: 'xhs_influencer' },
                  { label: '故事叙事', value: 'storytelling' },
                  { label: '电影质感', value: 'cinematic' },
                ]}
              />
            </div>
            <div>
              <div className="text-xs text-zinc-700 mb-2">写作方法</div>
              <Select
                aria-label="写作方法"
                allowClear
                placeholder="不使用技能"
                value={skillId || undefined}
                onChange={(value) => setSkillId(value || '')}
                className="w-full"
                options={[
                  { value: 'topic-selection', label: '选题' },
                  { value: 'platform-copy', label: '分平台文案' },
                  { value: 'title-cover', label: '标题与封面' },
                  { value: 'schedule', label: '排期建议' },
                  { value: 'seo-aso-keywords', label: '搜索与应用商店关键词' },
                  { value: 'geo-cn-search', label: '中文搜索可核对事实' },
                  { value: 'cn-fenfaxia-template-seo', label: '模板页草稿' },
                  { value: 'cn-fenfaxia-geo-monitor', label: '引用监测记录' },
                  { value: 'cn-fenfaxia-newterm-radar', label: '新词雷达' },
                  { value: 'cn-fenfaxia-mp-article-draft', label: '公众号长文' },
                  { value: 'cn-fenfaxia-video-script', label: '短视频脚本' },
                  { value: 'cn-fenfaxia-aso', label: '应用商店文案' },
                  { value: 'cn-growth-compliance-gate', label: '增长合规闸' },
                  { value: 'cn-hook-diagnosis', label: '爆款黄金3秒钩子诊断' },
                  { value: 'cn-cover-art-director', label: '首图封面构图指令' },
                  { value: 'cn-anti-dup-rewrite', label: '多平台去重改写（付费）' },
                  { value: 'cn-comment-conversion', label: '评论区互动与合规引导' },
                  { value: 'cn-hotspot-fast-react', label: '热点借势快反全案（付费）' },
                  { value: 'cn-data-retro-optimizer', label: '发布数据复盘教练（付费）' },
                  { value: 'cn-account-persona-memory', label: '账号人设口吻校准（付费）' },
                  { value: 'cn-competitor-teardown', label: '爆款对标结构拆解（付费）' },
                ]}
              />
              <p className="mt-1 text-xs text-zinc-500">选中后会把该技能的方法写进本次生成。技能已由产品负责人授权启用，发布前仍须人工确认。</p>
            </div>
          </div>
          <ImageRecognizePanel onUseTopic={setTopic} />
          <CoverQuotePanel topic={topic} script={script} />
          <Button
            type="primary"
            icon={<Sparkles className="w-4 h-4" />}
            className="mt-6 bg-[#1f4d4f] border-none w-full"
            loading={isGenerating}
            disabled={allowance.exhausted || dailyLimit}
            onClick={handleGeneratePack}
          >
            一键生成多端内容
          </Button>
          <div className="mt-3 space-y-2">
            <QuotaCapsule summary={allowance.summary} rule={allowance.rule} exhausted={allowance.exhausted} testId="ai-allowance" />
            {allowance.exhausted && (
              <div className="text-sm">本月额度已用完，可 <Link href="/pricing" className="text-indigo-600">升级套餐</Link>，或等下月 1 日恢复。</div>
            )}
          </div>

          <Divider className="my-6" />

          <div className="mt-4 grid gap-3">
            <div className="cn-inset p-3">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Camera className="h-4 w-4" aria-hidden />拍照识别与封面</div>
              <p className="cn-caption">识别图片主题，或生成封面金句。</p>
            </div>
            <ShortVideoPanel contentId={linkedContentId || undefined} promptHint={topic || script} articleTitle={selectedTitle || topic} articleBody={script} />
            <InfoDisclosure summary="短视频合成说明">
              <p>图文加配音需要开启合成并且本机有 FFmpeg，没有时先用文案和朗读。数字人口播为企业定制版专属，尚未开通。</p>
            </InfoDisclosure>
            <Link href="/video-studio" className="cn-inset flex items-center gap-2 p-3 text-sm font-semibold text-zinc-900">
              <Clapperboard className="h-4 w-4" aria-hidden />
              打开 AI 长转短智能切片
            </Link>
            <Link href="/viral-lab" className="cn-inset flex items-center gap-2 p-3 text-sm font-semibold text-zinc-900">
              打开爆款诊断与一键复刻
            </Link>
          </div>
        </Card>
        <aside className={clsx('space-y-4', wizardStep !== 0 && 'hidden')}>
          <TodayCard />
          <div className="cn-card p-4">
            <p className="text-sm font-semibold">本月额度</p>
            <div className="mt-2"><QuotaCapsule summary={allowance.summary} rule={allowance.rule} exhausted={allowance.exhausted} /></div>
          </div>
          <StudioLivePreview title={selectedTitle || topic} script={script} coverUrl={coverUrl} platforms={selectedPlatforms} complianceOk={!complianceView || complianceView.level !== 'violation'} onCopy={() => { void navigator.clipboard.writeText(script); message.success('已复制'); }} onDraft={() => { writeStudioDraft(draftOwner.userId, draftOwner.tenantId, { topic, titles, selectedTitle, script, coverUrl, selectedPlatforms, visualPrompts, scriptIsAi, coverIsAi, wizardStep, linkedContentId }); message.success('已存草稿'); }} onPublish={() => setWizardStep(2)} />
        </aside>

        <Card className={clsx('lg:col-span-2 rounded-[24px] border-none', wizardStep !== 1 && 'hidden')} data-testid="wizard-step-2">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-serif flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600" />
              内容包结构预览
            </h3>
            <Button aria-label="生成封面" aria-busy={isGeneratingImage} icon={<ImageIcon className="w-4 h-4" />} onClick={handleGenerateCover} loading={isGeneratingImage} disabled={allowance.exhausted || dailyLimit}>
              生成封面
            </Button>
          </div>
          <Divider className="my-4" />
          {generationError && <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{generationError}</div>}
          {skillNotice && <p data-testid="skill-notice" className="mb-4 text-sm text-zinc-700">{skillNotice}</p>}
          {complianceView && (
            <ComplianceResultView
              view={complianceView}
              text={script}
              onFixed={(next) => {
                setScript(stripMarkdownStars(next.text));
                setComplianceView(next.view);
              }}
            />
          )}
          {script ? (
            <>
              <NativeTonePanel
                text={script}
                title={selectedTitle}
                topic={topic}
                platforms={selectedPlatforms}
                disabled={allowance.exhausted || dailyLimit}
                onApply={(body) => setScript(stripMarkdownStars(body))}
              />
              <div className="mt-4">
                <PrePublishReportView text={script} title={selectedTitle} platform={selectedPlatforms[0] || 'xhs'} onRewrite={(next) => setScript(stripMarkdownStars(next))} />
              </div>
            </>
          ) : null}
          {coverError && <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{coverError}</div>}
          {isGenerating ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : (
            <div className="space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-xs text-zinc-500">标题推荐</div>
                  <Button aria-label="给标题评分" onClick={() => void apiClient.post('/content-pack/title-scores', { titles, platform: selectedPlatforms.includes('xhs') ? 'xhs' : (selectedPlatforms[0] || '') }).then((res: any) => {
                    const over = Array.isArray(res?.scores) ? res.scores.filter((row: { overLimit?: boolean }) => row.overLimit).length : 0;
                    const extra = over > 0 ? `有 ${over} 个标题超出小红书 20 字上限。` : '';
                    message.info(`${extra}${res?.disclaimer || '这是规则评分，不承诺流量'}`);
                  }).catch((error) => message.error(safeErrorText(error, '请先准备 5 个标题')))}>给标题评分</Button>
                </div>
                <Input className="mb-2" aria-label="选用标题" placeholder="选用或改一个标题" value={selectedTitle} onChange={(event) => setSelectedTitle(event.target.value)} />
                {selectedPlatforms.includes('xhs') && (
                  <p data-testid="xhs-title-limit" className={titleLimitNote(selectedTitle, 'xhs') ? 'mb-2 text-xs text-red-700' : 'mb-2 text-xs text-zinc-500'}>
                    {titleLimitNote(selectedTitle, 'xhs') || `小红书标题 ${titleCharCount(selectedTitle)} / 20`}
                  </p>
                )}
                <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
                  {titles.length > 0 ? titles.map((t, idx) => {
                    const status = titleStatuses[idx] || '检查中';
                    const statusClass = status === '违规' || status === '未能检查'
                      ? 'bg-red-100 text-red-700'
                      : status === '需复核'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-zinc-200 text-zinc-700';
                    return (
                    <VoiceReadout key={idx} speak={<SpeakButton compact text={t} />}>
                      <Tag
                        style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', maxWidth: '100%' }}
                        className={clsx('cursor-pointer', selectedTitle === t ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-zinc-100')}
                        onClick={() => setSelectedTitle(t)}
                      >
                        <span>{t}</span>
                        <span data-testid="title-compliance-status" className={clsx('ml-2 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium', statusClass)}>{status}</span>
                      </Tag>
                    </VoiceReadout>
                    );
                  }) : <span className="text-xs text-zinc-800">生成后显示</span>}
                </div>
              </div>
              <div className="max-md:rounded-2xl max-md:border max-md:border-zinc-200 max-md:bg-zinc-50 max-md:p-3">
                <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 text-xs text-zinc-500">正文脚本</div>
                  <SpeakButton compact text={script} />
                </div>
                <VoiceField mic={<VoiceMicButton onFinal={(spoken) => setScript((current) => appendVoice(current, spoken))} />}>
                  <TextArea
                    autoSize={{ minRows: 10 }}
                    value={readableMarkdown(stripMarkdownStars(script))}
                    onChange={(e) => setScript(readableMarkdown(stripMarkdownStars(e.target.value)))}
                    placeholder="内容包生成后自动填充，可继续编辑"
                  />
                </VoiceField>
                <div className="mt-2 flex justify-end md:hidden"><SpeakButton compact text={script} /></div>
                {packReady && (
                  <section aria-label="本次参考" className="mt-2 text-xs text-zinc-600">
                    <p className="font-medium">本次参考</p>
                    {personaFields.length === 0 && brandCitations.length === 0 ? <p>这次没有引用品牌资料，也没有用人设字段。</p> : (
                      <ul>
                        {personaFields.map((field) => <li key={field}>人设字段：{{ name: '名称', description: '说明', positioning: '定位', niche: '领域', audience: '读者', tone: '语气', style: '风格', topics: '选题', avoid: '避免' }[field] || '未命名字段'}</li>)}
                        {brandCitations.map((item) => <li key={item.chunkId}>品牌资料：{item.heading} · {item.excerpt}</li>)}
                      </ul>
                    )}
                  </section>
                )}
                {highlightTerms(script, (personas.find((item) => item.id === personaId)?.banned_terms || '').split(/[\s、,，]+/)).some((part) => part.hit) && (
                  <p className="mt-2 text-sm">{highlightTerms(script, (personas.find((item) => item.id === personaId)?.banned_terms || '').split(/[\s、,，]+/)).map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}</p>
                )}
                {hasFormula(script) && (
                  <section aria-label="公式预览" className="mt-3 rounded-xl border border-zinc-200 bg-white p-3">
                    <div className="mb-1 text-xs text-zinc-500">公式预览</div>
                    <FormulaText text={script} className="text-sm text-zinc-800" />
                  </section>
                )}
                {script ? <div className="mt-3"><StructuredResult text={script} title="内容包结构" aiGenerated={scriptIsAi} tags={selectedPlatforms.map((id) => PLATFORMS.find((p) => p.id === id)?.name || id)} /></div> : null}
              </div>
              {visualPrompts.length > 0 && (
                <section aria-label="封面提示词" className="space-y-2">
                  <h4 className="text-sm font-medium text-zinc-700">封面提示词</h4>
                  <p className="text-xs text-zinc-500">以下为本次返回的全部提示词；生成封面默认使用第一条。</p>
                  <ol className="flex list-none flex-col gap-2 pl-0 text-sm text-zinc-700">
                    {visualPrompts.map((prompt, index) => (
                      <li key={index}>
                        <VoiceReadout speak={<SpeakButton text={prompt} />}>
                          <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{index + 1}. {prompt}</span>
                        </VoiceReadout>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              <div>
                <div className="text-xs text-zinc-500 mb-2 flex justify-between items-center">
                  <span>封面预览</span>
                  {coverUrl && <Button aria-label="重新生成" aria-busy={isGeneratingImage} type="link" size="small" className="p-0 h-auto text-xs" loading={isGeneratingImage} disabled={allowance.exhausted || dailyLimit} onClick={handleGenerateCover}>重新生成</Button>}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="relative aspect-video rounded-2xl border border-zinc-200 overflow-hidden bg-zinc-100">
                    {/* 没有封面时不再垫一张自带文字的示例图（与下面的说明文字叠在一起看不清） */}
                    {coverUrl && (
                      <NextImage
                        src={coverUrl}
                        alt="封面预览"
                        onError={() => {
                          const text = '封面图片加载失败，请重新生成；正文和发布设置已保留';
                          setCoverError(text);
                          message.error({ content: text, key: 'cover' });
                        }}
                        fill
                        sizes="(max-width: 768px) 100vw, 50vw"
                        unoptimized
                        className="w-full h-full object-cover"
                      />
                    )}
                    {coverUrl && coverIsAi && (
                      <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">AI 生成</div>
                    )}
                    {!coverUrl && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-xs text-zinc-800 text-center p-4">
                        <ImageIcon className="w-8 h-8 mb-2 opacity-50" />
                        <div>还没有封面<br />点右上角「生成封面」后在这里预览</div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <VariantBoard topic={topic} platforms={selectedPlatforms} script={script} title={selectedTitle} personaId={personaId || undefined} bannedTerms={(personas.find((item) => item.id === personaId)?.banned_terms || '').split(/[\s、,，]+/)} />
              <PlatformPreviewBoard
                platforms={selectedPlatforms}
                content={script}
                title={selectedTitle}
                images={coverUrl ? [coverUrl] : []}
              />
            </div>
          )}
        </Card>
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 flex items-center justify-between gap-3 border-t border-zinc-200 bg-white/95 px-4 py-3 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0" data-testid="wizard-nav">
        <Button disabled={wizardStep === 0} onClick={() => setWizardStep((cur) => Math.max(0, cur - 1))}>上一步</Button>
        <span className="text-xs text-zinc-600">{wizardStep === 0 ? '第 1 步：选主题和平台，点「生成内容包」' : wizardStep === 1 ? '第 2 步：预览标题、正文和封面' : '第 3 步：多平台适配和发布排期'}</span>
        <Button type="primary" disabled={wizardStep === 2 || !script} onClick={() => setWizardStep((cur) => Math.min(2, cur + 1))}>下一步</Button>
      </div>

      <Card className={clsx('rounded-[24px] border-none', wizardStep !== 2 && 'hidden')} data-testid="wizard-step-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-serif flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-600" />
              发布草案
            </h3>
            <p className="text-xs text-zinc-700 mt-2">{PUBLISH_CHANNEL_NOTICE}</p>
          </div>
          <div className="flex items-center gap-2">
            <Select id="studio-publish-time" aria-label="发布时间" value={publishType} onChange={setPublishType} options={[
              { label: '立即发布', value: 'immediate' },
              { label: '定时发布', value: 'scheduled' },
            ]} />
            {publishType === 'scheduled' && (
              <>
                <DatePicker inputReadOnly format="YYYY-MM-DD" value={scheduledDate} onChange={(val) => val && setScheduledDate(val)} />
                <TimePicker inputReadOnly value={scheduledTime} onChange={(val) => val && setScheduledTime(val)} format="HH:mm" />
              </>
            )}
          </div>
        </div>
        <div className="mb-4"><PlatformVariantsCard topic={topic} platforms={selectedPlatforms} disabled={allowance.exhausted || dailyLimit} /></div>
        <Divider />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 text-sm text-zinc-600">
            <div>发布平台：{selectedPlatforms.map(p => PLATFORMS.find(x => x.id === p)?.name || p).join('、')}</div>
            <div>已绑定账号：{loadingAccounts ? '加载中...' : `${accounts.length} 个`}</div>
            <div>内容标题：{selectedTitle || topic || '未命名内容'}</div>
          </div>
          <Button type="primary" icon={<Send className="w-4 h-4" />} className="bg-[#1f4d4f] border-none" onClick={handleCreatePublishTasks}>
            创建发布任务
          </Button>
        </div>
      </Card>
      <WechatPublishDialog
        open={wechatDialog !== null}
        contentId={wechatDialog?.contentId ?? ''}
        onClose={() => {
          setWechatDialog(null);
          message.info('内容已保存。公众号可以稍后在内容库继续发布。');
        }}
        onFinished={(text) => {
          message.success({ content: text, key: 'publish' });
          setWechatDialog(null);
          router.push('/publish');
        }}
      />
    </div>
  );
}

function StudioLivePreview({
  title,
  script,
  coverUrl,
  platforms,
  complianceOk,
  onCopy,
  onDraft,
  onPublish,
}: {
  title: string;
  script: string;
  coverUrl: string;
  platforms: string[];
  complianceOk: boolean;
  onCopy: () => void;
  onDraft: () => void;
  onPublish: () => void;
}) {
  const [preview, setPreview] = useState<'xhs' | 'wechat_mp' | 'douyin'>('xhs');
  const points = script.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
  const labels = { xhs: '小红书', wechat_mp: '公众号', douyin: '抖音' } as const;
  return (
    <section className="cn-card hidden space-y-3 p-4 xl:block" data-testid="studio-live-preview">
      <div className="flex gap-2">
        {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
          <button key={key} type="button" onClick={() => setPreview(key)} className={clsx('rounded-full px-3 py-1 text-xs', preview === key ? 'bg-[#4F46E5] text-white' : 'bg-zinc-100 text-zinc-700')}>
            {labels[key]}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-[#ECECF3] bg-zinc-50">
        {coverUrl ? <img src={coverUrl} alt="3:4 封面预览" className="aspect-[3/4] w-full object-cover" /> : <div className="grid aspect-[3/4] place-items-center text-xs text-zinc-500">3:4 封面预览</div>}
      </div>
      <p className="text-sm font-semibold text-zinc-900">{title || '标题预览'}</p>
      <ul className="space-y-1 text-xs text-zinc-600">
        {(points.length ? points : ['生成后显示要点']).map((item) => <li key={item}>· {item.slice(0, 36)}</li>)}
      </ul>
      <p className={clsx('text-xs font-semibold', complianceOk ? 'text-emerald-700' : 'text-amber-700')}>{complianceOk ? '合规通过' : '待核对'}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="small" onClick={onCopy}>复制</Button>
        <Button size="small" onClick={onDraft}>存草稿</Button>
        <Button size="small" type="primary" onClick={onPublish}>确认发布</Button>
      </div>
      <p className="sr-only">当前预览平台 {platforms.join('、') || labels[preview]}</p>
    </section>
  );
}

export default function StudioPage() {
  return (
    <React.Suspense fallback={<Skeleton active />}>
      <StudioContent />
    </React.Suspense>
  );
}
