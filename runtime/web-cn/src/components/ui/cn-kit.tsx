'use client';

import React, { useState } from 'react';
import { Dropdown, Tooltip } from 'antd';
import type { MenuProps } from 'antd';
import {
  BookOpen,
  ChevronDown,
  Clapperboard,
  FileText,
  Hash,
  Info,
  MessageCircle,
  ImageIcon,
  MoreHorizontal,
  Music2,
  Newspaper,
  Radio,
  Sparkles,
  Tv,
  Video,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';

export function IconTile({
  children,
  tone = 'brand',
  className,
}: {
  children: React.ReactNode;
  tone?: 'brand' | 'success' | 'warn' | 'risk' | 'neutral';
  className?: string;
}) {
  const tones = {
    brand: 'bg-indigo-50 text-indigo-600',
    success: 'bg-emerald-50 text-emerald-700',
    warn: 'bg-amber-50 text-amber-700',
    risk: 'bg-red-50 text-red-700',
    neutral: 'bg-zinc-100 text-zinc-600',
  };
  return <span className={clsx('cn-icon-tile', tones[tone], className)}>{children}</span>;
}

export function PageHeader({
  icon,
  title,
  subtitle,
  actions,
  titleClassName,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  titleClassName?: string;
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {icon ? <IconTile>{icon}</IconTile> : null}
        <div className="min-w-0">
          <h1 className={clsx('cn-h1 m-0', titleClassName)}>{title}</h1>
          {subtitle ? <p className="cn-caption mt-1 max-w-[680px]">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function StatusPill({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'brand' | 'success' | 'warn' | 'risk';
}) {
  const tones = {
    neutral: 'bg-zinc-100 text-zinc-700',
    brand: 'bg-indigo-50 text-indigo-700',
    success: 'bg-emerald-50 text-emerald-800',
    warn: 'bg-amber-50 text-amber-800',
    risk: 'bg-red-50 text-red-800',
  };
  return <span className={clsx('cn-pill', tones[tone])}>{children}</span>;
}

export function KpiCard({
  icon,
  label,
  value,
  pill,
}: {
  icon?: React.ReactNode;
  label: string;
  value: React.ReactNode;
  pill?: React.ReactNode;
}) {
  return (
    <div className="cn-card min-w-0 p-4">
      <div className="flex items-center justify-between gap-2">
        {icon ? <IconTile className="!h-9 !w-9">{icon}</IconTile> : <span />}
        {pill}
      </div>
      <p className="cn-kpi mt-3">{value}</p>
      <p className="cn-caption mt-1">{label}</p>
    </div>
  );
}

export function InfoDisclosure({
  summary,
  children,
}: {
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <details className="cn-inset px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-zinc-700">
        <Info className="h-4 w-4 text-indigo-600" aria-hidden />
        <span>{summary}</span>
        <ChevronDown className="ml-auto h-4 w-4 text-zinc-500" aria-hidden />
      </summary>
      <div className="cn-measure mt-3 text-sm leading-6 text-zinc-600">{children}</div>
    </details>
  );
}

export function HintTip({ text }: { text: string }) {
  return (
    <Tooltip title={text}>
      <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="说明">
        <Info className="h-4 w-4" aria-hidden />
      </button>
    </Tooltip>
  );
}

export function ActionMenu({
  items,
  label = '更多',
}: {
  items: MenuProps['items'];
  label?: string;
}) {
  return (
    <Dropdown menu={{ items }} trigger={['click']}>
      <button
        type="button"
        className="inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-sm text-zinc-700"
        aria-label={label}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">{label}</span>
      </button>
    </Dropdown>
  );
}

const PLATFORM_META: Record<string, { name: string; Icon: typeof Sparkles; color: string }> = {
  xhs: { name: '小红书', Icon: BookOpen, color: '#ff2442' },
  xiaohongshu: { name: '小红书', Icon: BookOpen, color: '#ff2442' },
  redbook: { name: '小红书', Icon: BookOpen, color: '#ff2442' },
  douyin: { name: '抖音', Icon: Music2, color: '#111111' },
  tiktok: { name: '抖音', Icon: Music2, color: '#111111' },
  weixin: { name: '视频号', Icon: Video, color: '#07c160' },
  shipinhao: { name: '视频号', Icon: Video, color: '#07c160' },
  wechat_channels: { name: '视频号', Icon: Video, color: '#07c160' },
  wechat_mp: { name: '公众号', Icon: Newspaper, color: '#16a34a' },
  gongzhonghao: { name: '公众号', Icon: Newspaper, color: '#16a34a' },
  bilibili: { name: 'B站', Icon: Tv, color: '#00a1d6' },
  bili: { name: 'B站', Icon: Tv, color: '#00a1d6' },
  weibo: { name: '微博', Icon: MessageCircle, color: '#ff8200' },
  zhihu: { name: '知乎', Icon: Hash, color: '#0066ff' },
  toutiao: { name: '头条号', Icon: Radio, color: '#f04142' },
  kuaishou: { name: '快手', Icon: Zap, color: '#ff4906' },
  baijiahao: { name: '百家号', Icon: FileText, color: '#2932e1' },
};

export function PlatformGlyph({
  platform,
  size = 18,
  withName = false,
}: {
  platform: string;
  size?: number;
  withName?: boolean;
}) {
  const key = String(platform || '').trim().toLowerCase();
  const meta = PLATFORM_META[key] || { name: '其他平台', Icon: Clapperboard, color: '#4F46E5' };
  const Icon = meta.Icon;
  return (
    <span className="inline-flex items-center gap-1.5" title={meta.name}>
      <span
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg"
        style={{ background: `${meta.color}14`, color: meta.color }}
      >
        <Icon width={size} height={size} strokeWidth={1.75} aria-hidden />
      </span>
      {withName ? <span className="text-sm font-medium text-zinc-800">{meta.name}</span> : null}
    </span>
  );
}

export function FileDropzone({
  accept,
  disabled,
  label,
  hint,
  ariaLabel,
  onFile,
}: {
  accept: string;
  disabled?: boolean;
  label: string;
  hint?: string;
  ariaLabel: string;
  onFile: (file: File | undefined) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={clsx(
        'flex min-h-[120px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-6 text-center',
        over ? 'border-indigo-400 bg-indigo-50' : 'border-zinc-300 bg-zinc-50',
        disabled && 'pointer-events-none opacity-60',
      )}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFile(event.dataTransfer.files?.[0]);
      }}
    >
      <IconTile><FileText className="h-5 w-5" aria-hidden /></IconTile>
      <span className="mt-3 text-sm font-medium text-zinc-800">{label}</span>
      {hint ? <span className="mt-1 text-xs text-zinc-500">{hint}</span> : null}
      <input
        aria-label={ariaLabel}
        className="sr-only"
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          onFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </label>
  );
}

export function QuotaCapsule({
  summary,
  rule,
  exhausted,
  testId,
}: {
  summary: string;
  rule?: string;
  exhausted?: boolean;
  testId?: string;
}) {
  return (
    <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5" data-testid={testId}>
      <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden />
      <span className={clsx('truncate text-sm font-medium tabular-nums', exhausted ? 'text-red-700' : 'text-indigo-800')}>{summary}</span>
      {rule ? <HintTip text={rule} /> : null}
    </div>
  );
}

export function CoverPlaceholder({ type }: { type?: string }) {
  const Icon = type === 'video' ? Clapperboard : type === 'image' ? ImageIcon : FileText;
  const label = type === 'video' ? '视频' : type === 'image' ? '图文' : '脚本';
  return (
    <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600" aria-label={`${label}占位图`}>
      <Icon className="h-5 w-5" aria-hidden />
    </span>
  );
}
