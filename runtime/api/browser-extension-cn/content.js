function setNativeValue(element, value) {
  if (!element) return false;
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) descriptor.set.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function fillEditable(value) {
  const editable = document.querySelector('[contenteditable="true"]');
  if (!editable) return false;
  editable.focus();
  editable.textContent = value;
  editable.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

function pickTitle() {
  return document.querySelector('input[placeholder*="标题"], textarea[placeholder*="标题"], input[name*="title" i], #title');
}

function pickBody() {
  return document.querySelector('textarea[placeholder*="正文"], textarea[placeholder*="内容"], textarea[placeholder*="分享"], div[contenteditable="true"]');
}

function fillPage(payload) {
  let filled = 0;
  const titleEl = pickTitle();
  if (payload.title && titleEl && setNativeValue(titleEl, payload.title)) filled += 1;
  const bodyEl = pickBody();
  const bodyText = [payload.body, payload.tags].filter(Boolean).join('\n');
  if (bodyText) {
    if (bodyEl && bodyEl.getAttribute && bodyEl.getAttribute('contenteditable') === 'true') {
      if (fillEditable(bodyText)) filled += 1;
    } else if (bodyEl && setNativeValue(bodyEl, bodyText)) filled += 1;
    else if (fillEditable(bodyText)) filled += 1;
  }
  if (payload.cover) {
    const hint = document.createElement('div');
    hint.textContent = `分发侠封面提示：${payload.cover}。请你自己上传封面并点击发布。`;
    hint.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#111827;color:#fff;padding:8px 10px;border-radius:8px;font-size:12px;max-width:240px;';
    document.body.appendChild(hint);
    setTimeout(() => hint.remove(), 8000);
  }
  return filled;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'FENFAXIA_FILL') return;
  const filled = fillPage(message.payload || {});
  sendResponse({
    ok: filled > 0,
    message: filled > 0 ? '已填入可识别的标题或正文，请核对后亲自点击发布。' : '没有找到可填写的标题或正文框，请确认已打开发布页。',
  });
  return true;
});
