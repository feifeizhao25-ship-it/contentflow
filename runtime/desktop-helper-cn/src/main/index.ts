import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
} from 'electron';
import { HUMAN_PUBLISH_NOTICE, rejectSecretFields } from '../core/compliance';
import { describeLargeVideo, type LocalMediaFile } from '../core/file-validation';
import { FillStateMachine } from '../core/fill-state-machine';
import { LOCAL_BRIDGE_PORT, PROTOCOL_SCHEME, normalizeHandoff, type DesktopHandoffPayload } from '../core/payload';
import { platformById } from '../core/platforms';
import { StaggerScheduler } from '../core/scheduler';
import { SessionIsolationEngine, partitionForAccount } from '../core/session-isolation';
import { loadStore, saveStore } from '../core/store';
import { collectVisibleMetrics, filesFromPaths, fillPublishPage } from './page-fill';

const engine = new SessionIsolationEngine((partition) => {
  session.fromPartition(partition);
  return { partition, accountId: partition.replace(/^persist:account-/, '') };
});
const scheduler = new StaggerScheduler();
const fillMachine = new FillStateMachine();

let controlWindow: BrowserWindow | null = null;
const accountWindows = new Map<string, BrowserWindow>();
let handoff: DesktopHandoffPayload | null = null;
let localFiles: LocalMediaFile[] = [];
let lastSteps: string[] = [];
let lastProgress = { stage: 'idle', message: '等待操作。', percent: 0 };
let lastMetrics: unknown = null;
let activeTaskId: string | null = null;

function storePath(): string {
  return path.join(app.getPath('userData'), 'helper-store.json');
}

function persist(): void {
  saveStore(storePath(), {
    accounts: engine.listAccounts(),
    activeAccountId: engine.snapshot().activeAccountId,
    intervalMinutes: scheduler.getIntervalMinutes(),
    queue: scheduler.list(),
    handoff,
  });
}

function restore(): void {
  const stored = loadStore(storePath());
  engine.restore({ accounts: stored.accounts, activeAccountId: stored.activeAccountId });
  scheduler.setIntervalMinutes(stored.intervalMinutes);
  if (stored.handoff) {
    try { handoff = normalizeHandoff(stored.handoff); } catch { handoff = null; }
  }
}

function rendererFile(name: string): string {
  const candidates = [
    path.join(__dirname, '..', 'renderer', name),
    path.join(__dirname, '..', '..', 'src', 'renderer', name),
  ];
  return candidates.find((item) => fs.existsSync(item)) || candidates[0];
}

function sendProgress(payload: { stage: string; message: string; percent: number }): void {
  lastProgress = payload;
  controlWindow?.webContents.send('helper:progress', payload);
}

function currentAccountId(): string {
  const active = engine.getActive();
  if (!active) throw new Error('请先添加并切换到一个账号');
  return active.account.id;
}

function openAccountWindow(accountId: string, url: string): BrowserWindow {
  const partition = partitionForAccount(accountId);
  session.fromPartition(partition);
  let win = accountWindows.get(accountId);
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      width: 1280,
      height: 860,
      title: `多端燕账号窗口 · ${engine.getAccount(accountId).name}`,
      webPreferences: {
        partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    accountWindows.set(accountId, win);
    win.on('closed', () => accountWindows.delete(accountId));
  }
  void win.loadURL(url);
  win.show();
  win.focus();
  return win;
}

function createControlWindow(): void {
  controlWindow = new BrowserWindow({
    width: 1080,
    height: 860,
    title: '多端燕桌面矩阵助手',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  void controlWindow.loadFile(rendererFile('index.html'));
}

function applyHandoff(raw: unknown): DesktopHandoffPayload {
  rejectSecretFields(raw);
  handoff = normalizeHandoff(raw);
  persist();
  return handoff;
}

function startLocalBridge(): void {
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url === '/health') {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, name: '多端燕桌面矩阵助手', version: '1.0.0' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/handoff') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          applyHandoff(body);
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: true, message: '交接包已导入桌面矩阵助手。请在助手里选择账号并填单，最终由你亲自发布。' }));
          controlWindow?.show();
        } catch (error) {
          res.statusCode = 400;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          const message = error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
            ? error.message
            : '交接包无法导入，请检查内容后重试';
          res.end(JSON.stringify({ ok: false, message }));
        }
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  server.listen(LOCAL_BRIDGE_PORT, '127.0.0.1');
}

function handleProtocolUrl(raw: string): void {
  try {
    const url = new URL(raw);
    if (url.protocol !== `${PROTOCOL_SCHEME}:`) return;
    const encoded = url.searchParams.get('payload');
    if (encoded) applyHandoff(JSON.parse(decodeURIComponent(encoded)));
    controlWindow?.show();
  } catch {
    dialog.showErrorBox('交接包无法打开', '请回到多端燕网页重新导出交接包，或在助手里手动导入。');
  }
}

