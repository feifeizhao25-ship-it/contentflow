/* 后台只代为下载素材文件，不读取、不保存、不转发任何平台 Cookie 或登录态。 */
function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchMedia(url) {
  const target = String(url || '').trim();
  if (!target) return { ok: false, message: '素材地址为空' };
  if (!/^(https?:|data:)/i.test(target)) return { ok: false, message: '素材地址不受支持' };
  try {
    const response = await fetch(target, { credentials: 'omit', redirect: 'follow' });
    if (!response.ok) return { ok: false, message: '素材下载失败，请稍后重试' };
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    return {
      ok: true,
      mimeType: response.headers.get('content-type') || '',
      base64: bytesToBase64(bytes),
    };
  } catch {
    return { ok: false, message: '素材下载失败，请检查网络后重试' };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'FENFAXIA_FETCH_MEDIA') {
    fetchMedia(message.url).then(sendResponse);
    return true;
  }
  if (message.type === 'FENFAXIA_STORE_PAYLOAD') {
    const payload = message.payload && typeof message.payload === 'object' ? message.payload : {};
    chrome.storage.local.set({ fenfaxiaFill: payload }).then(() => sendResponse({ ok: true, message: '素材已交给填单助手' }));
    return true;
  }
  if (message.type === 'FENFAXIA_READ_PAYLOAD') {
    chrome.storage.local.get('fenfaxiaFill').then((stored) => sendResponse({ ok: true, payload: stored.fenfaxiaFill || null }));
    return true;
  }
  return undefined;
});
