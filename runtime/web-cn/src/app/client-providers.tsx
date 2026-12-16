"use client";

import '@ant-design/v5-patch-for-react-19';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { App, ConfigProvider, theme } from 'antd';
import { AntdAppBridge } from '@/lib/antd-app';
import zhCN from 'antd/locale/zh_CN';
import { useEffect, useState } from 'react';
import { ErrorBoundary, OfflineIndicator, SlowNetworkIndicator } from '@/components/error/ErrorBoundary';
import { AuthNavigator } from '@/components/layout/AuthNavigator';
import { useThemeStore } from '@/store/themeStore';

export function ClientProviders({ children }: Readonly<{ children: React.ReactNode }>) {
  const storedDark = useThemeStore((state) => state.isDark);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(storedDark);
    document.documentElement.classList.toggle('dark', storedDark);
  }, [storedDark]);

  return (
    <>
    <AuthNavigator />
    <ErrorBoundary>
      <AntdRegistry>
        <ConfigProvider
          locale={zhCN}
          button={{ autoInsertSpace: false }}
          theme={{
            algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
            token: {
              colorPrimary: '#4f46e5', borderRadius: 12, fontFamily: 'var(--font-inter)',
              colorBgContainer: isDark ? '#18181b' : '#ffffff',
              colorBgElevated: isDark ? '#27272a' : '#ffffff',
              colorText: isDark ? '#e4e4e7' : '#0f172a',
              colorTextSecondary: isDark ? '#a1a1aa' : '#52525b',
              colorTextDescription: isDark ? '#a1a1aa' : '#52525b',
              colorBorder: isDark ? '#3f3f46' : '#e2e8f0',
              colorBgLayout: isDark ? '#09090b' : '#f8fafc',
            },
            components: {
              Button: { controlHeight: 40, borderRadius: 10, colorBgContainer: isDark ? '#27272a' : '#ffffff' },
              Card: { borderRadiusLG: 16, colorBgContainer: isDark ? '#18181b' : '#ffffff' },
              Input: { controlHeight: 40, borderRadius: 10, activeBorderColor: '#4f46e5', colorBgContainer: isDark ? '#27272a' : '#ffffff' },
              Menu: { darkItemBg: '#18181b', darkSubMenuItemBg: '#27272a' },
            },
          }}
        >
          {/* React 19 下 antd 静态方法不渲染：提示与对话框统一走 App.useApp()（见 lib/antd-app.tsx） */}
          <App component={false}>
            <AntdAppBridge />
            <OfflineIndicator />
            <SlowNetworkIndicator />
            {children}
          </App>
        </ConfigProvider>
      </AntdRegistry>
    </ErrorBoundary>
    </>
  );
}
