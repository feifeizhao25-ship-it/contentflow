const api = window.duoduanyanHelper;

function $(id) { return document.getElementById(id); }

function showError(error) {
  const text = error && error.message ? String(error.message) : '操作没有完成，请稍后重试';
  $('progress').textContent = /[\u4e00-\u9fff]/.test(text) ? text : '操作没有完成，请稍后重试';
}

async function refresh() {
  const state = await api.invoke('helper:state');
  $('account-list').innerHTML = (state.accounts || []).map((account) => (
    `<div class="card"><strong>${account.name}</strong> · ${account.group} · ${(account.platforms || []).join('、') || '未标注平台'}
      <div class="row"><button data-switch="${account.id}" type="button">切换到此账号窗口</button></div></div>`
  )).join('') || '<p class="muted">还没有账号。请先添加，每个账号会使用独立本地会话。</p>';
  $('handoff-summary').textContent = state.handoff
    ? `当前交接包：${state.handoff.platform || '未指定平台'} · ${state.handoff.title || '未命名'}。不含平台登录信息。`
    : '还没有导入交接包。可从多端燕网页下载交接包，或通过本地协议导入。';
  $('file-summary').textContent = (state.files || []).length
    ? `已选择 ${state.files.length} 个本地素材：${state.files.map((item) => item.filename).join('、')}`
    : '尚未选择本地素材。';
  $('queue-list').innerHTML = (state.queue || []).map((task) => (
    `<div class="card">${task.title} · ${task.platform} · ${task.status} · 提醒时间 ${new Date(task.remindAt).toLocaleString('zh-CN')}</div>`
  )).join('') || '<p class="muted">队列是空的。</p>';
  const current = (state.queue || []).find((task) => task.status === 'awaiting_human') || (state.queue || [])[0];
  $('desk').innerHTML = current
    ? `<div class="card"><p>待发任务：${current.title}</p><p>平台：${current.platform}</p><p>状态：${current.status}</p><p>填单预览：${(state.steps || []).join(' → ') || '尚未填单'}</p><p>合规：不导出登录信息，不代点发布。</p></div>`
    : '<p class="muted">当前没有待确认任务。</p>';
  $('interval').value = String(state.intervalMinutes || 15);
  if (state.progress) $('progress').textContent = state.progress.message;
}

$('account-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await api.invoke('helper:add-account', {
      id: $('account-id').value,
      name: $('account-name').value,
      group: $('account-group').value,
      platforms: [$('account-platform').value],
    });
    await refresh();
  } catch (error) { showError(error); }
});

document.body.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const accountId = target.getAttribute('data-switch');
  if (!accountId) return;
  try {
    await api.invoke('helper:switch-account', { accountId });
    await refresh();
  } catch (error) { showError(error); }
});

$('import-handoff').addEventListener('click', async () => {
  try { await api.invoke('helper:import-handoff'); await refresh(); } catch (error) { showError(error); }
});
$('pick-files').addEventListener('click', async () => {
  try { await api.invoke('helper:pick-files'); await refresh(); } catch (error) { showError(error); }
});
$('open-publish').addEventListener('click', async () => {
  try { await api.invoke('helper:open-publish'); await refresh(); } catch (error) { showError(error); }
});
$('fill-page').addEventListener('click', async () => {
  try { await api.invoke('helper:fill-page'); await refresh(); } catch (error) { showError(error); }
});
$('save-interval').addEventListener('click', async () => {
  try { await api.invoke('helper:set-interval', { intervalMinutes: Number($('interval').value) }); await refresh(); } catch (error) { showError(error); }
});
$('enqueue').addEventListener('click', async () => {
  try { await api.invoke('helper:enqueue'); await refresh(); } catch (error) { showError(error); }
});
$('register-published').addEventListener('click', async () => {
  try { await api.invoke('helper:register-published'); await refresh(); } catch (error) { showError(error); }
});
$('open-analytics').addEventListener('click', async () => {
  try {
    const result = await api.invoke('helper:collect-metrics');
    $('metrics-summary').textContent = result && result.message ? result.message : '已尝试采集本页可见指标，请核对后回到多端燕数据分析页回填。';
    await refresh();
  } catch (error) { showError(error); }
});

api.onProgress((payload) => {
  if (payload && payload.message) $('progress').textContent = payload.message;
});

refresh().catch(showError);
setInterval(() => { refresh().catch(() => {}); }, 4000);
