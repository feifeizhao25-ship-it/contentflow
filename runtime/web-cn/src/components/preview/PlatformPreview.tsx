'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import clsx from 'clsx';
import {
  PREVIEW_DISCLAIMER,
  PREVIEW_FOLD_NOTE,
  foldPreview,
  previewHashtags,
  previewPlatform,
} from './platform-preview-model';

export interface PlatformPreviewProps {
  platform: string;
  content: string;
  images?: string[];
  title?: string;
  authorName?: string;
}

function FoldedCopy({ text, limit }: { text: string; limit: number }) {
  const [open, setOpen] = useState(false);
  const folded = foldPreview(text, limit);
  if (!folded.full.trim()) return <p className="m-0 text-sm text-zinc-500">还没有正文</p>;
  return (
    <div>
      <p className="m-0 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-800">{open || !folded.folded ? folded.full : `${folded.preview}…`}</p>
      {folded.folded ? (
        <button type="button" className="mt-1 text-sm font-medium text-zinc-700 underline" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? '收起' : '展开'}
        </button>
      ) : null}
    </div>
  );
}

function Cover({ images }: { images: string[] }) {
  const src = images.find((item) => typeof item === 'string' && item.trim());
  if (!src) {
    return <div className="flex aspect-[3/4] w-full items-center justify-center bg-zinc-100 text-sm text-zinc-500">暂无封面</div>;
  }
  return (
    <div className="relative aspect-[3/4] w-full bg-zinc-100">
      <Image src={src} alt="封面" fill sizes="320px" unoptimized className="object-cover" />
    </div>
  );
}

function Tags({ content }: { content: string }) {
  const tags = previewHashtags(content);
  if (!tags.length) return null;
  return <div className="mt-2 flex flex-wrap gap-1">{tags.map((tag) => <span key={tag} className="text-xs text-zinc-600">{tag}</span>)}</div>;
}

export function PlatformPreviewCard({ platform, content, images = [], title, authorName }: PlatformPreviewProps) {
  const meta = previewPlatform(platform);
  const vertical = meta.kind === 'vertical';
  return (
    <article
      data-testid={`platform-preview-${meta.id}`}
      className={clsx('flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white', vertical ? 'max-w-xs' : 'max-w-md')}
    >
      <header className="border-b border-zinc-100 px-3 py-2 text-sm font-medium text-zinc-800">{meta.name}</header>
      <div className={clsx('min-w-0 flex-1', vertical ? 'max-h-[28rem] overflow-y-auto' : '')}>
        {meta.kind === 'note' ? <Cover images={images} /> : null}
        <div className="space-y-2 p-3">
          {meta.kind === 'article' || meta.kind === 'answer' || meta.kind === 'intro' || meta.kind === 'note' ? (
            <h3 className="m-0 text-base font-semibold text-zinc-900">{title?.trim() || '未填写标题'}</h3>
          ) : null}
          {authorName?.trim() ? <p className="m-0 text-xs text-zinc-500">{authorName.trim()}</p> : null}
          {meta.kind === 'intro' ? <p className="m-0 text-xs text-zinc-500">简介</p> : null}
          {meta.kind === 'answer' ? <p className="m-0 text-xs text-zinc-500">回答</p> : null}
          {meta.kind === 'vertical' ? <p className="m-0 text-xs text-zinc-500">竖版文案区</p> : null}
          <FoldedCopy text={content} limit={meta.foldAt} />
          <Tags content={content} />
          {meta.kind === 'card' && images.some((item) => item?.trim()) ? <Cover images={images} /> : null}
        </div>
      </div>
      <footer className="border-t border-zinc-100 px-3 py-2 text-[11px] leading-5 text-zinc-500">
        <div>{PREVIEW_FOLD_NOTE}</div>
        <div>{PREVIEW_DISCLAIMER}</div>
      </footer>
    </article>
  );
}

export function PlatformPreviewBoard({
  platforms,
  content,
  images,
  title,
  authorName,
}: {
  platforms: string[];
  content: string;
  images?: string[];
  title?: string;
  authorName?: string;
}) {
  const list = platforms.length ? platforms : ['xhs'];
  return (
    <section aria-label="平台示意预览" className="space-y-3">
      <div>
        <h3 className="m-0 text-sm font-medium text-zinc-800">平台示意预览</h3>
        <p className="m-0 mt-1 text-xs text-zinc-500">编辑后立即刷新。手机和电脑都可以打开。{PREVIEW_DISCLAIMER}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((id) => (
          <PlatformPreviewCard key={id} platform={id} content={content} images={images} title={title} authorName={authorName} />
        ))}
      </div>
    </section>
  );
}
