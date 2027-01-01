import type { ThemeConfig } from 'antd';

export const theme: ThemeConfig = {
    token: {
        // Primary colors - 活力紫 (Vibrant Purple)
        colorPrimary: '#4f46e5',
        colorInfo: '#3b82f6',

        // Background & Surface
        colorBgContainer: '#ffffff',
        colorBgElevated: '#ffffff',
        colorBgLayout: '#F6F7FB',
        colorText: '#18181B',
        colorTextSecondary: '#52525B',
        colorTextTertiary: '#6B6B76',
        colorTextQuaternary: '#A1A1AA',
        colorSuccess: '#047857',
        colorWarning: '#B45309',
        colorError: '#B91C1C',

        // Border
        borderRadius: 12,

        // Typography
        fontFamily: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Source Han Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: 15,
        lineHeight: 1.73,

        // Spacing
        padding: 16,
        margin: 16,
    },
    components: {
        Layout: {
            headerBg: '#ffffff',
            siderBg: '#1e1b4b', // 深靛蓝
            bodyBg: '#F6F7FB',
            headerPadding: '0 24px',
        },
        Menu: {
            darkItemBg: '#1e1b4b',
            darkItemSelectedBg: '#4f46e5',
            darkItemHoverBg: '#312e81',
            itemBorderRadius: 8,
        },
        Button: {
            borderRadius: 8,
            controlHeight: 40,
            fontWeight: 500,
        },
        Card: {
            borderRadius: 20,
            boxShadow: '0 1px 2px rgba(24,24,27,.04)',
        },
        Input: {
            borderRadius: 8,
            controlHeight: 40,
        },
        Select: {
            borderRadius: 8,
            controlHeight: 40,
        },
    },
};

// Dark mode theme (optional)
export const darkTheme: ThemeConfig = {
    ...theme,
    token: {
        ...theme.token,
        colorBgContainer: '#1f2937',
        colorBgElevated: '#111827',
        colorBgLayout: '#0f172a',
    },
};
