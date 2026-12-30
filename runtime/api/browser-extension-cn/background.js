/* 后台只代为下载素材文件，不读取、不保存、不转发任何平台 Cookie 或登录态。 */
const transferApi = {
  MEMORY_LIMIT_BYTES: 48 * 1024 * 1024,
  CHUNK_BYTES: 512 * 1024,
};

const transfers = new Map();

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function newTransferId() {
  return `m-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function readLimited(response, limit) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > limit) return { tooLarge: true, size: declared };
  if (!response.body || !response.body.getReader) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > limit) return { tooLarge: true, size: buffer.byteLength };
    return { bytes: new Uint8Array(buffer), size: buffer.byteLength };
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      try { await reader.cancel(); } catch { /* 超限后停止读取 */ }
      return { tooLarge: true, size };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, size };
}

async function openMedia(url) {
  const target = String(url || '').trim();
  if (!target) return { ok: false, message: '素材地址为空' };
  if (!/^(https?:|data:)/i.test(target)) return { ok: false, message: '素材地址不受支持' };
  try {
    const response = await fetch(target, { credentials: 'omit', redirect: 'follow' });
    if (!response.ok) return { ok: false, message: '素材下载失败，请稍后重试' };
    const read = await readLimited(response, transferApi.MEMORY_LIMIT_BYTES);
    if (read.tooLarge) {
      return {
        ok: false,
        tooLarge: true,
        size: read.size,
        message: '素材超过 48MB，请下载后在发布页手动选择该文件，避免浏览器内存不足。',
      };
    }
    const transferId = newTransferId();
    transfers.set(transferId, {
      bytes: read.bytes,
      mimeType: response.headers.get('content-type') || '',
      size: read.size,
    });
    return {
      ok: true,
      transferId,
      size: read.size,
      mimeType: response.headers.get('content-type') || '',
      chunkBytes: transferApi.CHUNK_BYTES,
    };
  } catch {
    return { ok: false, message: '素材下载失败，请检查网络后重试' };
  }
}

function readChunk(transferId, index) {
  const item = transfers.get(transferId);
  if (!item) return { ok: false, message: '素材传输已过期，请重试' };
  const start = Math.max(0, Number(index) || 0) * transferApi.CHUNK_BYTES;
  const slice = item.bytes.subarray(start, start + transferApi.CHUNK_BYTES);
  return {
    ok: true,
    base64: bytesToBase64(slice),
    done: start + slice.length >= item.bytes.length,
    size: item.size,
    mimeType: item.mimeType,
  };
}

async function fetchMediaLegacy(url) {
  const opened = await openMedia(url);
  if (!opened.ok) return opened;
  const item = transfers.get(opened.transferId);
  const payload = {
    ok: true,
    mimeType: opened.mimeType,
    base64: bytesToBase64(item.bytes),
  };
  transfers.delete(opened.transferId);
  return payload;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'FENFAXIA_FETCH_MEDIA') {
    fetchMediaLegacy(message.url).then(sendResponse);
    return true;
  }
  if (message.type === 'FENFAXIA_MEDIA_OPEN') {
    openMedia(message.url).then(sendResponse);
    return true;
  }
  if (message.type === 'FENFAXIA_MEDIA_CHUNK') {
    sendResponse(readChunk(message.transferId, message.index));
    return true;
  }
  if (message.type === 'FENFAXIA_MEDIA_CLOSE') {
    transfers.delete(message.transferId);
    sendResponse({ ok: true });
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
  if (message.type === 'FENFAXIA_STORE_METRICS') {
    const payload = message.payload && typeof message.payload === 'object' ? message.payload : {};
    chrome.storage.local.set({ fenfaxiaMetrics: payload }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === 'FENFAXIA_READ_METRICS') {
    chrome.storage.local.get('fenfaxiaMetrics').then((stored) => sendResponse({ ok: true, payload: stored.fenfaxiaMetrics || null }));
    return true;
  }
  if (message.type === 'FENFAXIA_FIND_APP_TAB') {
    chrome.tabs.query({}).then((tabs) => {
      const hit = (tabs || []).find((tab) => {
        const url = String(tab.url || '');
        return /https:\/\/([^/]+\.)?fenfa\.ai\//.test(url) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
      });
      sendResponse({ ok: Boolean(hit), tabId: hit ? hit.id : null });
    });
    return true;
  }
  return undefined;
});
