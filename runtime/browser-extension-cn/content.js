function bytesFromBase64(base64) {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function reportProgress(payload) {
  try {
    chrome.runtime.sendMessage({ type: 'FENFAXIA_FILL_PROGRESS', payload });
  } catch { /* 弹窗未打开时忽略 */ }
}

async function fetchMediaChunked(asset) {
  const payloadApi = globalThis.FenfaxiaPayload;
  const url = payloadApi.resolveAssetUrl(asset.url, asset.origin || '');
  reportProgress({ stage: 'download', message: `正在下载 ${asset.filename || '素材'}`, percent: 0 });
  try {
    const direct = await fetch(url, { credentials: 'omit' });
    if (direct.ok) {
      const declared = Number(direct.headers.get('content-length') || 0);
      const limit = (globalThis.FenfaxiaMediaTransfer && globalThis.FenfaxiaMediaTransfer.MEMORY_LIMIT_BYTES) || (48 * 1024 * 1024);
      if (declared && declared > limit) {
        return { ok: false, tooLarge: true, message: '素材超过 48MB，请下载后手动选择文件' };
      }
      const buffer = await direct.arrayBuffer();
      if (buffer.byteLength > limit) {
        return { ok: false, tooLarge: true, message: '素材超过 48MB，请下载后手动选择文件' };
      }
      reportProgress({ stage: 'download', message: `已下载 ${asset.filename || '素材'}`, percent: 100 });
      return { ok: true, bytes: new Uint8Array(buffer), mimeType: direct.headers.get('content-type') || asset.mimeType };
    }
  } catch { /* 跨域时改走后台分块下载 */ }

  const opened = await chrome.runtime.sendMessage({ type: 'FENFAXIA_MEDIA_OPEN', url });
  if (!opened || !opened.ok) {
    return { ok: false, tooLarge: Boolean(opened && opened.tooLarge), message: (opened && opened.message) || '素材下载失败' };
  }
  const chunkBytes = opened.chunkBytes || 512 * 1024;
  const total = opened.size || 0;
  const parts = [];
  let received = 0;
  let index = 0;
  try {
    while (true) {
      const chunk = await chrome.runtime.sendMessage({
        type: 'FENFAXIA_MEDIA_CHUNK',
        transferId: opened.transferId,
        index,
      });
      if (!chunk || !chunk.ok || !chunk.base64) {
        return { ok: false, message: (chunk && chunk.message) || '素材分块传输失败，请重试' };
      }
      const bytes = bytesFromBase64(chunk.base64);
      parts.push(bytes);
      received += bytes.length;
      const percent = total ? Math.min(99, Math.round((received / total) * 100)) : 0;
      reportProgress({ stage: 'download', message: `正在组装 ${asset.filename || '素材'}（${percent}%）`, percent });
      if (chunk.done) break;
      index += 1;
      if (index > 20000) return { ok: false, message: '素材分块过多，已停止传输' };
    }
  } finally {
    await chrome.runtime.sendMessage({ type: 'FENFAXIA_MEDIA_CLOSE', transferId: opened.transferId });
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  reportProgress({ stage: 'download', message: `已下载 ${asset.filename || '素材'}`, percent: 100 });
  return { ok: true, bytes: out, mimeType: opened.mimeType || asset.mimeType };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'FENFAXIA_FILL') {
    const payload = message.payload || {};
    globalThis.FenfaxiaFill.fillPage(document, payload, {
      url: location.href,
      fetchMedia: (asset) => fetchMediaChunked({ ...asset, origin: payload.origin || '' }),
      onProgress: (progress) => reportProgress(progress),
    }).then((result) => {
      sendResponse({
        ok: result.ok,
        message: result.message,
        fallbackNeeded: result.fallbackNeeded,
        steps: result.steps,
      });
    }).catch(() => {
      sendResponse({ ok: false, message: '填入失败，请确认已打开平台发布页后重试。' });
    });
    return true;
  }
  if (message.type === 'FENFAXIA_COLLECT_METRICS') {
    try {
      const collected = globalThis.FenfaxiaMetrics.collectFromDocument(document, location.href);
      sendResponse(collected);
    } catch {
      sendResponse({ ok: false, message: '采集失败，请确认已打开创作者数据页后重试。' });
    }
    return true;
  }
  if (message.type === 'FENFAXIA_PAGE_KIND') {
    const adapters = globalThis.FenfaxiaAdapters;
    sendResponse({
      ok: true,
      adapter: adapters.adapterFor(location.href),
      publishPage: adapters.isPublishPage(location.href),
      analyticsPage: adapters.isAnalyticsPage(location.href),
    });
    return true;
  }
  return undefined;
});
