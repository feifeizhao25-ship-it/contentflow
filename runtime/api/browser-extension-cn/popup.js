const statusEl = document.getElementById('status');

function setStatus(text) {
  statusEl.textContent = text;
}

document.getElementById('fill').addEventListener('click', async () => {
  const payload = {
    title: document.getElementById('title').value.trim(),
    body: document.getElementById('body').value.trim(),
    tags: document.getElementById('tags').value.trim(),
    cover: document.getElementById('cover').value.trim(),
  };
  if (!payload.title && !payload.body) {
    setStatus('请先填写标题或正文');
    return;
  }
  await chrome.storage.local.set({ fenfaxiaFill: payload });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    setStatus('没有找到当前标签页');
    return;
  }
  try {
    const result = await chrome.tabs.sendMessage(tab.id, { type: 'FENFAXIA_FILL', payload });
    setStatus(result?.message || '已尝试填入，请核对后再亲自点击发布');
  } catch {
    setStatus('当前页面不是已支持的发布页，或页面还没加载完。请打开公众号、小红书、抖音、B站、知乎、头条号、百家号或微博的发布页后再试。');
  }
});
