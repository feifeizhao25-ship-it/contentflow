(function (root) {
  function asText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function guessMime(url, fallback) {
    const text = String(url || '').toLowerCase();
    if (/\.png(\?|$)/.test(text)) return 'image/png';
    if (/\.jpe?g(\?|$)/.test(text)) return 'image/jpeg';
    if (/\.webp(\?|$)/.test(text)) return 'image/webp';
    if (/\.gif(\?|$)/.test(text)) return 'image/gif';
    if (/\.mp4(\?|$)/.test(text)) return 'video/mp4';
    if (/\.webm(\?|$)/.test(text)) return 'video/webm';
    if (/\.mov(\?|$)/.test(text)) return 'video/quicktime';
    return fallback;
  }

  function guessName(url, fallback) {
    try {
      const path = String(url || '').split('?')[0];
      const base = path.split('/').pop() || '';
      if (base && /\.[a-z0-9]{2,5}$/i.test(base)) return decodeURIComponent(base);
    } catch { /* 用默认文件名 */ }
    return fallback;
  }

  function normalizeAsset(raw, fallbackName, fallbackMime) {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const url = raw.trim();
      if (!url) return null;
      return { url, filename: guessName(url, fallbackName), mimeType: guessMime(url, fallbackMime) };
    }
    const url = asText(raw.url || raw.src || raw.coverUrl || raw.videoUrl);
    if (!url) return null;
    return {
      url,
      filename: asText(raw.filename || raw.name) || guessName(url, fallbackName),
      mimeType: asText(raw.mimeType || raw.mime || raw.type) || guessMime(url, fallbackMime),
    };
  }

  function normalizeList(raw, fallbackName, fallbackMime) {
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : [raw];
    return list.map((item, index) => normalizeAsset(item, fallbackName.replace(/(\.\w+)$/, `-${index + 1}$1`), fallbackMime)).filter(Boolean);
  }

  function tagsFrom(payload) {
    if (Array.isArray(payload.hashtags) && payload.hashtags.length) {
      return payload.hashtags.map((item) => String(item || '').trim()).filter(Boolean).join(' ');
    }
    return asText(payload.tags);
  }

  /** 把网页交接包或弹窗表单收成助手内部结构。不含 Cookie，也不含平台登录态。 */
  function normalizePayload(raw) {
    const payload = raw && typeof raw === 'object' ? raw : {};
    const cover = normalizeAsset(payload.cover || payload.coverUrl || payload.coverImageUrl, '封面.png', 'image/png');
    const images = normalizeList(payload.images || payload.gallery, '配图.png', 'image/png');
    const videos = normalizeList(payload.videos || payload.video, '视频.mp4', 'video/mp4');
    const video = videos[0] || normalizeAsset(payload.videoUrl, '视频.mp4', 'video/mp4');
    return {
      version: 1,
      origin: asText(payload.origin),
      platform: asText(payload.platform),
      title: asText(payload.title),
      body: asText(payload.body),
      tags: tagsFrom(payload),
      cover,
      images,
      video,
      videos: video ? [video, ...videos.filter((item) => item.url !== video.url)] : videos,
    };
  }

  function resolveAssetUrl(url, origin) {
    const value = asText(url);
    if (!value) return '';
    if (/^(https?:|data:|blob:)/i.test(value)) return value;
    if (value.startsWith('/') && origin) return origin.replace(/\/$/, '') + value;
    return value;
  }

  const api = { normalizePayload, normalizeAsset, resolveAssetUrl, guessMime, guessName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaPayload = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
