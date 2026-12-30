export type OfficialChannelMode = 'official_api_ready' | 'official_api_unconfigured' | 'browser_helper';

export const OFFICIAL_MODE_LABEL: Record<OfficialChannelMode, string> = {
    official_api_ready: '官方 API 已接通',
    official_api_unconfigured: '官方 API 待配置凭证',
    browser_helper: '浏览器助手合规填单',
};

export interface OfficialChannelRow {
    platform: string;
    mode: OfficialChannelMode;
    label: string;
    hint: string;
}

export function channelModeLabel(mode: unknown): string {
    if (mode === 'official_api_ready' || mode === 'official_api_unconfigured' || mode === 'browser_helper') {
        return OFFICIAL_MODE_LABEL[mode];
    }
    return OFFICIAL_MODE_LABEL.browser_helper;
}

export function findOfficialChannel(rows: OfficialChannelRow[] | undefined, platform: string): OfficialChannelRow | undefined {
    return rows?.find((row) => row.platform === platform);
}
