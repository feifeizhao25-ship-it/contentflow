/**
 * 把人工发布素材收成桌面矩阵助手能识别的交接包。
 * 只包含标题、正文、话题和素材地址，不含平台登录信息。
 */
import { buildExtensionHandoff, type ExtensionHandoffPayload } from './extension-handoff';

export const DESKTOP_HELPER_PROTOCOL = 'duoduanyan-helper://import';
export const DESKTOP_HELPER_BRIDGE = 'http://127.0.0.1:17831/handoff';

export type DesktopHelperHandoffPayload = ExtensionHandoffPayload & {
    taskId?: string;
};

export function buildDesktopHelperHandoff(input: {
    origin: string;
    platform: string;
    title: string;
    body: string;
    hashtags?: string[];
    coverUrl?: string | null;
    images?: Array<string | { url?: string | null }>;
    videos?: Array<{ videoUrl?: string | null }>;
    taskId?: string;
}): DesktopHelperHandoffPayload {
    return {
        ...buildExtensionHandoff(input),
        taskId: input.taskId,
    };
}

export function downloadDesktopHelperHandoff(payload: DesktopHelperHandoffPayload): void {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '多端燕桌面矩阵助手交接包.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

export async function sendHandoffToDesktopHelper(payload: DesktopHelperHandoffPayload): Promise<string> {
    const response = await fetch(DESKTOP_HELPER_BRIDGE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body?.ok === false) {
        throw new Error(typeof body?.message === 'string' && /[\u4e00-\u9fff]/.test(body.message)
            ? body.message
            : '桌面矩阵助手没有响应，请先在本机启动助手，或改为下载交接包后手动导入');
    }
    return typeof body?.message === 'string' && /[\u4e00-\u9fff]/.test(body.message)
        ? body.message
        : '交接包已交给桌面矩阵助手。请在对应账号窗口核对后亲自发布。';
}

export function openDesktopHelperProtocol(): void {
    window.location.href = DESKTOP_HELPER_PROTOCOL;
}
