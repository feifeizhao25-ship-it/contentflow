'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
    CheckCircleFilled,
    ThunderboltFilled,
    CrownFilled,
    RocketFilled,
    SafetyCertificateOutlined,
    GiftFilled
} from '@ant-design/icons';
import { Button, Modal, QRCode, Radio, Alert } from 'antd';
import { message } from '@/lib/antd-app';
import clsx from 'clsx';
import { useRouter, useSearchParams } from 'next/navigation';
import registry from '@/lib/entitlements.json';
import { buildFallbackPlans, comingSoonEntitlements, isComingSoonFeature, TIER_IDS, type EntitlementsRegistry, type TierId } from '@/lib/entitlements';
import { fetchCurrentUser } from '@/lib/session';
import { readSignedIn } from '@/lib/public-session';
import {
    PaymentError,
    checkoutAction,
    createCheckoutOrder,
    fetchUpgradeQuotes,
    fetchPaymentStatus,
    formatCny,
    reconcileCheckoutOrder,
    fetchSubscriptionSnapshot,
    detectAlipayPayScene,
    isAlipayReturn,
    newIdempotencyKey,
    planCardState,
    checkoutModalTitle,
    formatExpiryDate,
    upgradePriceCopy,
    waitForActivation,
    type PaymentChannelStatus,
    type PaymentMethod,
    type SubscriptionSnapshot,
    type UpgradeQuote,
} from '@/lib/payment-service';
import { safeErrorText } from '@/lib/api-error';

type CheckoutState =
    | { step: 'choose' }
    | { step: 'creating' }
    | { step: 'qrcode'; orderNo: string; amount: number | null; value: string }
    | { step: 'redirecting'; orderNo: string }
    | { step: 'waiting'; orderNo?: string }
    | { step: 'done' }
    | { step: 'timeout'; orderNo?: string }
    | { step: 'error'; message: string };

const typedRegistry = registry as unknown as EntitlementsRegistry;
const fallbackPlans = buildFallbackPlans(typedRegistry);
// 「即将上线」以权益注册表为准（价格接口只给价格与卖点，不知道哪些权益还没有执行点）。
const comingSoonFor = (id: string): string[] =>
    (TIER_IDS as readonly string[]).includes(id) ? comingSoonEntitlements(typedRegistry, id as TierId) : [];

// 支付宝收银台是整页跳转，回来时页面已重新加载：把「买的是哪个套餐、付款前的状态」暂存在本标签页。
const PENDING_KEY = 'contentflow.pendingCheckout';
type PendingCheckout = { planId: string; orderNo: string; before: SubscriptionSnapshot | null };

function savePendingCheckout(value: PendingCheckout) {
    try {
        window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
    } catch {
        // 隐私模式等：回来后按「暂未收到支付结果」处理
    }
}

