/* 分发侠网页把发布素材交给助手。只接收标题、正文、话题和素材地址，不读取平台登录态。 */
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== 'fenfaxia-web' || data.type !== 'FENFAXIA_HANDOFF') return;
  const payload = data.payload && typeof data.payload === 'object' ? data.payload : {};
  chrome.runtime.sendMessage({ type: 'FENFAXIA_STORE_PAYLOAD', payload }, (result) => {
    window.postMessage({
      source: 'fenfaxia-extension',
      type: 'FENFAXIA_HANDOFF_RESULT',
      ok: Boolean(result && result.ok),
      message: (result && result.message) || '助手已接收素材，请到已登录的平台发布页点「填入当前发布页」。',
    }, window.location.origin);
  });
});

window.postMessage({ source: 'fenfaxia-extension', type: 'FENFAXIA_EXTENSION_READY' }, window.location.origin);
