'use client';

import React, { useState, useEffect } from 'react';
import { Layout, Menu, Avatar, Dropdown, ConfigProvider, theme, Button } from 'antd';
import { motion } from 'framer-motion';
import {
    EditOutlined,
    FileTextOutlined,
    SendOutlined,
    UserOutlined,
    BarChartOutlined,
    SettingOutlined,
    LogoutOutlined,
    CreditCardOutlined,
    MenuUnfoldOutlined,
    MenuFoldOutlined,
    SearchOutlined,
    SunOutlined,
    MoonOutlined,
    PlusOutlined,
    CrownOutlined,
} from '@ant-design/icons';
import { useAppStore } from '@/store/appStore';
import { useThemeStore } from '@/store/themeStore';
import { apiClient } from '@/lib/api-client';
import { planBadge } from '@/lib/page-data';
import { authedChromeAllowed } from '@/lib/public-session';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';
import { isWorkspaceAdmin } from '@/lib/catalog-review';
import { PRIMARY_NAV } from './primary-nav';
import { FilingFooter } from './FilingFooter';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { CommandPalette } from './CommandPalette';
import { stopSpeech } from '@/components/voice/VoiceControls';
import { ExtensionMetricsRelay } from '@/components/extension/ExtensionMetricsRelay';

const { Content } = Layout;

function NoticeBell() {
    const pathname = usePathname();
    const [unread, setUnread] = React.useState(0);
    const [visible, setVisible] = React.useState(false);
    React.useEffect(() => {
        let alive = true;
        void authedChromeAllowed(pathname).then((allowed) => {
            if (!alive) return;
            setVisible(allowed);
            if (!allowed) {
                setUnread(0);
                return;
            }
            apiClient.get<{ unread?: number }>('/notifications', { redirectOn401: false })
                .then((res) => { if (alive) setUnread(Number(res?.unread) || 0); })
                .catch(() => { if (alive) setUnread(0); });
        });
        return () => { alive = false; };
    }, [pathname]);
    if (!visible) return null;
    return (
        <Link href="/notifications" aria-label="通知" className="text-sm text-zinc-700">
            通知{unread > 0 ? ` ${unread}` : ''}
        </Link>
    );
}

interface MainLayoutProps {
    children: React.ReactNode;
}

// 简化后的导航结构
// 核心价值：AI 生成 → 按平台改写 → 人工确认后再发布 → 查看效果