function takePendingCheckout(): PendingCheckout | null {
    try {
        const raw = window.sessionStorage.getItem(PENDING_KEY);
        window.sessionStorage.removeItem(PENDING_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed && typeof parsed.planId === 'string' ? parsed : null;
    } catch {
        return null;
    }
}

function PricingContent() {
    const searchParams = useSearchParams();
    const initialTab = searchParams.get('tab') || 'plans';
    const [activeTab, setActiveTab] = useState(initialTab);
    // 年付：后端下单与开通都已支持 yearly 周期（billing.service / subscription-period），这里接通切换。
    const [isYearly, setIsYearly] = useState(searchParams.get('cycle') === 'yearly');
    const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
    const [canonicalPlans, setCanonicalPlans] = useState<any[]>(fallbackPlans);
    const [plansLoaded, setPlansLoaded] = useState(false);
    const [plansFailed, setPlansFailed] = useState(false);
    const [retrying, setRetrying] = useState(false);
    const [upgradeQuotes, setUpgradeQuotes] = useState<Record<string, UpgradeQuote>>({});
    const [membership, setMembership] = useState<SubscriptionSnapshot | null>(null);
    const router = useRouter();

    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab && tab !== activeTab) {
            setActiveTab(tab);
        }
    }, [searchParams, activeTab]);

    const loadPlans = async () => {
        try {
            const response = await fetch('/api/v1/billing/plans?market=cn', { cache: 'no-store' });
            const envelope = await response.json();
            if (!response.ok) throw new Error(envelope?.message || '套餐加载失败');
            const payload = envelope?.data ?? envelope;
            if (!Array.isArray(payload?.plans)) throw new Error('套餐数据格式错误');
            setCanonicalPlans(payload.plans);
            setPlansFailed(false);
        } catch (error) {
            // 解析/网络错误的原文（如 Unexpected token ...）只允许进控制台，不上屏。
            console.error('价格接口加载失败:', error);
            setCanonicalPlans(fallbackPlans);
            setPlansFailed(true);
        } finally {
            setPlansLoaded(true);
            setRetrying(false);
        }
    };

    useEffect(() => {
        void loadPlans();
    }, []);

    useEffect(() => {
        let cancelled = false;
        void fetchPaymentStatus().then((status) => {
            if (cancelled) return;
            setPayChannels(status);
            if (!status.wechat && status.alipay) setPayMethod('alipay');
            if (status.wechat) setPayMethod('wechat');
        }).catch(() => {
            if (!cancelled) setPayChannels({ wechat: false, alipay: false, notice: '支付通道状态暂时无法确认。', alipayNotice: '支付宝尚未开通。' });
        });
        return function stop() { cancelled = true; };
    }, []);

    const refreshMembership = useCallback(async () => {
        if (!(await readSignedIn())) {
            setUpgradeQuotes({});
            setMembership(null);
            return;
        }
        try {
            const [snapshot, quotes] = await Promise.all([
                fetchSubscriptionSnapshot().catch(() => null),
                fetchUpgradeQuotes(isYearly ? 'yearly' : 'monthly'),
            ]);
            setMembership(snapshot);
            const next: Record<string, UpgradeQuote> = {};
            for (const quote of quotes) next[quote.planId] = quote;
            setUpgradeQuotes(next);
        } catch {
            setUpgradeQuotes({});
        }
    }, [isYearly]);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            if (!(await readSignedIn())) {
                if (!cancelled) {
                    setUpgradeQuotes({});
                    setMembership(null);
                }
                return;
            }
            try {
                const [snapshot, quotes] = await Promise.all([
                    fetchSubscriptionSnapshot().catch(() => null),
                    fetchUpgradeQuotes(isYearly ? 'yearly' : 'monthly'),
                ]);
                if (cancelled) return;
                setMembership(snapshot);
                const next: Record<string, UpgradeQuote> = {};
                for (const quote of quotes) next[quote.planId] = quote;
                setUpgradeQuotes(next);
            } catch {
                if (!cancelled) setUpgradeQuotes({});
            }
        })();
        const stop = () => { cancelled = true; };
        return stop;
    }, [isYearly]);

    const handleRetry = () => {
        setRetrying(true);
        void loadPlans();
    };

    // 接口与静态兜底都由同一份经过 schema 校验的权益注册表生成；接口异常时
    // 仍可完整展示套餐，不使用手写价格或临时虚构权益。
    const sourcePlans = canonicalPlans;
    const displayedPlans = sourcePlans
        .map((plan) => ({
        id: plan.id,
        name: plan.name,
        price: isYearly ? plan.priceYearlyCny : plan.priceMonthlyCny,
        priceYearlyCny: plan.priceYearlyCny,
        description: plan.custom ? '按团队规模与服务范围报价' : plan.id === 'team' ? '给小团队一起改稿、一起发' : plan.id === 'free' ? '先试用，额度用完再看要不要升级' : plan.id === 'pro' ? '给需要更高额度和更多账号的个人' : plan.id === 'creator' ? '给一个人日常发内容' : '按当前档位使用',
        features: (Array.isArray(plan.features) ? plan.features.map(String) : []) as string[],
        comingSoon: comingSoonFor(String(plan.id)),
        icon: plan.id === 'enterprise' ? <CrownFilled aria-hidden /> : plan.id === 'team' ? <SafetyCertificateOutlined aria-hidden /> : plan.id === 'pro' ? <ThunderboltFilled aria-hidden /> : <RocketFilled aria-hidden />,
        buttonText: plan.id === 'free' ? '免费使用' : plan.id === 'enterprise' ? '联系顾问' : (plan.quotaStatus === 'unconfirmed') ? '联系顾问' : plan.custom ? '联系商务顾问' : '立即开通',
        custom: Boolean(plan.custom),
        quotaStatus: plan.quotaStatus as string | undefined,
        highlight: plan.id === 'pro',
        disabled: plan.id === 'free' || plan.quotaStatus === 'unconfirmed' || (plan.quotaStatus == null && plan.id === 'enterprise'),
        color: plan.id === 'pro' ? 'text-indigo-500' : 'text-zinc-500',
        badge: plan.id === 'pro' ? '推荐' : undefined,
        credits: undefined as string | undefined,
        quotaNote: typeof plan.quotaNote === 'string' && plan.quotaNote.trim()
            ? plan.quotaNote.trim()
            : plan.id === 'enterprise'
                ? '生成额度、发布条数与平台账号上限待确认，确认前不构成承诺'
                : '',
    }));

    // ── 下单 ──────────────────────────────────────────────────────────
    // 原来无论是否登录，点「申请开通」一律跳登录页，登录回来还是这个按钮：没有任何路径能付款。
    const [checkoutPlan, setCheckoutPlan] = useState<{ id: string; name: string; price: number | null; quote?: UpgradeQuote; renewing?: boolean; renewalDate?: string | null } | null>(null);
    const [payMethod, setPayMethod] = useState<PaymentMethod>('wechat');
    const [payChannels, setPayChannels] = useState<PaymentChannelStatus | null>(null);
    const [checkout, setCheckout] = useState<CheckoutState>({ step: 'choose' });
    const idempotencyKey = useRef<string>('');
    const baseline = useRef<SubscriptionSnapshot | null>(null);
    const poller = useRef<AbortController | null>(null);

    const stopPolling = () => {
        poller.current?.abort();
        poller.current = null;
    };
    useEffect(() => stopPolling, []);

    const goLogin = useCallback((id: string) => {
        router.push(`/login?redirect=${encodeURIComponent(`/pricing?plan=${id}${isYearly ? '&cycle=yearly' : ''}`)}`);
    }, [router, isYearly]);

    const [rechecking, setRechecking] = useState(false);
    const recheckPayment = async (orderNo: string) => {
        if (rechecking) return;
        setRechecking(true);
        try {
            const status = await reconcileCheckoutOrder(orderNo);
            if (status === 'paid') {
                setCheckout({ step: 'done' });
                void refreshMembership();
            }
            else message.info(status === 'closed' ? '订单已关闭，未开通会员' : '暂未确认付款，请勿重复付款');
        } catch (error) {
            message.error(safeErrorText(error, '查询失败，请稍后重试'));
        } finally { setRechecking(false); }
    };

    const startWaiting = useCallback(async (planId: string, orderNo?: string, keepScreen = false) => {
        stopPolling();
        const controller = new AbortController();
        poller.current = controller;
        if (!keepScreen) setCheckout({ step: 'waiting', orderNo });
        try {
            const before = baseline.current ?? { plan: '', renewalDate: null };
            const ok = await waitForActivation(before, planId, { signal: controller.signal, orderNo });
            if (controller.signal.aborted) return;
            setCheckout(ok ? { step: 'done' } : { step: 'timeout', orderNo });
            if (ok) {
                message.success('会员已开通');
                void refreshMembership();
            }
        } catch (error) {
            if (controller.signal.aborted) return;
            setCheckout({ step: 'error', message: safeErrorText(error, '查询支付结果失败') });
        }
    }, [refreshMembership]);

    const handlePurchase = async (id: string) => {
        const plan = displayedPlans.find((item) => item.id === id);
        if (!plan || plan.disabled) return;
        const card = planCardState({
            planId: plan.id,
            snapshot: membership,
            quote: upgradeQuotes[plan.id],
            yearly: isYearly,
            custom: plan.custom,
            quotaUnconfirmed: plan.quotaStatus === 'unconfirmed' || (plan.quotaStatus == null && plan.id === 'enterprise'),
        });
        if (card.disabled) return;
        if (plan.custom) {
            message.info('这个套餐不能在线开通');
            return;
        }
        setLoadingPlan(id);
        try {
            // 未登录先看本站会话探针。没有 cookie 时不去打 /auth/profile，避免公开页出现 401。
            if (!(await readSignedIn())) {
                goLogin(id);
                return;
            }
            const user = await fetchCurrentUser();
            if (!user) {
                goLogin(id);
                return;
            }
            baseline.current = await fetchSubscriptionSnapshot().catch(() => null);
            idempotencyKey.current = newIdempotencyKey();
            setCheckout({ step: 'choose' });
            const quote = upgradeQuotes[plan.id];
            const latest = baseline.current ?? membership;
            const nextCard = planCardState({
                planId: plan.id,
                snapshot: latest,
                quote,
                yearly: isYearly,
                custom: plan.custom,
                quotaUnconfirmed: plan.quotaStatus === 'unconfirmed' || (plan.quotaStatus == null && plan.id === 'enterprise'),
            });
            if (nextCard.disabled) return;
            setCheckoutPlan({
                id: plan.id,
                name: plan.name,
                price: nextCard.upgrading ? quote!.payableAmount : (plan.price ?? null),
                quote: nextCard.upgrading ? quote : undefined,
                renewing: nextCard.renewing,
                renewalDate: latest?.renewalDate ?? null,
            });
        } finally {
            setLoadingPlan(null);
        }
    };

    const confirmPayment = async () => {
        if (!checkoutPlan) return;
        setCheckout({ step: 'creating' });
        try {
            const order = await createCheckoutOrder(
                {
                    planId: checkoutPlan.id,
                    billingCycle: isYearly ? 'yearly' : 'monthly',
                    paymentMethod: payMethod,
                    payScene: payMethod === 'alipay' ? detectAlipayPayScene() : undefined,
                },
                idempotencyKey.current,
            );
            const action = checkoutAction(order);
            if (action.kind === 'redirect') {
                setCheckout({ step: 'redirecting', orderNo: order.orderNo });
                savePendingCheckout({ planId: checkoutPlan.id, orderNo: order.orderNo, before: baseline.current });
                window.location.href = action.url;
                return;
            }
            if (action.kind === 'duplicate') {
                void startWaiting(checkoutPlan.id, order.orderNo);
                return;
            }
            // 二维码一直显示，后台轮询到账后再切到「已开通」
            setCheckout({ step: 'qrcode', orderNo: order.orderNo, amount: order.amount, value: action.value });
            void startWaiting(checkoutPlan.id, order.orderNo, true);
        } catch (error) {
            if (error instanceof PaymentError && error.status === 401) {
                goLogin(checkoutPlan.id);
                return;
            }
            setCheckout({ step: 'error', message: safeErrorText(error, '下单失败，请稍后重试') });
        }
    };

    const closeCheckout = () => {
        stopPolling();
        setCheckoutPlan(null);
        setCheckout({ step: 'choose' });
    };

    // 登录后回到 /pricing?plan=xxx：直接打开该套餐的付款窗口。
    // 支付宝付款后回到 ALIPAY_RETURN_URL（/pricing?out_trade_no=…）：等后端收到签名通知。
    const resumed = useRef(false);
    useEffect(() => {
        if (resumed.current || !plansLoaded) return;
        resumed.current = true;
        void (async () => {
            const signedIn = await readSignedIn();
            if (isAlipayReturn(searchParams)) {
                const pending = takePendingCheckout();
                const orderNo = searchParams.get('out_trade_no') || undefined;
                const plan = pending ? displayedPlans.find((item) => item.id === pending.planId) : undefined;
                setCheckoutPlan({ id: pending?.planId ?? '', name: plan?.name ?? '会员', price: null });
                if (!signedIn || !pending || (pending.orderNo && orderNo && pending.orderNo !== orderNo)) {
                    // 未登录、换了浏览器或会话：不轮询需要登录的订阅接口
                    setCheckout({ step: 'timeout', orderNo });
                    return;
                }
                baseline.current = pending.before ?? { plan: '', renewalDate: null };
                void startWaiting(pending.planId, orderNo);
                return;
            }
            const wanted = searchParams.get('plan');
            if (!wanted) return;
            if (!signedIn) {
                goLogin(wanted);
                return;
            }
            void handlePurchase(wanted);
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [plansLoaded]);

    return (
        <div className="min-h-screen pb-24 relative overflow-hidden">
            {/* Dynamic Background */}
            <div className="absolute top-0 left-0 w-full h-[600px] bg-gradient-to-b from-indigo-50/50 to-transparent dark:from-indigo-950/20 pointer-events-none -z-10" />
            <div className="absolute top-[-200px] right-[-200px] w-[600px] h-[600px] bg-purple-500/10 rounded-full blur-[100px] pointer-events-none -z-10" />
            <div className="absolute top-[100px] left-[-200px] w-[500px] h-[500px] bg-blue-500/10 rounded-full blur-[100px] pointer-events-none -z-10" />

            <div className="max-w-7xl mx-auto px-4 pt-20">
                {/* Hero Section */}
                <div className="text-center mb-20">
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-sm mb-6">
                            <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                            </span>
                            <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300 tracking-wider">会员方案</span>
                        </div>
                        <h1 className="text-5xl md:text-7xl font-black tracking-tight mb-8 text-zinc-900 dark:text-white">
                            选择适合你的<br className="md:hidden" />
                            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600">创作方案</span>
                        </h1>
                        <p className="text-xl text-zinc-500 dark:text-zinc-400 font-medium max-w-2xl mx-auto leading-relaxed">
                            根据账号数量、发布频次和团队规模，选择适合你的会员方案。<br className="hidden md:block" />
                            各项额度独立计算，付款前请确认价格、有效期和服务范围。
                        </p>
                    </motion.div>
                </div>

                <div className="flex justify-center mb-10">
                    <Radio.Group
                        value={isYearly ? 'yearly' : 'monthly'}
                        onChange={(e) => setIsYearly(e.target.value === 'yearly')}
                        optionType="button"
                        buttonStyle="solid"
                        size="large"
                    >
                        <Radio.Button value="monthly">按月付费</Radio.Button>
                        <Radio.Button value="yearly">按年付费</Radio.Button>
                    </Radio.Group>
                </div>
                <p className="mb-8 text-center text-sm text-zinc-600">年付为月价 × 10，相当于送 2 个月。企业定制版 ¥29,990/年起，联系顾问。专业版每月包含 30 创作点；AI 短视频按创作点计费，最长 20 秒。</p>

                {/* Plans Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch mb-4">
                    {plansFailed && (
                        <div className="col-span-full rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row items-center justify-center gap-4 text-amber-800">
                            <span>价格信息加载失败，请稍后重试。当前展示经校验的会员权益注册表，支付前会再次确认实时价格。</span>
                            <Button onClick={handleRetry} loading={retrying} className="shrink-0 cn-cjk-pair">
                                重试
                            </Button>
                        </div>
                    )}
                    {displayedPlans.map((plan) => {
                        const enterprise = plan.id === 'enterprise';
                        const quote = upgradeQuotes[plan.id];
                        const card = planCardState({
                            planId: plan.id,
                            snapshot: membership,
                            quote,
                            yearly: isYearly,
                            custom: plan.custom,
                            quotaUnconfirmed: plan.quotaStatus === 'unconfirmed' || (plan.quotaStatus == null && plan.id === 'enterprise'),
                        });
                        const upgrading = card.upgrading;
                        const shown = enterprise ? plan.priceYearlyCny : (upgrading ? quote.payableAmount : plan.price);
                        return (
                        <motion.div
                            key={plan.id}
                            whileHover={{ y: -8 }}
                            className={clsx(
                                "relative rounded-[2.5rem] p-8 h-full flex flex-col transition-all duration-300",
                                plan.highlight
                                    ? "bg-white dark:bg-zinc-900 border-2 border-indigo-500 shadow-2xl shadow-indigo-500/10 z-10"
                                    : "bg-white/50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 backdrop-blur-sm hover:bg-white dark:hover:bg-zinc-900"
                            )}
                        >
                            {plan.badge && (
                                <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider shadow-lg">
                                    {plan.badge}
                                </div>
                            )}
                            {card.badge && (
                                <div className="mb-4 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700" data-testid="current-plan-badge">
                                    {card.badge}
                                </div>
                            )}

                            <div className="mb-8">
                                <div className={clsx("w-14 h-14 rounded-2xl flex items-center justify-center text-2xl mb-6", plan.highlight ? "bg-indigo-50 text-indigo-600" : "bg-zinc-100 text-zinc-500")}>
                                    {plan.icon}
                                </div>
                                <h3 className="text-2xl font-black mb-2">{plan.name}</h3>
                                <p className="text-zinc-700 text-sm font-medium h-10">{plan.description}</p>
                            </div>

                            <div className="mb-8 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/50">
                                <div className="flex items-baseline gap-1">
                                    <span className="text-4xl font-black tracking-tight">{shown == null ? '按需报价' : upgrading ? `¥${formatCny(shown)}` : `¥${shown.toLocaleString('zh-CN')}`}</span>
                                    <span className="text-zinc-700 font-medium">{enterprise ? '/年起' : (isYearly ? '/年' : '/月')}</span>
                                </div>
                                {upgrading && quote && (
                                    <div className="mt-2 space-y-1 text-xs font-medium text-indigo-700" data-testid="upgrade-credit">
                                        <div>升级补差价，原价 ¥{formatCny(quote.originalAmount)}</div>
                                        <div>已抵扣当前套餐剩余 ¥{formatCny(quote.creditAmount)}</div>
                                        {quote.remainingDays > 0 && <div>当前套餐还剩 {quote.remainingDays} 天</div>}
                                    </div>
                                )}
                                {plan.credits && (
                                    <div className="mt-2 text-xs font-bold text-indigo-600 flex items-center gap-1">
                                        <GiftFilled aria-hidden /> 包含 {plan.credits}
                                    </div>
                                )}
                            </div>

                            <ul className="space-y-4 mb-4 flex-1">
                                {plan.features.filter((f) => !isComingSoonFeature(typedRegistry, f)).map((f, i) => (
                                    <li key={i} className="flex items-start gap-3 text-sm font-medium text-zinc-600 dark:text-zinc-300">
                                        <CheckCircleFilled aria-hidden className={clsx("mt-0.5", plan.highlight ? "text-indigo-500" : "text-zinc-300")} />
                                        <span>{f}</span>
                                    </li>
                                ))}
                            </ul>
                            {plan.quotaNote && (
                                <p className="mb-4 text-xs leading-5 text-amber-800" data-testid="quota-note">{plan.quotaNote}</p>
                            )}
                            {plan.features.some((f) => isComingSoonFeature(typedRegistry, f)) && (
                                <p className="mb-8 text-xs leading-5 text-amber-700">路线图（即将上线）：{plan.features.filter((f) => isComingSoonFeature(typedRegistry, f)).join('、')}</p>
                            )}

                            <Button
                                type="primary"
                                block
                                size="large"
                                onClick={() => handlePurchase(plan.id)}
                                loading={loadingPlan === plan.id}
                                disabled={plan.disabled || card.disabled}
                                className={clsx(
                                    "h-14 rounded-xl font-bold text-base border-none",
                                    plan.highlight
                                        ? "bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-white dark:text-black dark:hover:bg-zinc-200 shadow-xl shadow-indigo-500/10"
                                        : "bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
                                )}
                            >
                                {loadingPlan === plan.id ? '处理中...' : card.buttonText}
                            </Button>
                        </motion.div>
                        );
                    })}

                </div>
                <p className="mb-4 text-xs text-zinc-700">不登录也可以看价格。套餐到期的当时起，账号数、每月发布条数、生成额度和存储按免费版额度。设置页和订阅接口使用同一组数字，不会一边显示付费额度、一边按免费额度拦截。</p>
                <p className="mb-6 text-xs text-zinc-700">每张卡底部列出尚未开通的卖点，并标成「即将上线」。数字人口播仍未开通。短视频已可按创作点生成，价格不变。</p>
                <section className="mb-20 rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-700" data-testid="creation-point-packs">
                    <h2 className="text-base font-black text-zinc-900">创作点增购</h2>
                    <p className="mt-1">¥30 / 150 点，¥98 / 550 点，¥298 / 1,800 点。这里只展示档位。购买仍走现有的模拟支付，不会新增真实扣款。</p>
                    <p className="mt-2">团队版可增购席位，¥49/人/月。企业定制版不能在本页开通。</p>
                </section>

                <Modal
                    open={checkoutPlan !== null}
                    onCancel={closeCheckout}
                    footer={null}
                    title={checkoutPlan ? checkoutModalTitle(checkoutPlan.name, { upgrading: Boolean(checkoutPlan.quote?.isUpgrade), renewing: Boolean(checkoutPlan.renewing) }) : ''}
                    destroyOnHidden
                >
                    {checkout.step === 'choose' || checkout.step === 'creating' ? (
                        <div className="space-y-5">
                            {checkoutPlan?.quote?.isUpgrade ? (
                                <div className="space-y-2">
                                    <p className="text-zinc-600">{upgradePriceCopy(checkoutPlan.quote)}</p>
                                    <p className="text-2xl font-black">本次实付 ¥{formatCny(checkoutPlan.quote.payableAmount)}</p>
                                    <p className="text-xs text-zinc-500">付款成功后立即开通新套餐，有效期从今天起算一个完整{isYearly ? '年' : '月'}。应付金额以订单为准。</p>
                                </div>
                            ) : checkoutPlan?.renewing ? (
                                <div className="space-y-2">
                                    <p className="text-zinc-600">应付金额以订单为准：<span className="text-2xl font-black">¥{checkoutPlan.price}</span> / {isYearly ? '年（月价 × 10，送 2 个月）' : '月'}</p>
                                    <p className="text-xs text-zinc-500">
                                        这是续费，不是重复购买同一时段。付款成功后，有效期会从当前到期日{formatExpiryDate(checkoutPlan.renewalDate) ? `（${formatExpiryDate(checkoutPlan.renewalDate)}）` : ''}往后顺延{isYearly ? ' 1 年' : ' 1 个月'}。
                                    </p>
                                </div>
                            ) : checkoutPlan?.price != null && (
                                <p className="text-zinc-600">应付金额以订单为准：<span className="text-2xl font-black">¥{checkoutPlan.price}</span> / {isYearly ? '年（月价 × 10，送 2 个月）' : '月'}</p>
                            )}
                            <Radio.Group value={payMethod} onChange={(e) => setPayMethod(e.target.value)} disabled={checkout.step === 'creating'}>
                                {payChannels?.wechat !== false && <Radio.Button value="wechat">微信支付</Radio.Button>}
                                {payChannels?.alipay !== false && <Radio.Button value="alipay">支付宝</Radio.Button>}
                            </Radio.Group>
                            <p className="text-xs text-zinc-500">
                                {payChannels
                                    ? [
                                        payChannels.wechat ? '微信支付已开通' : '微信支付尚未开通',
                                        payChannels.alipay ? '支付宝已开通' : (payChannels.alipayNotice || '支付宝尚未开通'),
                                      ].join('。') + '。未开通的通道不会发起扣款，也不会假装已支付。'
                                    : '正在确认可用的支付方式…'}
                            </p>
                            {payChannels && !payChannels.wechat && !payChannels.alipay && (
                                <Alert type="warning" showIcon message="当前没有已开通的在线支付通道" description={payChannels.notice || '支付商户资料尚未配置，当前不能真实扣款。'} />
                            )}
                            {checkoutPlan?.quote ? (
                                <p className="text-xs text-zinc-600">原价 ¥{formatCny(checkoutPlan.quote.originalAmount)} − 剩余时长抵扣 ¥{formatCny(checkoutPlan.quote.creditAmount)} = 实付 ¥{formatCny(checkoutPlan.quote.payableAmount)}</p>
                            ) : null}
                            <p className="text-xs text-zinc-400">
                                只有工作区所有者或管理员可以购买。付款成功后由支付平台通知服务端开通，通常几秒内到账。
                            </p>
                            <Button
                                type="primary"
                                block
                                size="large"
                                loading={checkout.step === 'creating'}
                                disabled={!payChannels || (payMethod === 'wechat' && !payChannels.wechat) || (payMethod === 'alipay' && !payChannels.alipay) || (!payChannels.wechat && !payChannels.alipay)}
                                onClick={confirmPayment}
                            >
                                确认并支付
                            </Button>
                        </div>
                    ) : checkout.step === 'qrcode' ? (
                        <div className="flex flex-col items-center gap-4">
                            <QRCode value={checkout.value} size={200} />
                            <p className="text-zinc-600">请用微信扫码支付{checkout.amount != null ? ` ¥${formatCny(checkout.amount)}` : ''}</p>
                            <p className="text-xs text-zinc-400">订单号 {checkout.orderNo} · 支付完成后本窗口会自动更新</p>
                        </div>
                    ) : checkout.step === 'redirecting' ? (
                        <div className="space-y-2">
                            <p className="text-zinc-600">正在前往支付宝收银台…</p>
                            <p className="text-xs text-zinc-400">付款完成后会回到本页，并自动核对会员是否到账。</p>
                        </div>
                    ) : checkout.step === 'waiting' ? (
                        <div className="space-y-2">
                            <p className="text-zinc-600">正在确认支付结果，请稍候…</p>
                            <p className="text-xs text-zinc-400">支付平台通知到达后会立即开通会员。如已付款，可稍后点重新核对。</p>
                            {checkout.orderNo && <p className="text-xs text-zinc-400">订单号 {checkout.orderNo}</p>}
                        </div>
                    ) : checkout.step === 'done' ? (
                        <div className="space-y-4">
                            <Alert type="success" showIcon message="会员已开通" />
                            <Button block onClick={() => { closeCheckout(); router.push('/dashboard'); }}>开始使用</Button>
                        </div>
                    ) : checkout.step === 'timeout' ? (
                        <div className="space-y-4"><Alert
                            type="warning"
                            showIcon
                            message="暂未收到支付结果"
                            description={`如果已经付款，权益会在支付平台通知到达后自动开通，请稍后刷新本页。${checkout.orderNo ? `如有疑问请提供订单号 ${checkout.orderNo}。` : ''}`}
                        />
                        {checkout.orderNo && <Button block loading={rechecking} onClick={() => void recheckPayment(checkout.orderNo!)}>我已付款，重新核对</Button>}
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <Alert type="error" showIcon message="未能下单" description={checkout.message} />
                            <Button block onClick={() => { idempotencyKey.current = newIdempotencyKey(); setCheckout({ step: 'choose' }); }}>重新选择</Button>
                        </div>
                    )}
                </Modal>

                {/* FAQ Section */}
                <div className="max-w-4xl mx-auto mb-20">
                    <h2 className="text-2xl font-black text-center mb-12">常见问题</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-10">
                        {[
                            { q: '会员所有功能都不限量吗？', a: '不是。账号、发布和生成等额度分别计算，以所选套餐的各项说明为准。' },
                            { q: '需要发票怎么办？', a: '已支付订单可在账单或设置页的套餐与用量中自助提交数电发票申请。填写抬头、税号与接收邮箱后，由财务开具并发送到该邮箱。退款或未支付订单不能申请。' },
                            { q: '任务失败或扣费异常怎么办？', a: '请保留任务编号和订单号，核对账户记录并联系支持人员处理。退款结果以实际账单为准。' },
                            { q: '套餐变更何时生效？', a: '升级到更高档套餐时，会按当前套餐剩余时长自动抵扣，只需补差价。付款成功后立即按新套餐开通，有效期从当天起算一个完整周期。同档续费按原价，到期日从当前到期日往后延。请在确认订单前核对生效时间、有效期和应付金额。' }
                        ].map((item, i) => (
                            <div key={i}>
                                <h4 className="font-bold text-lg mb-2 flex items-center gap-2">
                                    <span className="text-indigo-500">问</span> {item.q}
                                </h4>
                                <p className="text-zinc-700 text-sm leading-relaxed">{item.a}</p>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Trust Footer */}
                <div className="text-center pb-8 border-t border-zinc-100 dark:border-zinc-800 pt-8">
                    <div className="inline-flex items-center gap-2 text-zinc-800 text-xs font-bold uppercase tracking-wider">
                        <SafetyCertificateOutlined aria-hidden className="text-emerald-500 text-lg" />
                        <span>付款前请核对订单信息与服务条款</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function PricingPage() {
    return (
        <React.Suspense fallback={<div className="p-20 text-center text-zinc-400">正在加载价格信息…</div>}>
            <PricingContent />
        </React.Suspense>
    );
}
