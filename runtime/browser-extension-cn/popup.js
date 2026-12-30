const statusEl = document.getElementById('status');
const progressEl = document.getElementById('progress');
const progressFill = document.getElementById('progress-fill');
const stepsEl = document.getElementById('steps');
const metricsStatusEl = document.getElementById('metrics-status');

function setStatus(text) {
  statusEl.textContent = text;
}

function setProgress(text, percent) {
  progressEl.textContent = text || '';
  progressFill.style.width = `${Math.max(0, Math.min(100, Number(percent) || 0))}%`;
}

function setSteps(steps) {
  stepsEl.innerHTML = '';
  (steps || []).forEach((step) => {
    const item = document.createElement('li');
    item.textContent = step;
    stepsEl.appendChild(item);
  });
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
    setStatus('已载入多端燕发来的素材，请打开发布页后点「填入当前发布页」。');
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== 'FENFAXIA_FILL_PROGRESS' || !message.payload) return;
  setProgress(message.payload.message || '', message.payload.percent);
});

async function fillCurrentPage() {
  const stored = await chrome.storage.local.get('fenfaxiaFill');
  const form = readForm();
  const payload = Object.assign({}, stored.fenfaxiaFill || {}, form);
  if (!payload.title && !payload.body) {
    setStatus('请先填写标题或正文，或从多端燕发布中心一键发送素材。');
    return;
  }
  await chrome.storage.local.set({ fenfaxiaFill: payload });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    setStatus('没有找到当前标签页');
    return;
  }
  setProgress('正在填入当前发布页…', 8);
  try {
    const result = await chrome.tabs.sendMessage(tab.id, { type: 'FENFAXIA_FILL', payload });
    setSteps(result?.steps || []);
    setProgress(result?.ok ? '填入完成，请人工核对' : '填入未完成', result?.ok ? 100 : 0);
    setStatus(result?.message || '已尝试填入，请核对后再亲自点击发布');
  } catch {
    setProgress('', 0);
    setStatus('当前页面不是已支持的发布页，或页面还没加载完。请打开小红书、抖音、视频号、今日头条、知乎、B站、公众号、百家号、微博或快手的发布页后再试。');
  }
}

document.getElementById('fill').addEventListener('click', () => { void fillCurrentPage(); });
document.getElementById('retry').addEventListener('click', () => { void fillCurrentPage(); });

async function collectMetrics() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    metricsStatusEl.textContent = '没有找到当前标签页';
    return null;
  }
  try {
    const collected = await chrome.tabs.sendMessage(tab.id, { type: 'FENFAXIA_COLLECT_METRICS' });
    if (!collected || !collected.ok) {
      metricsStatusEl.textContent = (collected && collected.message) || '本页没有可采集的可见指标。';
      return collected;
    }
    const taskId = document.getElementById('task-id').value.trim();
    const payload = {
      taskId,
      platform: collected.platform,
      pageUrl: collected.pageUrl || tab.url || '',
      views: collected.metrics.views,
      likes: collected.metrics.likes,
      comments: collected.metrics.comments,
      saves: collected.metrics.saves,
      shares: collected.metrics.shares,
      followers: collected.metrics.followers,
      source: 'extension',
    };
    await chrome.storage.local.set({ fenfaxiaMetrics: payload });
    metricsStatusEl.textContent = collected.message;
    return payload;
  } catch {
    metricsStatusEl.textContent = '当前页面不是已支持的创作者数据页。请打开小红书、抖音、视频号、今日头条、知乎或B站的数据页后再采集。';
    return null;
  }
}

document.getElementById('collect').addEventListener('click', async () => {
  const payload = await collectMetrics();
  if (!payload) return;
  if (!payload.taskId) {
    metricsStatusEl.textContent = '已采集本页可见指标。请填写任务编号后再回传，或先导出标准表格。';
    return;
  }
  const appTab = await chrome.runtime.sendMessage({ type: 'FENFAXIA_FIND_APP_TAB' });
  if (!appTab || !appTab.ok || !appTab.tabId) {
    metricsStatusEl.textContent = '已采集本页数据。请先打开已登录的多端燕数据分析页，再点一次回传；也可以导出标准表格后手工导入。';
    return;
  }
  try {
    const delivered = await chrome.tabs.sendMessage(appTab.tabId, { type: 'FENFAXIA_DELIVER_METRICS', payload });
    metricsStatusEl.textContent = (delivered && delivered.message) || '已交给多端燕页面，请在页面上确认写入。';
  } catch {
    metricsStatusEl.textContent = '多端燕页面还没准备好接收数据。请刷新数据分析页后重试，或导出标准表格导入。';
  }
});

document.getElementById('export-csv').addEventListener('click', async () => {
  const payload = await collectMetrics();
  if (!payload) return;
  const header = '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝';
  const cell = (value) => (value == null ? '0' : String(value));
  const csv = `${header}\n${[payload.taskId || '', payload.pageUrl || '', cell(payload.views), cell(payload.likes), cell(payload.comments), cell(payload.saves), cell(payload.shares), '0', cell(payload.followers)].join(',')}`;
  await navigator.clipboard.writeText(csv);
  metricsStatusEl.textContent = '已复制标准表格。请到多端燕数据复盘页粘贴导入，导入前请核对数字。';
});