export default function MainLayout({ children }: MainLayoutProps) {
    const router = useRouter();
    const { sidebarCollapsed, toggleSidebar, user, initializeAuth } = useAppStore();
    const { isDark, toggleTheme } = useThemeStore();
    const pathname = usePathname();
    const [scrolled, setScrolled] = useState(false);
    // 侧栏套餐卡：读真实套餐（原来写死「免费版」）
    const [plan, setPlan] = useState(() => planBadge(null));
    const [isMobile, setIsMobile] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        const media = window.matchMedia('(max-width: 767px)');
        const updateViewport = () => {
            setIsMobile(media.matches);
            if (!media.matches) setMobileMenuOpen(false);
        };
        updateViewport();
        media.addEventListener('change', updateViewport);
        return () => media.removeEventListener('change', updateViewport);
    }, []);

    // 手机抽屉盖在页面上。点导航或路由变化后必须收起，否则点「内容」后菜单一直挡着正文。
    useEffect(() => {
        setMobileMenuOpen(false);
        stopSpeech();
    }, [pathname]);

    // 登录身份与套餐卡：工作台进入时读 /auth/profile 与 /billing/subscription。
    // 公开页（如定价）在没有登录 cookie 时只问 /api/auth/session，不打需要登录的接口，避免访客看到 401。
    useEffect(() => {
        let alive = true;
        (async () => {
            const allowed = await authedChromeAllowed(pathname);
            if (!alive) return;
            if (!allowed) {
                setPlan(planBadge(null));
                return;
            }
            apiClient.get('/billing/subscription', { redirectOn401: false })
                .then((r) => { if (alive) setPlan(planBadge(r)); })
                .catch(() => { if (alive) setPlan(planBadge(null)); });
            void initializeAuth();
        })();
        return () => { alive = false; };
    }, [pathname, initializeAuth]);

    // 处理滚动效果
    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 20);
        };
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const navIcon: Record<string, React.ReactNode> = {
        '/studio': <EditOutlined aria-hidden />,
        '/contents': <FileTextOutlined aria-hidden />,
        '/publish': <SendOutlined aria-hidden />,
        '/analytics': <BarChartOutlined aria-hidden />,
        '/accounts': <UserOutlined aria-hidden />,
        '/settings': <SettingOutlined aria-hidden />,
    };
    // 只有六项。热点没有授权数据源，社区页只是跳转，都不放进导航，避免空卖点。
    const menuItems = PRIMARY_NAV.map((item) => ({
        key: item.key,
        icon: navIcon[item.href],
        label: <Link href={item.href}>{item.label}</Link>,
    }));

    const userMenuItems = [
        { key: 'profile', icon: <UserOutlined aria-hidden />, label: '个人资料' },
        { key: 'settings', icon: <SettingOutlined aria-hidden />, label: '账号设置' },
        { key: 'pricing', icon: <CreditCardOutlined aria-hidden />, label: <Link href="/pricing" className="text-inherit">升级会员</Link> },
        { type: 'divider' as const },
        {
            key: 'logout',
            icon: <LogoutOutlined aria-hidden />,
            label: '退出登录',
            danger: true,
            onClick: async () => {
                // 登录态是 httpOnly 的 ff_token，只有服务端能清（原来调的是 Supabase 退出，cookie 还在）。
                const { logout } = await import('@/lib/session');
                await logout();
                useAppStore.setState({ user: null, tenant: null });
            }
        },
    ];

    const sidebarWidth = isMobile ? 240 : (sidebarCollapsed ? 80 : 240);
    const isDarkMode = isDark;

    return (
        <div className={clsx(
            "min-h-screen flex",
            isDarkMode ? "bg-zinc-950" : "bg-background"
        )}>
            {isMobile && mobileMenuOpen && (
                <button
                    type="button"
                    aria-label="关闭导航菜单"
                    className="fixed inset-0 z-40 bg-zinc-950/40 backdrop-blur-sm"
                    onClick={() => setMobileMenuOpen(false)}
                />
            )}
            {/* 侧边栏 */}
            <motion.aside
                initial={false}
                animate={{ width: sidebarWidth }}
                className={clsx(
                    "fixed left-0 z-50 h-screen transition-all duration-300 flex flex-col safe-sidebar",
                    isMobile && (mobileMenuOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"),
                    isDarkMode 
                        ? "bg-zinc-900/95 backdrop-blur-xl border-r border-zinc-800" 
                        : "bg-white/95 backdrop-blur-xl border-r border-slate-100"
                )}
            >
                {/* Logo */}
                <div className={clsx(
                    "h-16 flex items-center justify-center border-b",
                    isDarkMode ? "border-zinc-800" : "border-zinc-200"
                )}>
                    {!sidebarCollapsed ? (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex items-center gap-3"
                        >
                            <BrandLogo size={32} className="h-8 w-8 rounded-xl" />
                            <span className={clsx(
                                "text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r",
                                isDarkMode ? "from-white to-zinc-400" : "from-zinc-900 to-zinc-600"
                            )}>
                                多端燕
                            </span>
                        </motion.div>
                    ) : (
                        <BrandLogo size={32} className="h-8 w-8 rounded-xl" />
                    )}
                </div>

                {/* 菜单 */}
                <div className="flex-1 overflow-y-auto py-4 px-2">
                    <ConfigProvider
                        theme={{
                            algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
                            components: {
                                Menu: {
                                    itemBg: 'transparent',
                                    subMenuItemBg: 'transparent',
                                    itemColor: isDark ? '#a1a1aa' : '#64748b',
                                    itemSelectedColor: '#4338ca',
                                    itemSelectedBg: 'rgba(99, 102, 241, 0.1)',
                                    itemHoverColor: isDark ? '#e4e4e7' : '#0f172a',
                                    itemHoverBg: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0, 0, 0, 0.03)',
                                    itemBorderRadius: 8,
                                    marginXS: 4,
                                }
                            }
                        }}
                    >
                        <Menu
                            mode="inline"
                            selectedKeys={[pathname]}
                            items={menuItems}
                            inlineCollapsed={sidebarCollapsed}
                            onClick={() => setMobileMenuOpen(false)}
                            style={{ border: 'none', background: 'transparent' }}
                        />
                    </ConfigProvider>
                    <Link
                        href="/viral-lab"
                        onClick={() => setMobileMenuOpen(false)}
                        className={clsx(
                            "mx-3 mb-3 block rounded-lg border px-3 py-2 text-sm font-semibold",
                            sidebarCollapsed && "px-1 text-center",
                            pathname === '/viral-lab' ? "border-zinc-900" : "border-zinc-300",
                        )}
                        style={isDarkMode
                            ? { color: '#fafafa', backgroundColor: pathname === '/viral-lab' ? '#3f3f46' : 'transparent' }
                            : { color: '#18181b', backgroundColor: pathname === '/viral-lab' ? '#e4e4e7' : '#ffffff' }}
                    >
                        {sidebarCollapsed ? "爆" : "爆款实验室"}
                    </Link>
                    <Link
                        href="/inbox"
                        onClick={() => setMobileMenuOpen(false)}
                        className={clsx(
                            "mx-3 mb-3 block rounded-lg px-3 py-2 text-sm font-medium",
                            sidebarCollapsed && "px-1 text-center",
                            isDarkMode ? "text-zinc-100 hover:bg-zinc-800" : "text-zinc-800 hover:bg-zinc-100",
                        )}
                    >
                        {sidebarCollapsed ? "收" : "互动收件箱"}
                    </Link>
                    <Link
                        href="/team-board"
                        onClick={() => setMobileMenuOpen(false)}
                        className={clsx(
                            "mx-3 mb-3 block rounded-lg px-3 py-2 text-sm font-medium",
                            sidebarCollapsed && "px-1 text-center",
                            isDarkMode ? "text-zinc-100 hover:bg-zinc-800" : "text-zinc-800 hover:bg-zinc-100",
                        )}
                    >
                        {sidebarCollapsed ? "产" : "团队产出看板"}
                    </Link>
                    <Link
                        href="/rules"
                        onClick={() => setMobileMenuOpen(false)}
                        className={clsx(
                            "mx-3 mb-3 block rounded-lg px-3 py-2 text-sm font-medium",
                            sidebarCollapsed && "px-1 text-center",
                            isDarkMode ? "text-zinc-100 hover:bg-zinc-800" : "text-zinc-800 hover:bg-zinc-100",
                        )}
                    >
                        {sidebarCollapsed ? "规" : "规则库"}
                    </Link>
                    {isWorkspaceAdmin(user?.role) ? (
                        <>
                        <Link
                            href="/admin/review"
                            onClick={() => setMobileMenuOpen(false)}
                            className={clsx(
                                "mx-3 mb-3 block rounded-lg px-3 py-2 text-sm font-medium",
                                sidebarCollapsed && "px-1 text-center",
                                isDarkMode ? "text-zinc-100 hover:bg-zinc-800" : "text-zinc-800 hover:bg-zinc-100",
                            )}
                        >
                            {sidebarCollapsed ? "审" : "人工审核"}
                        </Link>
                        <Link
                            href="/admin/invoices"
                            onClick={() => setMobileMenuOpen(false)}
                            className={clsx(
                                "mx-3 mb-3 block rounded-lg px-3 py-2 text-sm font-medium",
                                sidebarCollapsed && "px-1 text-center",
                                isDarkMode ? "text-zinc-100 hover:bg-zinc-800" : "text-zinc-800 hover:bg-zinc-100",
                            )}
                        >
                            {sidebarCollapsed ? "票" : "开票申请"}
                        </Link>
                        </>
                    ) : null}
                </div>

                {/* 底部会员信息 */}
                {!sidebarCollapsed && (
                    <div className={clsx(
                        "p-4 border-t",
                        isDarkMode ? "border-zinc-800" : "border-zinc-200"
                    )}>
                        <div 
                            onClick={() => {
                                setMobileMenuOpen(false);
                                router.push('/pricing');
                            }}
                            className={clsx(
                                "rounded-xl p-3 border cursor-pointer transition-all",
                                isDarkMode 
                                    ? "bg-gradient-to-br from-amber-500/20 to-orange-500/10 border-amber-500/30"
                                    : "bg-gradient-to-br from-amber-50 to-orange-50 border-amber-200"
                            )}
                        >
                            <div className="flex items-center gap-2 mb-2">
                                <CrownOutlined aria-hidden className={clsx("text-sm", isDarkMode ? "text-amber-400" : "text-amber-600")} />
                                <span className={clsx(
                                    "text-sm font-bold",
                                    isDarkMode ? "text-amber-400" : "text-amber-600"
                                )}>{plan.name}</span>
                            </div>
                            <div className={clsx(
                                "text-[11px]",
                                isDarkMode ? "text-zinc-300" : "text-amber-900"
                            )}>
                                {plan.detail}
                            </div>
                        </div>
                    </div>
                )}
            </motion.aside>

            {/* 主内容区 */}
            <main
                className={clsx(
                    "flex-1 transition-all duration-300 flex flex-col min-h-screen relative min-w-0 ml-0",
                    sidebarCollapsed ? "md:ml-20" : "md:ml-60",
                )}
            >
                {/* 顶部栏 */}
                <header
                    className={clsx(
                        "sticky top-0 z-40 transition-all duration-300 px-6 h-16 flex items-center justify-between",
                        scrolled 
                            ? isDarkMode 
                                ? "bg-zinc-900/60 border-b border-zinc-800 backdrop-blur-xl" 
                                : "bg-white/60 border-b border-slate-100 backdrop-blur-xl"
                            : "bg-transparent"
                    )}
                >
                    {/* 左侧：折叠按钮 + 搜索 */}
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            aria-label={isMobile ? "打开导航菜单" : "折叠导航菜单"}
                            onClick={() => isMobile ? setMobileMenuOpen(true) : toggleSidebar()}
                            className={clsx(
                                "w-8 h-8 flex items-center justify-center rounded-lg transition-colors",
                                isDarkMode 
                                    ? "hover:bg-zinc-800 text-zinc-400 hover:text-white" 
                                    : "hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900"
                            )}
                        >
                            {isMobile || sidebarCollapsed ? <MenuUnfoldOutlined aria-hidden /> : <MenuFoldOutlined aria-hidden />}
                        </button>

                        <CommandPalette />
                        {/* 搜索框 */}
                        <div className="relative group hidden md:block w-48">
                            <SearchOutlined aria-hidden className={clsx(
                                "absolute left-3 top-1/2 -translate-y-1/2",
                                isDarkMode ? "text-zinc-500" : "text-slate-400"
                            )} />
                            <input
                                type="text"
                                placeholder="搜索内容..."
                                className={clsx(
                                    "w-full rounded-full pl-10 pr-4 py-1.5 text-sm focus:outline-none focus:ring-1",
                                    isDarkMode
                                        ? "bg-zinc-800/50 text-white placeholder-zinc-500 focus:bg-zinc-800 focus:ring-indigo-500/50"
                                        : "bg-slate-200/50 text-slate-900 focus:bg-white focus:ring-indigo-500/50"
                                )}
                            />
                        </div>
                    </div>

                    {/* 右侧：操作按钮 */}
                    <div className="flex items-center gap-3">
                        <NoticeBell />
                        {/* 主题切换 */}
                        <motion.button
                            type="button"
                            aria-label={isDark ? '切换到浅色外观' : '切换到深色外观'}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={toggleTheme}
                            className={clsx(
                                "w-8 h-8 flex items-center justify-center rounded-lg",
                                isDarkMode 
                                    ? "bg-zinc-800 text-amber-400 hover:bg-zinc-700" 
                                    : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                            )}
                        >
                            {isDark ? <SunOutlined aria-hidden /> : <MoonOutlined aria-hidden />}
                        </motion.button>

                        {/* 签到、积分、通知铃铛已移除：积分不再作为权益展示（「积分中心」只是跳到定价页），
                            铃铛没有通知中心、红点是写死的。 */}

                        {/* 新建按钮 */}
                        <motion.button
                            type="button"
                            aria-label="新建"
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => router.push('/ai-create')}
                            className={clsx(
                                "flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium text-white",
                                "bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500"
                            )}
                        >
                            <PlusOutlined aria-hidden />
                            <span className="hidden sm:inline">新建</span>
                        </motion.button>

                        {/* 用户菜单 */}
                        <Dropdown menu={{ items: userMenuItems }} placement="bottomRight" trigger={['click']}>
                            <motion.button
                                type="button"
                                aria-label={user?.name ? `账户菜单，${user.name}` : '账户菜单'}
                                whileHover={{ scale: 1.02 }}
                                className="flex items-center gap-2 group cursor-pointer ml-2"
                            >
                                <div className="text-right hidden md:block">
                                    <div className={clsx(
                                        "text-sm font-medium",
                                        isDarkMode ? "text-zinc-300" : "text-zinc-700"
                                    )}>
                                        {user?.name || '创作者'}
                                    </div>
                                </div>
                                <Avatar
                                    src={user?.avatar_url}
                                    icon={<UserOutlined aria-hidden />}
                                    className={clsx(
                                        "border-2",
                                        isDarkMode 
                                            ? "border-zinc-700 bg-zinc-800" 
                                            : "border-transparent bg-indigo-50"
                                    )}
                                    size={32}
                                />
                            </motion.button>
                        </Dropdown>
                    </div>
                </header>

                {/* 内容区 */}
                <div className={clsx(
                    "flex-1 p-4 sm:p-6 overflow-x-hidden min-w-0",
                    isDarkMode ? "bg-zinc-950" : "bg-background"
                )}>
                    {/* 背景光效 */}
                    <div className="fixed top-0 left-0 w-full h-[500px] bg-indigo-500/5 blur-[120px] pointer-events-none -z-10" />
                    <div className="fixed bottom-0 right-0 w-[500px] h-[500px] bg-purple-500/5 blur-[120px] pointer-events-none -z-10" />

                    <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                    >
                        <ExtensionMetricsRelay />
                        {children}
                        <FilingFooter />
                    </motion.div>
                </div>
            </main>
        </div>
    );
}
