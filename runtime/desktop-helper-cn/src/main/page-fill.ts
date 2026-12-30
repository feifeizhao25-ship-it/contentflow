import fs from 'node:fs';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { FillStateMachine } from '../core/fill-state-machine';
import { validateLocalMedia, type LocalMediaFile } from '../core/file-validation';
import type { DesktopHandoffPayload } from '../core/payload';
import { HUMAN_PUBLISH_NOTICE } from '../core/compliance';

const FILL_LIBS = ['payload.js', 'adapters.js', 'upload.js', 'fill.js', 'metrics.js'];

function sharedFillDir(): string {
  const candidates = [
    path.join(__dirname, '..', '..', 'shared-fill'),
    path.join(process.cwd(), 'shared-fill'),
    path.join(__dirname, '..', 'shared-fill'),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'fill.js'))) || candidates[0];
}

async function injectFillLibs(win: BrowserWindow): Promise<void> {
  const dir = sharedFillDir();
  for (const name of FILL_LIBS) {
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    await win.webContents.executeJavaScript(source, true);
  }
}

async function withDebugger<T>(win: BrowserWindow, run: () => Promise<T>): Promise<T> {
  const debuggerApi = win.webContents.debugger;
  const attachedHere = !debuggerApi.isAttached();
  if (attachedHere) debuggerApi.attach('1.3');
  try {
    return await run();
  } finally {
    if (attachedHere && debuggerApi.isAttached()) debuggerApi.detach();
  }
}

async function setFileInputFiles(win: BrowserWindow, selectors: string[], files: string[]): Promise<boolean> {
  if (!files.length) return false;
  return withDebugger(win, async () => {
    const debuggerApi = win.webContents.debugger;
    await debuggerApi.sendCommand('DOM.enable');
    const documentNode = (await debuggerApi.sendCommand('DOM.getDocument', { depth: 1 })) as {
      root: { nodeId: number };
    };
    for (const selector of selectors) {
      try {
        const found = (await debuggerApi.sendCommand('DOM.querySelector', {
          nodeId: documentNode.root.nodeId,
          selector,
        })) as { nodeId: number };
        if (!found.nodeId) continue;
        await debuggerApi.sendCommand('DOM.setFileInputFiles', {
          nodeId: found.nodeId,
          files,
        });
        return true;
      } catch {
        /* 尝试下一个选择器 */
      }
    }
    return false;
  });
}

function selectorsFor(kind: 'cover' | 'images' | 'video'): string[] {
  if (kind === 'video') {
    return [
      'input[type="file"][accept*="video"]',
      'input[type="file"][accept*="mp4"]',
      'input[type="file"]',
    ];
  }
  if (kind === 'cover') {
    return [
      'input[type="file"][accept*="image"][name*="cover" i]',
      'input[type="file"][accept*="image"]',
    ];
  }
  return ['input[type="file"][accept*="image"][multiple]', 'input[type="file"][accept*="image"]'];
}

export async function fillPublishPage(
  win: BrowserWindow,
  payload: DesktopHandoffPayload,
  localFiles: LocalMediaFile[],
  onProgress: (progress: { stage: string; message: string; percent: number }) => void,
): Promise<{ ok: boolean; message: string; steps: string[] }> {
  const machine = new FillStateMachine();
  const report = (stage: Parameters<FillStateMachine['advance']>[0], message?: string) => {
    const progress = machine.advance(stage, message);
    onProgress(progress);
    return progress;
  };

  try {
    report('locating', '正在定位发布页');
    await injectFillLibs(win);
    const textPayload = {
      ...payload,
      cover: null,
      images: [],
      video: null,
    };
    const fillResult = (await win.webContents.executeJavaScript(
      `window.FenfaxiaFill.fillPage(document, ${JSON.stringify(textPayload)}, { url: location.href })`,
      true,
    )) as { titleFilled?: boolean; bodyFilled?: boolean; tagsFilled?: boolean; located?: boolean; platformName?: string };

    if (fillResult?.located) report('locating', `已定位页面（${fillResult.platformName || '平台'}）`);
    if (payload.title) report('filling_title', fillResult?.titleFilled ? '已填标题' : '未找到标题框');
    if (payload.body) report('filling_body', fillResult?.bodyFilled ? '已填正文' : '未找到正文框');
    if (payload.tags) report('filling_tags', fillResult?.tagsFilled ? '已填话题' : '话题已并入正文或未找到话题框');

    if (localFiles.length) {
      report('uploading_media', '正在从本机放入素材');
      const cover = localFiles.filter((item) => item.kind === 'cover');
      const images = localFiles.filter((item) => item.kind === 'image');
      const videos = localFiles.filter((item) => item.kind === 'video');
      if (cover.length) {
        const ok = await setFileInputFiles(win, selectorsFor('cover'), cover.map((item) => item.path));
        onProgress({ stage: 'uploading_media', message: ok ? `已放入封面 ${cover.length} 张` : '封面需在发布页手动选择', percent: 70 });
      }
      if (images.length) {
        const ok = await setFileInputFiles(win, selectorsFor('images'), images.map((item) => item.path));
        onProgress({ stage: 'uploading_media', message: ok ? `已放入配图 ${images.length} 张` : '配图需在发布页手动选择', percent: 80 });
      }
      if (videos.length) {
        const ok = await setFileInputFiles(win, selectorsFor('video'), videos.map((item) => item.path));
        onProgress({
          stage: 'uploading_media',
          message: ok ? `已放入视频 ${videos[0].filename}` : '视频需在发布页手动选择',
          percent: 90,
        });
      }
    }

    const done = report('awaiting_human', '待人工确认发布');
    const steps = machine.receipts();
    return {
      ok: true,
      message: `${steps.join(' → ')}。${HUMAN_PUBLISH_NOTICE}`,
      steps,
    };
    void done;
  } catch (error) {
    const message = error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
      ? error.message
      : '填入失败，请确认已打开发布页后重试';
    machine.fail(message);
    onProgress({ stage: 'failed', message, percent: 0 });
    return { ok: false, message, steps: machine.receipts() };
  }
}

export async function collectVisibleMetrics(win: BrowserWindow): Promise<unknown> {
  await injectFillLibs(win);
  return win.webContents.executeJavaScript(
    'window.FenfaxiaMetrics.collectFromDocument(document, location.href)',
    true,
  );
}

export function filesFromPaths(paths: string[], kindHint?: LocalMediaFile['kind']): LocalMediaFile[] {
  return paths.map((filePath) => {
    const stat = fs.statSync(filePath);
    return validateLocalMedia({
      path: filePath,
      size: stat.size,
      kind: kindHint,
    });
  });
}
