'use client';

import React, { useState, useEffect } from 'react';
import {
    PlusOutlined,
    CheckCircleFilled,
    ExclamationCircleFilled,
    UserOutlined,
    DeleteOutlined,
    ReloadOutlined,
    LinkOutlined,
    SafetyCertificateOutlined
} from '@ant-design/icons';
import { Avatar, Tooltip } from 'antd';
import { message } from '@/lib/antd-app';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { apiErrorText, safeErrorText } from '@/lib/api-error';
import { platformDisplay } from '@/lib/cn-display';
import { PlatformGlyph } from '@/components/ui/cn-kit';
import { describeBoundAccounts } from '@/lib/page-data';
import { accountConnectionLabel, accountDisplayName, accountInitial, accountRunLabel } from '@/lib/account-label';
import { CN_PLATFORM_CATALOG, findCnPlatform, platformCapability } from '@/lib/cn-platform-catalog';
import { WechatAccountPanel } from '@/components/wechat/WechatAccountPanel';
import { channelModeLabel, findOfficialChannel, type OfficialChannelRow } from '@/lib/official-channel';

interface PlatformAccount {
    id: string;
    platform: string;
    platformName: string;
    accountName: string;
    avatar?: string;
    followers: number;
    status: 'active' | 'expired' | 'error';
    authType: string;
    withinPlan?: boolean;
    expiresAt?: string;
    color: string;
}

const availablePlatforms = CN_PLATFORM_CATALOG.filter((item) => item.bind).map((item) => ({
    key: item.id,
    name: item.name,
    color: item.color,
    icon: item.icon,
    capability: platformCapability(item),
}));

