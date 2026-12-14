'use client';

import React from 'react';
import { PlatformPreviewCard } from './PlatformPreview';

interface PhonePreviewProps {
  platform: string;
  content: string;
  images: string[];
  title?: string;
  authorName?: string;
  authorAvatar?: string;
}

/** 兼容旧的单卡预览。按平台模板渲染，不使用平台商标图。 */
export const PhonePreview: React.FC<PhonePreviewProps> = ({
  platform,
  content,
  images,
  title,
  authorName,
}) => (
  <div className="mx-auto w-full max-w-sm">
    <PlatformPreviewCard platform={platform} content={content} images={images} title={title} authorName={authorName} />
  </div>
);
