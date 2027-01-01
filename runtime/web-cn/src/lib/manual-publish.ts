/**
 * 人工确认发布（全部平台，批3起含抖音/B站）的前端辅助。
 *
 * 这些平台目前都不做官方自动发布：用户「复制文案」「下载带 AI 标识的封面」后自己到平台发出，
 * 再点「我已手动发布」，可回填作品链接。只保存链接，不去平台抓任何数据。
 */
import { AI_TEXT_LABEL, labelAiGeneratedText } from './ai-content-label';
import { buildAiImageLabel, labelImageDataUrl } from './ai-image-label-browser';

export const WECHAT_MP_AUTH_HINT = '需企业主体并完成公众号认证';

export const MANUAL_PLATFORMS = [
    { id: 'douyin', name: '抖音', icon: 'douyin', publishUrl: 'https://creator.douyin.com/' },
    { id: 'xhs', name: '小红书', icon: 'xhs', publishUrl: 'https://creator.xiaohongshu.com/' },
    { id: 'bilibili', name: 'B站', icon: 'bilibili', publishUrl: 'https://member.bilibili.com/platform/upload/text/edit' },
    { id: 'weixin', name: '视频号', icon: 'weixin', publishUrl: 'https://channels.weixin.qq.com/' },
    { id: 'weibo', name: '微博', icon: 'weibo', publishUrl: 'https://weibo.com/' },
    { id: 'zhihu', name: '知乎', icon: 'zhihu', publishUrl: 'https://zhuanlan.zhihu.com/write' },
    { id: 'toutiao', name: '头条号', icon: 'toutiao', publishUrl: 'https://mp.toutiao.com/' },
    { id: 'baijiahao', name: '百家号', icon: 'baijiahao', publishUrl: 'https://baijiahao.baidu.com/' },
    { id: 'kuaishou', name: '快手', icon: 'kuaishou', publishUrl: 'https://cp.kuaishou.com/' },
] as const;

// 首发不提供自动发布开关。公众号是否可走 freepublish 由服务端 /publish/channels 决定。
export const AUTO_PLATFORMS = [] as const;

export function officialAutoPublishAllowed(_id: string): boolean {
    return false;
}

export function manualPublishUrl(id: string): string | null {
    return MANUAL_PLATFORMS.find((item) => item.id === id)?.publishUrl ?? null;
}

export const PUBLISH_CHANNEL_NOTICE =
    `微信公众号是唯一的官方发布通道，${WECHAT_MP_AUTH_HINT}。没配好时不能代发。抖音、小红书、B站、视频号、微博、知乎、头条号、百家号、快手都是人工确认发布：复制素材包后打开该平台的官方发布页，你自己点发布，系统只记录状态。微博不接接口。`;

export function isManualPlatform(id: string): boolean {
    return MANUAL_PLATFORMS.some((p) => p.id === id);
}

export function manualPlatformName(id: string): string {
    return MANUAL_PLATFORMS.find((p) => p.id === id)?.name ?? '其他平台';
}

export interface ManualKit {
    platform: string;
    platformName: string;
    guide: string;
    title: string;
    body: string;
    coverUrl: string | null;
    coverImageUrl?: string | null;
    images?: Array<{ url?: string | null }>;
    videos?: Array<{ videoUrl?: string | null }>;
    hashtags?: string[];
    aiGenerated: boolean;
    /** 隐式标识要素：内容编号、服务提供者编码（来自后端） */
    contentId?: string;
    providerCode?: string;
}

/** 复制到剪贴板的文案：标题 + 正文；AI 生成的内容保证带「AI 生成」显式标识（不能删、不能弱化）。 */
export function buildCopyText(kit: Pick<ManualKit, 'title' | 'body' | 'aiGenerated'>): string {
    const body = kit.aiGenerated ? labelAiGeneratedText(kit.body || '') : (kit.body || '');
    const title = (kit.title || '').trim();
    return title ? `${title}\n\n${body}` : body;
}

export function copyTextHasAiLabel(text: string): boolean {
    return text.includes(AI_TEXT_LABEL);
}

/** 封面上显式标识的文字与位置（左上角，半透明黑底白字）。文字高度不低于最短边的 5%（GB 45438-2025）。 */
export const COVER_LABEL_TEXT = 'AI 生成';
export const MIN_LABEL_HEIGHT_RATIO = 0.05;

/** 封面文字标识的字号：至少为画面最短边的 5%，向上取整，避免低于标准。 */
export function coverLabelFontSize(width: number, height: number): number {
    const shortest = Math.min(Math.max(width, 1), Math.max(height, 1));
    return Math.ceil(shortest * MIN_LABEL_HEIGHT_RATIO);
}

/**
 * 下载带 AI 标识的封面（浏览器内完成）：
 *  1. 经本站 /api/ai/export-image 取回图片（同源，画布不会被污染；服务端已写入隐式标识）；
 *  2. 在画布左上角画上显式标识「AI 生成」；
 *  3. 导出 PNG 时再写入隐式标识（iTXt），然后触发下载。
 */
export async function downloadLabelledCover(
    coverUrl: string,
    filename: string,
    meta: { contentId?: string; providerCode?: string } = {},
): Promise<void> {
    const query = `url=${encodeURIComponent(coverUrl)}${meta.contentId ? `&contentId=${encodeURIComponent(meta.contentId)}` : ''}`;
    const res = await fetch(`/api/ai/export-image?${query}`, { credentials: 'include' });
    if (!res.ok) throw new Error('封面下载失败，请稍后重试');
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器不支持导出图片');
    ctx.drawImage(bitmap, 0, 0);
    const fontSize = coverLabelFontSize(canvas.width, canvas.height);
    ctx.font = `bold ${fontSize}px sans-serif`;
    const padding = Math.round(fontSize * 0.5);
    const textWidth = ctx.measureText(COVER_LABEL_TEXT).width;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(padding, padding, textWidth + padding * 2, fontSize + padding * 1.2);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    ctx.fillText(COVER_LABEL_TEXT, padding * 2, padding * 1.6);
    const dataUrl = labelImageDataUrl(canvas.toDataURL('image/png'), buildAiImageLabel({ contentId: meta.contentId, providerCode: meta.providerCode }));
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
}