function registerIpc(): void {
  ipcMain.handle('helper:state', () => ({
    accounts: engine.listAccounts(),
    groups: engine.listGroups(),
    activeAccountId: engine.snapshot().activeAccountId,
    handoff,
    files: localFiles,
    queue: scheduler.list(),
    intervalMinutes: scheduler.getIntervalMinutes(),
    steps: lastSteps,
    progress: lastProgress,
    metrics: lastMetrics,
    notice: HUMAN_PUBLISH_NOTICE,
  }));

  ipcMain.handle('helper:add-account', (_event, input) => {
    const account = engine.addAccount(input || {});
    persist();
    return account;
  });

  ipcMain.handle('helper:switch-account', (_event, input) => {
    const accountId = String(input?.accountId || '');
    const switched = engine.switchAccount(accountId);
    const platform = switched.account.platforms[0] || handoff?.platform || 'xhs';
    const info = platformById(platform);
    openAccountWindow(accountId, info?.publishUrl || 'https://creator.xiaohongshu.com/');
    persist();
    return switched;
  });

  ipcMain.handle('helper:import-handoff', async () => {
    const picked = await dialog.showOpenDialog({
      title: '导入多端燕交接包',
      filters: [{ name: '交接包', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || !picked.filePaths[0]) throw new Error('没有选择交接包');
    const raw = JSON.parse(fs.readFileSync(picked.filePaths[0], 'utf8'));
    return applyHandoff(raw);
  });

  ipcMain.handle('helper:pick-files', async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择本地视频或图片',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '视频和图片', extensions: ['mp4', 'webm', 'mov', 'm4v', 'png', 'jpg', 'jpeg', 'webp', 'gif'] },
      ],
    });
    if (picked.canceled) throw new Error('没有选择本地素材');
    localFiles = filesFromPaths(picked.filePaths);
    const video = localFiles.find((item) => item.kind === 'video');
    if (video) sendProgress({ stage: 'uploading_media', message: describeLargeVideo(video.size), percent: 10 });
    return localFiles;
  });

  ipcMain.handle('helper:open-publish', () => {
    const accountId = currentAccountId();
    const platform = handoff?.platform || engine.getAccount(accountId).platforms[0] || 'xhs';
    const info = platformById(platform);
    if (!info) throw new Error('请先选择六大平台之一');
    openAccountWindow(accountId, info.publishUrl);
    return { ok: true };
  });

  ipcMain.handle('helper:fill-page', async () => {
    if (!handoff) throw new Error('请先导入交接包');
    const accountId = currentAccountId();
    const win = accountWindows.get(accountId);
    if (!win || win.isDestroyed()) throw new Error('请先打开该账号的发布页窗口');
    fillMachine.reset();
    if (activeTaskId) {
      try { scheduler.markFilling(activeTaskId); } catch { /* 队列里可能还没有这条任务 */ }
    }
    const result = await fillPublishPage(win, handoff, localFiles, sendProgress);
    lastSteps = result.steps;
    if (result.ok && activeTaskId) {
      try { scheduler.markAwaitingHuman(activeTaskId); } catch { /* 保持人工确认台可继续操作 */ }
    }
    persist();
    return result;
  });

  ipcMain.handle('helper:set-interval', (_event, input) => {
    const value = scheduler.setIntervalMinutes(input?.intervalMinutes);
    persist();
    return { intervalMinutes: value };
  });

  ipcMain.handle('helper:enqueue', () => {
    if (!handoff) throw new Error('请先导入交接包');
    const accountId = currentAccountId();
    const task = scheduler.enqueue({
      accountId,
      platform: handoff.platform || engine.getAccount(accountId).platforms[0] || 'xhs',
      title: handoff.title,
    });
    activeTaskId = task.id;
    persist();
    return task;
  });

  ipcMain.handle('helper:register-published', () => {
    if (!activeTaskId) throw new Error('请先把任务加入错峰队列并完成填单');
    const task = scheduler.markPublished(activeTaskId);
    persist();
    return { ...task, message: '已登记为已发布。可打开创作者数据页采集可见指标，再回多端燕数据分析页回填。' };
  });

  ipcMain.handle('helper:collect-metrics', async () => {
    const accountId = currentAccountId();
    const platform = handoff?.platform || engine.getAccount(accountId).platforms[0] || 'xhs';
    const info = platformById(platform);
    const win = openAccountWindow(accountId, info?.analyticsUrl || info?.publishUrl || 'https://creator.xiaohongshu.com/');
    await new Promise((resolve) => setTimeout(resolve, 1200));
    lastMetrics = await collectVisibleMetrics(win);
    return lastMetrics;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const url = argv.find((item) => item.startsWith(`${PROTOCOL_SCHEME}://`));
    if (url) handleProtocolUrl(url);
    controlWindow?.show();
  });

  app.whenReady().then(() => {
    restore();
    if (process.defaultApp) {
      if (process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(PROTOCOL_SCHEME, process.execPath, [path.resolve(process.argv[1])]);
      }
    } else {
      app.setAsDefaultProtocolClient(PROTOCOL_SCHEME);
    }
    registerIpc();
    createControlWindow();
    startLocalBridge();
    const openUrl = process.argv.find((item) => item.startsWith(`${PROTOCOL_SCHEME}://`));
    if (openUrl) handleProtocolUrl(openUrl);
    setInterval(() => {
      const due = scheduler.dueReminders();
      for (const task of due) {
        sendProgress({ stage: 'reminded', message: scheduler.reminderText(task), percent: 0 });
      }
    }, 15000);
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleProtocolUrl(url);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
