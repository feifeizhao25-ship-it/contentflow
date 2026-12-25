const statusEl = document.getElementById('status');

function setStatus(text) {
  statusEl.textContent = text;
}

function readForm() {
  return {
    title: document.getElementById('title').value.trim(),
    body: document.getElementById('body').value.trim(),
    tags: document.getElementById('tags').value.trim(),
    cover: document.getElementById('cover').value.trim(),
    images: document.getElementById('images').value.split(/\s+/).map((item) => item.trim()).filter(Boolean),
    video: document.getElementById('video').value.trim(),
  };
}

function writeForm(payload) {
  if (!payload) return;
  document.getElementById('title').value = payload.title || '';
  document.getElementById('body').value = payload.body || '';
  document.getElementById('tags').value = payload.tags || (Array.isArray(payload.hashtags) ? payload.hashtags.join(' ') : '');
  const cover = payload.cover && payload.cover.url ? payload.cover.url : (payload.coverUrl || payload.cover || '');
  document.getElementById('cover').value = typeof cover === 'string' ? cover : '';
  const images = Array.isArray(payload.images) ? payload.images.map((item) => (typeof item === 'string' ? item : item.url)).filter(Boolean) : [];
  document.getElementById('images').value = images.join(' ');
  const video = payload.video && payload.video.url ? payload.video.url : (payload.videoUrl || '');
  document.getElementById('video').value = typeof video === 'string' ? video : '';
}

chrome.storage.local.get('fenfaxiaFill').then((stored) => {
  if (stored.fenfaxiaFill) {
    writeForm(stored.fenfaxiaFill);
    setStatus('已载入分发侠发来的素材，请打开发布页后点「填入当前发布页」。');
  }
});

document.getElementById('fill').addEventListener('click', async () => {
  const stored = await chrome.storage.local.get('fenfaxiaFill');
  const form = readForm();
  const payload = Object.assign({}, stored.fenfaxiaFill || {}, form);
  if (!payload.title && !payload.body) {
    setStatus('请先填写标题或正文，或从分发侠发布中心一键发送素材。');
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
    setStatus('当前页面不是已支持的发布页，或页面还没加载完。请打开公众号、小红书、抖音、B站、视频号、知乎、头条号、百家号、微博或快手的发布页后再试。');
  }
});
