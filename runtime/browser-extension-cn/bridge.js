/* 多端燕网页把发布素材交给助手。只接收标题、正文、话题和素材地址，不读取平台登录态。 */
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== 'fenfaxia-web') return;
  if (data.type === 'FENFAXIA_HANDOFF') {
    const payload = data.payload && typeof data.payload === 'object' ? data.payload : {};
    chrome.runtime.sendMessage({ type: 'FENFAXIA_STORE_PAYLOAD', payload }, (result) => {
      window.postMessage({
        source: 'fenfaxia-extension',
        type: 'FENFAXIA_HANDOFF_RESULT',
        ok: Boolean(result && result.ok),
        message: (result && result.message) || '助手已接收素材，请到已登录的平台发布页点「填入当前发布页」。',
      }, window.location.origin);
    });
    return;
  }
  if (data.type === 'FENFAXIA_METRICS_RESULT') {
    chrome.runtime.sendMessage({
      type: 'FENFAXIA_STORE_METRICS',
      payload: { delivered: true, result: data },
    });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'FENFAXIA_DELIVER_METRICS') {
    window.postMessage({
      source: 'fenfaxia-extension',
      type: 'FENFAXIA_METRICS_RETURN',
      payload: message.payload || {},
    }, window.location.origin);
    sendResponse({ ok: true, message: '已把采集结果交给多端燕页面，请在页面上确认回传。' });
    return true;
  }
  if (message.type === 'FENFAXIA_PING') {
    sendResponse({ ok: true });
    return true;
  }
  return undefined;
});

window.postMessage({ source: 'fenfaxia-extension', type: 'FENFAXIA_EXTENSION_READY' }, window.location.origin);