export default function AccountsPage() {
    const [accounts, setAccounts] = useState<PlatformAccount[]>([]);
    const [loading, setLoading] = useState<string | null>(null);
    const [authorizing, setAuthorizing] = useState<string | null>(null);
    const [accountLimit, setAccountLimit] = useState<number | null>(null);
    const [planExpired, setPlanExpired] = useState(false);
    const [channelRows, setChannelRows] = useState<OfficialChannelRow[]>([]);
    const [oauthError, setOauthError] = useState<string | null>(null);

    useEffect(() => {
        fetchAccounts();
        fetch('/api/v1/publish/channels')
            .then((res) => (res.ok ? res.json() : null))
            .then((envelope) => {
                const rows = envelope?.data?.official?.channels;
                if (Array.isArray(rows)) setChannelRows(rows);
            })
            .catch(() => undefined);
        const params = new URLSearchParams(window.location.search);
        const err = params.get('oauth_error');
        if (err) setOauthError(safeErrorText(err, '授权没有完成，请重新发起授权'));
        if (params.get('bound')) fetchAccounts();
        // 可绑定账号数以当前套餐为准（原来写死 5，而套餐是 1 / 10 / 30 / 不限）
        fetch('/api/v1/billing/subscription')
            .then((res) => (res.ok ? res.json() : null))
            .then((envelope) => {
                const limit = Number(envelope?.data?.limits?.max_accounts);
                if (Number.isFinite(limit)) setAccountLimit(limit);
                setPlanExpired(envelope?.data?.expired === true);
            })
            .catch(() => undefined);
    }, []);

    const fetchAccounts = async () => {
        try {
            // 路径修正：后端是 GET /api/v1/accounts（AccountController @Controller('accounts')），
            // 而不是 /api/accounts/authorize —— 后者既不匹配 NestJS 的 api/v1 全局前缀，
            // web-cn 里也没有对应的本地 route.ts，请求一直是 404。
            const response = await fetch('/api/v1/accounts');
            const envelope = await response.json();
            // 响应被 TransformInterceptor 包成 { success, data, meta }
            const data = { success: envelope?.success, accounts: envelope?.data ?? [] };
            if (data.success && Array.isArray(data.accounts)) {
                const mappedAccounts: PlatformAccount[] = data.accounts.map((acc: any) => ({
                    id: acc.id,
                    platform: acc.platform,
                    platformName: findCnPlatform(acc.platform)?.name || platformDisplay(acc.platform).name,
                    accountName: accountDisplayName(acc.account_name),
                    followers: acc.follower_count || 0,
                    status: (acc.status as any) || 'active',
                    authType: acc.auth_type || 'OAuth',
                    withinPlan: typeof acc.within_plan === 'boolean' ? acc.within_plan : undefined,
                    color: findCnPlatform(acc.platform)?.color || '#9ca3af',
                    avatar: acc.avatar_url,
                }));
                setAccounts(mappedAccounts);
            }
        } catch (error) {
            console.error('Fetch error:', error);
        }
    };

    /**
     * 只走平台官方开放平台的 OAuth：向后端要授权地址，拿到就跳转；
     * 没开通时后端会说明原因。
     *
     * 红线：不向用户索要账号密码或登录凭证。原来这里让用户「粘贴网页版登录后的 Cookie」——
     * 那是模拟登录，违反平台规则，也等于把用户的登录凭证交给我们保管。
     */
    const handleAuthorize = async (platformKey: string) => {
        if (platformKey === 'wechat_mp') {
            document.getElementById('wechat-mp-bind')?.scrollIntoView({ behavior: 'smooth' });
            return;
        }
        setAuthorizing(platformKey);
        try {
            const response = await fetch(`/api/v1/accounts/${encodeURIComponent(platformKey)}/auth-url`);
            const envelope = await response.json().catch(() => ({}));
            const url = envelope?.data?.auth_url;
            if (response.ok && typeof url === 'string' && url.startsWith('https://')) {
                window.location.href = url;
                return;
            }
            message.info(apiErrorText(envelope) ?? '该平台授权暂未开通');
        } catch (error) {
            message.error(safeErrorText(error, '网络连接失败，请稍后重试'));
        } finally {
            setAuthorizing(null);
        }
    };

    const handleUnbind = async (id: string) => {
        try {
            // 后端是 DELETE /api/v1/accounts/:id（路径参数），不是 ?id= 查询串
            const response = await fetch(`/api/v1/accounts/${id}`, {
                method: 'DELETE',
            });
            const envelope = await response.json();
            const data = { success: envelope?.success, error: apiErrorText(envelope) ?? '解绑失败，请稍后重试' };
            if (data.success) {
                setAccounts(prev => prev.filter(a => a.id !== id));
                message.success('账号已成功解绑');
            } else {
                throw new Error(data.error || '解绑失败');
            }
        } catch (error: any) {
            message.error(safeErrorText(error, '解绑失败，请稍后重试'));
        }
    };

    const accountQuota = describeBoundAccounts(accounts.length, accountLimit, planExpired);

    return (
        <div className="p-6 md:p-12 max-w-7xl mx-auto space-y-12">
            {/* Header */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
                <div>
                    <h1 className="text-3xl font-bold text-zinc-900 mb-2">账号管理</h1>
                    <p className="text-zinc-500">管理您的社交平台账号授权与状态</p>
                    {oauthError ? <p className="mt-2 text-sm text-amber-800">{oauthError}</p> : null}
                </div>
                <div className="flex flex-col items-start gap-2">
                    <div className="glass-card px-4 py-2 rounded-xl flex items-center gap-3 border border-zinc-200 bg-white/50">
                        <span className="text-zinc-500 text-sm">{accountQuota.label}</span>
                        <span className="text-xl font-bold text-zinc-900">{accountQuota.value}</span>
                    </div>
                    {accountQuota.notice ? <p className="max-w-sm text-sm text-amber-800">{accountQuota.notice}</p> : null}
                </div>
            </motion.div>

            {/* Platform Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left: Account List */}
                <div className="lg:col-span-2 space-y-6">
                    <section className="glass-card rounded-2xl border border-zinc-200 bg-white/70 p-5">
                        <h2 className="mb-3 text-lg font-bold text-zinc-900">微信公众号</h2>
                        <WechatAccountPanel />
                    </section>
                    <h2 className="text-lg font-bold text-zinc-900 flex items-center gap-2">
                        <SafetyCertificateOutlined aria-hidden className="text-emerald-500" />
                        已授权账号
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <AnimatePresence>
                            {accounts.map((account) => (
                                <motion.div
                                    key={account.id}
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    className="glass-card p-5 rounded-2xl border border-zinc-200 hover:border-zinc-300 transition-all group relative overflow-hidden bg-white/60"
                                >
                                    <div className="absolute top-0 left-0 w-1 h-full" style={{ backgroundColor: account.color }} />

                                    <div className="flex items-start justify-between mb-4">
                                        <div className="flex items-center gap-3">
                                            <Avatar
                                                src={account.avatar}
                                                size={48}
                                                className="border-2 border-white"
                                                style={{ backgroundColor: account.color }}
                                            >
                                                {accountInitial(account.accountName)}
                                            </Avatar>
                                            <div>
                                                <h3 className="font-bold text-zinc-900 truncate max-w-[120px]">{accountDisplayName(account.accountName)}</h3>
                                                <div className="flex items-center gap-2 text-xs text-zinc-500">
                                                    <span>{account.platformName}</span>
                                                    <span className="w-1 h-1 rounded-full bg-zinc-700" />
                                                    <span className="whitespace-nowrap">{accountConnectionLabel(account.authType)}</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className={clsx(
                                            "whitespace-nowrap px-2 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5",
                                            account.withinPlan === false || accountRunLabel(account.status, account.authType, account.withinPlan) === '未接通'
                                              ? "bg-amber-50 text-amber-800"
                                              : account.status === 'active' ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
                                        )}>
                                            <span className={clsx("w-1.5 h-1.5 rounded-full",
                                                account.withinPlan === false ? "bg-amber-600" : account.status === 'active' ? "bg-emerald-600" : "bg-red-600"
                                            )} />
                                            {accountRunLabel(account.status, account.authType, account.withinPlan)}
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between mt-6 pt-4 border-t border-zinc-100">
                                        <div className="text-xs text-zinc-500">
                                            粉丝数 <span className="text-zinc-900 font-medium ml-1">{account.followers.toLocaleString('zh-CN')}</span>
                                        </div>
                                        <div className="flex gap-2">
                                            <Tooltip title="解绑">
                                                <button
                                                    type="button"
                                                    aria-label="解绑"
                                                    onClick={() => handleUnbind(account.id)}
                                                    className="p-2 rounded-lg hover:bg-red-50 text-zinc-600 hover:text-red-600 transition-colors"
                                                >
                                                    <DeleteOutlined aria-hidden />
                                                </button>
                                            </Tooltip>
                                        </div>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>

                        {/* Add New Button */}
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => document.getElementById('platform-list')?.scrollIntoView({ behavior: 'smooth' })}
                            className="glass-card p-5 rounded-2xl border border-dashed border-zinc-300 hover:border-indigo-500/50 flex flex-col items-center justify-center gap-3 text-zinc-400 hover:text-indigo-600 transition-colors min-h-[160px] bg-white/40"
                        >
                            <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-xl">
                                <PlusOutlined aria-hidden />
                            </div>
                            <span className="text-sm font-medium">添加新账号</span>
                        </motion.button>
                    </div>
                </div>

                {/* Right: Available Platforms */}
                <div id="platform-list" className="space-y-6">
                    <h2 className="text-lg font-bold text-zinc-900 flex items-center gap-2">
                        <LinkOutlined aria-hidden className="text-indigo-500" />
                        支持平台
                    </h2>
                    <div className="glass-card p-2 rounded-2xl border border-zinc-200 bg-white/60">
                        {availablePlatforms.map((platform) => (
                            <div
                                key={platform.key}
                                className="flex items-center justify-between p-4 hover:bg-zinc-50 rounded-xl transition-colors group cursor-pointer"
                                onClick={() => authorizing === null && handleAuthorize(platform.key)}
                            >
                                <div className="flex items-center gap-3">
                                    <div
                                        className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shadow-md"
                                        style={{ backgroundColor: platform.color, color: '#fff' }}
                                    >
                                        <PlatformGlyph platform={platform.key} />
                                    </div>
                                    <span className="text-zinc-700 font-medium group-hover:text-zinc-900 transition-colors">{platform.name}<span className="ml-2 text-xs text-zinc-500">{platform.key === 'wechat_mp' ? '官方接口发布，扫码授权' : channelModeLabel(findOfficialChannel(channelRows, platform.key)?.mode)}</span></span>
                                </div>
                                {authorizing === platform.key
                                    ? <ReloadOutlined aria-hidden spin className="text-zinc-400" />
                                    : <PlusOutlined aria-hidden className="text-zinc-400 group-hover:text-zinc-600 transition-colors" />}
                            </div>
                        ))}
                    </div>

                    <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-300 leading-relaxed">
                        <span className="font-bold block mb-1">📢 注意事项</span>
                        仅支持各平台官方开放平台授权。我们不会向你索要账号密码或登录凭证，也不会模拟登录。
                    </div>
                </div>
            </div>

        </div>
    );
}
