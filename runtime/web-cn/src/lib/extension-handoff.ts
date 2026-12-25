/**
 * 把人工发布素材收成浏览器助手能识别的交接包。
 * 只包含标题、正文、话题和素材地址，不含平台登录信息。
 */
export interface HandoffAsset {
    url: string;
    filename: string;
    mimeType: string;
}

export interface ExtensionHandoffPayload {
    version: 1;
    origin: string;
    platform: string;
    title: string;
    body: string;
    tags: string;
    hashtags: string[];
    cover: HandoffAsset | null;
    images: HandoffAsset[];
    video: HandoffAsset | null;
}

function guessMime(url: string, fallback: string): string {
    const text = url.toLowerCase();
    if (/\.png(\?|$)/.test(text)) return 'image/png';
    if (/\.jpe?g(\?|$)/.test(text)) return 'image/jpeg';
    if (/\.webp(\?|$)/.test(text)) return 'image/webp';
    if (/\.mp4(\?|$)/.test(text)) return 'video/mp4';
    if (/\.webm(\?|$)/.test(text)) return 'video/webm';
    return fallback;
}

function guessName(url: string, fallback: string): string {
    const base = url.split('?')[0].split('/').pop() || '';
    return base && /\.[a-z0-9]{2,5}$/i.test(base) ? base : fallback;
}

function asset(url: string | null | undefined, fallbackName: string, fallbackMime: string): HandoffAsset | null {
    const value = String(url || '').trim();
    if (!value) return null;
    return { url: value, filename: guessName(value, fallbackName), mimeType: guessMime(value, fallbackMime) };
}

export function buildExtensionHandoff(input: {
    origin: string;
    platform: string;
    title: string;
    body: string;
    hashtags?: string[];
    coverUrl?: string | null;
    images?: Array<string | { url?: string | null }>;
    videos?: Array<{ videoUrl?: string | null }>;
}): ExtensionHandoffPayload {
    const hashtags = (input.hashtags || []).map((item) => String(item || '').trim()).filter(Boolean);
    const images = (input.images || [])
        .map((item, index) => asset(typeof item === 'string' ? item : item?.url, `配图-${index + 1}.png`, 'image/png'))
        .filter((item): item is HandoffAsset => Boolean(item));
    const videoUrl = input.videos?.find((item) => item?.videoUrl)?.videoUrl ?? null;
    return {
        version: 1,
        origin: input.origin,
        platform: input.platform,
        title: String(input.title || '').trim(),
        body: String(input.body || '').trim(),
        tags: hashtags.join(' '),
        hashtags,
        cover: asset(input.coverUrl, '封面.png', 'image/png'),
        images,
        video: asset(videoUrl, '视频.mp4', 'video/mp4'),
    };
}

export function postHandoffToExtension(payload: ExtensionHandoffPayload): void {
    window.postMessage({ source: 'fenfaxia-web', type: 'FENFAXIA_HANDOFF', payload }, window.location.origin);
}
