function bytesFromBase64(base64) {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function fetchMedia(asset) {
  const payloadApi = globalThis.FenfaxiaPayload;
  const url = payloadApi.resolveAssetUrl(asset.url, asset.origin || '');
  try {
    const direct = await fetch(url, { credentials: 'omit' });
    if (direct.ok) {
      const buffer = await direct.arrayBuffer();
      return { ok: true, bytes: new Uint8Array(buffer), mimeType: direct.headers.get('content-type') || asset.mimeType };
    }
  } catch { /* 跨域时改走后台下载 */ }
  const viaBackground = await chrome.runtime.sendMessage({ type: 'FENFAXIA_FETCH_MEDIA', url });
  if (!viaBackground || !viaBackground.ok || !viaBackground.base64) return { ok: false };
  return { ok: true, bytes: bytesFromBase64(viaBackground.base64), mimeType: viaBackground.mimeType || asset.mimeType };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'FENFAXIA_FILL') return;
  const payload = message.payload || {};
  globalThis.FenfaxiaFill.fillPage(document, payload, {
    url: location.href,
    fetchMedia: (asset) => fetchMedia({ ...asset, origin: payload.origin || '' }),
  }).then((result) => {
    sendResponse({ ok: result.ok, message: result.message, fallbackNeeded: result.fallbackNeeded });
  }).catch(() => {
    sendResponse({ ok: false, message: '填入失败，请确认已打开平台发布页后重试。' });
  });
  return true;
});
