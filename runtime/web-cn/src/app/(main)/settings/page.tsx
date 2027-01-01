'use client';

import React, { useState, useEffect } from 'react';
import {
    Card,
    Tabs,
    Form,
    Input,
    Button,
    Avatar,
    Space,
    Tag,
    Select,
    Divider,
    Switch,
    List,
    InputNumber,
    Row,
    Col,
    Typography,
    Progress,
    Modal,
    Checkbox,
    Alert,
} from 'antd';
import { message } from '@/lib/antd-app';
import Link from 'next/link';
import {
    UserOutlined,
    TeamOutlined,
    SafetyOutlined,
    CreditCardOutlined,
    BellOutlined,
    GlobalOutlined,
    SaveOutlined,
    CalendarOutlined,
    ClockCircleOutlined,
    ThunderboltOutlined,
    DownloadOutlined,
    DeleteOutlined,
} from '@ant-design/icons';
import { useAppStore } from '@/store/appStore';
import {
    AccountError,
    deleteMyAccount,
    fetchMyDataExport,
    savePreferences,
    saveProfile,
} from '@/lib/account-service';
import { logout } from '@/lib/session';
import { apiClient } from '@/lib/api-client';
import { describePlan, type PlanView } from '@/lib/page-data';
import { passwordVisibilityIcon } from '@/components/a11y/password-icon';
import { SettingsTabBar } from '@/components/a11y/settings-tab-bar';
import { tabLabel } from '@/components/a11y/tab-label';
import { PhoneBinding } from '@/components/auth/PhoneBinding';
import { NO_AUTO_RENEW_NOTE } from '@/lib/filing-slot';
import { isWorkspaceAdmin } from '@/lib/catalog-review';
import { WechatAccountPanel } from '@/components/wechat/WechatAccountPanel';
import { InvoicePanel } from '@/components/billing/InvoicePanel';

// antd 错误色 #ff4d4f 在白底上是 3.26:1。#cf1322 是 5.57:1。
const dangerTextColor = '#cf1322';

const { Option } = Select;
const { Text, Title, Paragraph } = Typography;

function NotifySwitches() {
    const [text, setText] = React.useState('待配置');
    const [off, setOff] = React.useState(false);
    const run = (kind: 'weekly' | 'approval') => {
        void apiClient.post('/team/notifications/dispatch', { kind, optedOut: off }).then((res: any) => setText(res?.notice || (res?.sent ? '已记录' : '待配置'))).catch(() => setText('待配置'));
    };
    return (
        <div style={{ marginTop: 12 }}>
            <p>站外通知：{text}。退订后不再发送周报和审批提醒。</p>
            <Space>
                <Switch checked={off} onChange={setOff} aria-label="退订站外通知" />
                <span>退订</span>
                <Button onClick={() => run('weekly')}>周报</Button>
                <Button onClick={() => run('approval')}>审批提醒</Button>
            </Space>
        </div>
    );
}

export default function SettingsPage() {
    const { user, tenant, setUser } = useAppStore();
    const [loading, setLoading] = useState(false);
    const [planView, setPlanView] = useState<PlanView | null>(null);
    const [settingsTab, setSettingsTab] = useState('profile');
    const [profileForm] = Form.useForm();
    const [tenantForm] = Form.useForm();
    const [scheduleForm] = Form.useForm();

    const platformsList = [
        { key: 'xhs', name: '小红书' },
        { key: 'douyin', name: '抖音' },
        { key: 'channels', name: '视频号' },
        { key: 'wechat', name: '公众号' },
        { key: 'bilibili', name: 'B站' },
        { key: 'weibo', name: '微博' },
        { key: 'zhihu', name: '知乎' },
        { key: 'toutiao', name: '今日头条' },
        { key: 'kuaishou', name: '快手' },
        { key: 'baijiahao', name: '百家号' },
    ];

    useEffect(() => {
        if (user) {
            profileForm.setFieldsValue({
                name: user.name,
                email: user.email,
            });
        }
        if (tenant) {
            tenantForm.setFieldsValue({
                tenantName: tenant.name,
                plan: planView?.name?.includes('体验') ? 'pro' : tenant.plan,
            });
        }
    }, [user, tenant, profileForm, tenantForm, planView]);

    // 套餐与用量：来自后端的工作区限额与用量（原来是写死的 2/5、450/1000 与 2024 年账单日）
    useEffect(() => {
        let cancelled = false;
        Promise.all([
            apiClient.get<any>('/users/me'),
            apiClient.get<any>('/billing/subscription').catch(() => null),
        ])
            .then(([res, sub]) => { if (!cancelled) setPlanView(describePlan(res?.user?.tenant, sub?.data ?? sub)); })
            .catch(() => { if (!cancelled) setPlanView(null); });
        return () => { cancelled = true; };
    }, []);

    const errorText = (error: unknown, fallback: string) =>
        error instanceof AccountError ? error.message : fallback;

    // 原来这里 await 一个 1 秒的定时器就提示「已更新」——什么都没保存。
    const handleUpdateProfile = async (values: any) => {
        setLoading(true);
        try {
            await saveProfile(String(values.name ?? '').trim());
            message.success('个人资料已更新');
        } catch (error) {
            message.error(errorText(error, '更新失败，请稍后重试'));
        } finally {
            setLoading(false);
        }
    };

    const handleUpdateSchedule = async (values: any) => {
        setLoading(true);
        try {
            await savePreferences({ schedule: values });
            message.success('创作频率与计划偏好已保存');
        } catch (error) {
            message.error(errorText(error, '保存失败，请稍后重试'));
        } finally {
            setLoading(false);
        }
    };

    const [notify, setNotify] = useState<Record<string, boolean>>({
        publish: true, team: true, drift: true, system: false,
    });
    const toggleNotify = async (key: string, on: boolean) => {
        const previous = notify;
        setNotify({ ...notify, [key]: on });
        try {
            await savePreferences({ notifications: { ...notify, [key]: on } });
        } catch (error) {
            setNotify(previous);
            message.error(errorText(error, '保存失败，请稍后重试'));
        }
    };

    // ── 账号与数据 ──
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);
    const handleExport = async () => {
        setExporting(true);
        setExportError(null);
        try {
            const { filename, text } = await fetchMyDataExport();
            const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            URL.revokeObjectURL(url);
            message.success('已导出，文件里不含密码与平台授权凭据');
        } catch (error) {
            // 提示条在部分环境下看不见（与登录页相同）。失败原因留在卡片上。
            const text = errorText(error, '导出失败，请稍后重试');
            setExportError(text);
            try { message.error(text); } catch { /* 页面上的提示已经写明原因 */ }
        } finally {
            setExporting(false);
        }
    };

    const [deleteOpen, setDeleteOpen] = useState(false);
    const [understood, setUnderstood] = useState(false);
    const [deletePassword, setDeletePassword] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const openDelete = () => {
        setUnderstood(false);
        setDeletePassword('');
        setDeleteError(null);
        setDeleteOpen(true);
    };
    const handleDelete = async () => {
        setDeleting(true);
        setDeleteError(null);
        try {
            await deleteMyAccount(deletePassword || undefined);
        } catch (error) {
            // 密码错误 / 工作区还有成员 / 服务不可用：留在弹窗里说清楚，保持登录，数据没有改动
            setDeleteError(errorText(error, '注销未完成，你的数据没有任何改动，请稍后重试'));
            setDeleting(false);
            return;
        }
        // 账号已注销：清 cookie 并回到登录页
        await logout();
        useAppStore.setState({ user: null, tenant: null });
    };

    const tabItems = [
        {
            key: 'profile',
            label: tabLabel(<UserOutlined aria-hidden />, '个人资料'),
            children: (
                <div style={{ maxWidth: 600, padding: '24px 0' }}>
                    <Card bordered={false}>
                        <div style={{ marginBottom: 24, textAlign: 'center' }}>
                            <Avatar size={100} src={user?.avatar_url} icon={<UserOutlined aria-hidden />} />
                            <div style={{ marginTop: 16 }}>
                                <Button size="small" disabled title="头像上传暂未开放">更换头像</Button>
                            </div>
                        </div>
                        <Form form={profileForm} layout="vertical" onFinish={handleUpdateProfile}>
                            <Form.Item label="姓名" name="name" rules={[{ required: true }]}>
                                <Input prefix={<UserOutlined aria-hidden />} />
                            </Form.Item>
                            {user?.email ? (
                                <Form.Item label="电子邮箱" name="email">
                                    <Input prefix={<UserOutlined aria-hidden />} disabled />
                                </Form.Item>
                            ) : null}
                            <Form.Item>
                                <Button type="primary" htmlType="submit" loading={loading} icon={<SaveOutlined aria-hidden />}>
                                    保存修改
                                </Button>
                            </Form.Item>
                        </Form>
                    </Card>
                    <Card bordered={false} title="公众号授权" style={{ marginTop: 16 }}>
                        <WechatAccountPanel />
                    </Card>
                    <Card bordered={false} title="手机号与实名" style={{ marginTop: 16 }}>
                        <PhoneBinding
                            phone={user?.phone}
                            phoneVerified={user?.phone_verified}
                            realNameVerified={user?.real_name_verified}
                            onBound={(maskedPhone) => user && setUser({ ...user, phone: maskedPhone, phone_verified: true })}
                        />
                    </Card>
                </div>
            ),
        },
        {
            key: 'schedule',
            label: tabLabel(<CalendarOutlined aria-hidden />, '创作计划偏好'),
            children: (
                <div style={{ padding: '24px 0' }}>
                    <Card
                        bordered={false}
                        title={<Space><ThunderboltOutlined aria-hidden style={{ color: '#4338ca' }} /> AI 内容连贯性与频率设置</Space>}
                    >
                        <Paragraph style={{ color: '#64748b', marginBottom: 24 }}>
                            设置不同社交媒体的内容分发逻辑，确保内容的前后呼应与节奏感。
                        </Paragraph>
                        <Form
                            form={scheduleForm}
                            layout="vertical"
                            onFinish={handleUpdateSchedule}
                            initialValues={{
                                global_logic: 'progressive',
                                sync_enabled: true,
                            }}
                        >
                            <Row gutter={[16, 16]}>
                                <Col xs={24} lg={12} style={{ maxHeight: 600, overflowY: 'auto' }}>
                                    <Title level={5}>平台发帖频率设置</Title>
                                    <Divider style={{ margin: '12px 0' }} />

                                    {platformsList.map(p => (
                                        <Form.Item key={p.key} label={`${p.name}发帖频率`} style={{ marginBottom: 16 }}>
                                            <Space>
                                                <Form.Item name={`${p.key}_freq`} noStyle>
                                                    <Select style={{ width: 100 }}>
                                                        <Option value="daily">每天</Option>
                                                        <Option value="weekly">每周</Option>
                                                        <Option value="monthly">每月</Option>
                                                    </Select>
                                                </Form.Item>
                                                <Form.Item name={`${p.key}_count`} noStyle>
                                                    <InputNumber min={1} max={10} />
                                                </Form.Item>
                                                <Text>次</Text>
                                            </Space>
                                        </Form.Item>
                                    ))}
                                </Col>

                                <Col xs={24} lg={12}>
                                    <Title level={5}>内容逻辑与连贯性</Title>
                                    <Divider style={{ margin: '12px 0' }} />

                                    <Form.Item label="内容编排逻辑" name="global_logic" tooltip="AI 将根据此逻辑生成前后呼应的内容系列">
                                        <Select style={{ width: '100%' }}>
                                            <Option value="progressive">循序渐进 (由浅入深讲解主题)</Option>
                                            <Option value="series">专题系列 (围绕一个核心分解为多个点)</Option>
                                            <Option value="hook_loop">钩子循环 (每篇结尾为下一篇预热)</Option>
                                            <Option value="random">独立发布 (各篇内容相互独立)</Option>
                                        </Select>
                                    </Form.Item>

                                    <Form.Item label="启用跨平台协同" name="sync_enabled" valuePropName="checked">
                                        <Switch defaultChecked />
                                        <Text style={{ marginLeft: 8, fontSize: 13, color: '#64748b' }}>
                                            在不同平台发布相互补充的内容（如：公众号发长文，抖音发精华视频）
                                        </Text>
                                    </Form.Item>

                                    <Form.Item label="年度主题规划" name="meta_plan">
                                        <Input.TextArea
                                            rows={4}
                                            placeholder="在此输入您的年度内容目标，AI 将以此为核心规划季、月度内容..."
                                        />
                                    </Form.Item>
                                </Col>
                            </Row>

                            <Divider />
                            <Form.Item>
                                <Button type="primary" htmlType="submit" loading={loading} icon={<SaveOutlined aria-hidden />}>
                                    保存计划偏好
                                </Button>
                            </Form.Item>
                        </Form>
                    </Card>
                </div>
            ),
        },
        {
            key: 'tenant',
            label: tabLabel(<TeamOutlined aria-hidden />, '团队设置'),
            children: (
                <div style={{ maxWidth: 600, padding: '24px 0' }}>
                    <Card bordered={false}>
                        <Form form={tenantForm} layout="vertical">
                            <Form.Item label="团队名称" name="tenantName" rules={[{ required: true }]}>
                                <Input prefix={<TeamOutlined aria-hidden />} disabled />
                            </Form.Item>
                            <Form.Item label="当前版本" name="plan">
                                <Select disabled>
                                    <Option value="free">免费版</Option>
                                    <Option value="creator">创作者</Option>
                                    <Option value="pro">{planView?.name === '专业版（体验中）' ? '专业版（体验中）' : '专业版'}</Option>
                                    <Option value="team">团队版</Option>
                                    <Option value="enterprise">商务版</Option>
                                </Select>
                            </Form.Item>
                            {planView?.name === '专业版（体验中）' ? <Text type="secondary">{planView.renewText}</Text> : null}
                            <Text type="secondary">团队名称暂不支持在线修改，如需变更请联系客服。</Text>
                        </Form>
                    </Card>
                </div>
            ),
        },
        {
            key: 'plan',
            label: tabLabel(<CreditCardOutlined aria-hidden />, '套餐与用量'),
            children: (
                <div style={{ padding: '24px 0' }}>
                    <Space direction="vertical" style={{ width: '100%' }} size="large">
                        <Card title="当前版本" extra={<Link href="/pricing"><Button type="primary">{planView?.renewAction ?? '升级版本'}</Button></Link>}>
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h2 style={{ margin: 0 }}>{planView?.name ?? (tenant?.plan === 'pro' ? '专业版' : tenant?.plan === 'creator' ? '创作者' : '免费版')}</h2>
                                    <p style={{ color: '#6b7280' }}>{planView ? planView.renewText : '正在读取套餐信息…'}</p>
                                </div>
                                <Tag color={planView?.statusText === '已到期' ? 'orange' : 'blue'} style={{ padding: '4px 12px', fontSize: 14 }}>{planView?.statusText ?? '使用中'}</Tag>
                            </div>
                            <Paragraph style={{ marginTop: 16, marginBottom: 0 }}>{NO_AUTO_RENEW_NOTE}</Paragraph>
                            <Link href="/accounts">撤销平台授权</Link>
                        </Card>
                        <Card title="资源使用情况">
                            {planView?.accountNotice ? <Alert type="warning" showIcon style={{ marginBottom: 12 }} message={planView.accountNotice} /> : null}
                            {planView && planView.usage.length > 0 ? (
                                <List
                                    itemLayout="horizontal"
                                    dataSource={planView.usage}
                                    renderItem={(item) => (
                                        <List.Item>
                                            <div style={{ width: '100%' }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                                    <span>{item.title}</span>
                                                    <span>{item.text ?? `${item.current} / ${item.limit} ${item.unit}`}</span>
                                                </div>
                                                <Progress percent={Math.min(100, (item.current / item.limit) * 100)} showInfo={false} strokeColor="#6366f1" />
                                            </div>
                                        </List.Item>
                                    )}
                                />
                            ) : (
                                <Text type="secondary">{planView ? '暂无用量数据' : '正在读取用量…'}</Text>
                            )}
                            <Paragraph style={{ marginTop: 12, marginBottom: 0, color: '#64748b' }}>额度按北京时间自然月计算，每月 1 日恢复。</Paragraph>
                        </Card>
                        {settingsTab === 'plan' ? <InvoicePanel /> : null}
                    </Space>
                </div>
            ),
        },
        {
            key: 'notifications',
            label: tabLabel(<BellOutlined aria-hidden />, '通知设置'),
            children: (
                <div style={{ padding: '24px 0' }}>
                    <Card bordered={false}>
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginBottom: 16 }}
                            message="通知发送渠道暂未开通"
                            description="下面的开关会保存您的偏好，渠道开通后按偏好发送；目前不会收到站内信、短信或邮件通知。"
                        />
                        <List
                            itemLayout="horizontal"
                            dataSource={[
                                { key: 'publish', title: '发布状态通知', desc: '当内容发布成功或失败时发送通知' },
                                { key: 'team', title: '团队动态', desc: '当有新成员加入或被移除时提醒' },
                                { key: 'drift', title: '计划偏移提醒', desc: '当内容生成不符合预设频率时发送提醒' },
                                { key: 'system', title: '系统更新', desc: '重要版本更新和功能上线提醒' },
                            ]}
                            renderItem={(item) => (
                                <List.Item actions={[<Switch key="enabled" checked={!!notify[item.key]} onChange={(on) => toggleNotify(item.key, on)} />]}>
                                    <List.Item.Meta title={item.title} description={item.desc} />
                                </List.Item>
                            )}
                        />
                    </Card>
                </div>
            ),
        },
        {
            key: 'data',
            label: tabLabel(<SafetyOutlined aria-hidden />, '账号与数据'),
            children: (
                <div style={{ maxWidth: 720, padding: '24px 0' }}>
                    <Card bordered={false} title="导出我的数据">
                        <Paragraph style={{ color: '#64748b' }}>
                            下载一份 JSON 文件：你的账号资料、个人数据，以及你名下工作区的内容、平台账号、素材与 AI 生成记录。
                            文件里不含密码和平台授权凭据。
                        </Paragraph>
                        {exportError ? <Alert type="error" showIcon message={exportError} style={{ marginBottom: 12 }} /> : null}
                        <Button icon={<DownloadOutlined aria-hidden />} loading={exporting} onClick={handleExport}>导出</Button>
                    </Card>
                    <Card bordered={false} title="注销账号" style={{ marginTop: 16 }}>
                        <Paragraph>注销后，以下内容会被<Text strong style={{ color: dangerTextColor }}>永久删除，无法恢复</Text>：</Paragraph>
                        <ul style={{ color: '#475569', lineHeight: 1.9 }}>
                            <li>个人资料、登录记录、通知、积分与成长记录</li>
                            <li>如果你是工作区里唯一的成员：工作区的全部内容、平台账号及其授权、素材、AI 生成记录和 API 密钥</li>
                        </ul>
                        <Paragraph>依法保留（不再与可识别的个人关联）：</Paragraph>
                        <ul style={{ color: '#475569', lineHeight: 1.9 }}>
                            <li>订单、订阅与支付记录（交易凭证，保存不少于三年）</li>
                            <li>操作日志（保存不少于六个月）</li>
                        </ul>
                        <Paragraph type="secondary">
                            如果工作区里还有其他成员，所有者需要先转让所有权或移除成员，才能注销。
                        </Paragraph>
                        <Button
                            danger
                            icon={<DeleteOutlined aria-hidden />}
                            onClick={openDelete}
                            style={{ color: dangerTextColor, borderColor: dangerTextColor }}
                        >
                            注销账号
                        </Button>
                    </Card>
                    <Modal
                        title="确认注销账号"
                        open={deleteOpen}
                        onCancel={() => !deleting && setDeleteOpen(false)}
                        okText="确认注销"
                        okButtonProps={{ danger: true, disabled: !understood, loading: deleting }}
                        cancelText="先不注销"
                        onOk={handleDelete}
                        maskClosable={false}
                    >
                        <Space direction="vertical" style={{ width: '100%' }} size={12}>
                            <Alert type="warning" showIcon message="此操作不可撤销" />
                            <Input.Password
                                iconRender={passwordVisibilityIcon}
                                placeholder="请输入当前登录密码"
                                value={deletePassword}
                                onChange={(e) => setDeletePassword(e.target.value)}
                                autoComplete="current-password"
                            />
                            <Checkbox checked={understood} onChange={(e) => setUnderstood(e.target.checked)}>
                                我已了解：账号与个人数据将被永久删除
                            </Checkbox>
                            {deleteError && <Alert type="error" showIcon message={deleteError} />}
                        </Space>
                    </Modal>
                </div>
            ),
        },
    ];

    return (
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
            <div style={{ marginBottom: 24 }}>
                <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>我的</h1>
                <div className="cn-vip-card mt-4 p-5">
                    <p className="text-base font-semibold">VIP 尊享会员</p>
                    <p className="cn-vip-gold mt-1 text-xs">草稿，待主人定</p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full w-1/3 rounded-full bg-[#D4AF6A]" /></div>
                    <p className="mt-2 text-xs text-white/80">本月创作额度</p>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <Link href="/persona" className="cn-card flex items-center justify-between p-4"><span><span className="block font-semibold">品牌人设与品牌资料</span><span className="text-sm text-zinc-500">称呼、读者、语气和禁用词</span></span><span>›</span></Link>
                    {isWorkspaceAdmin(user?.role) ? (
                        <>
                            <Link href="/admin/review" className="cn-card flex items-center justify-between p-4"><span><span className="block font-semibold">技能与规则人工审核</span><span className="text-sm text-zinc-500">待审核资料不会直接上线</span></span><span>›</span></Link>
                            <Link href="/admin/invoices" className="cn-card flex items-center justify-between p-4"><span><span className="block font-semibold">开票申请管理</span><span className="text-sm text-zinc-500">查看并处理开票申请</span></span><span>›</span></Link>
                        </>
                    ) : null}
                    <Link href="/studio?onboarding=1" className="cn-card flex items-center justify-between p-4"><span><span className="block font-semibold">重新打开新手引导</span><span className="text-sm text-zinc-500">再走一遍首次使用步骤</span></span><span>›</span></Link>
                </div>
                <NotifySwitches />
            </div>

            <Card styles={{ body: { padding: '0 24px 24px' } }} style={{ borderRadius: 16 }}>
                <Tabs
                    className="settings-tabs"
                    items={tabItems}
                    activeKey={settingsTab}
                    onChange={setSettingsTab}
                    size="large"
                    renderTabBar={(props) => (
                        <SettingsTabBar
                            id={props.id}
                            activeKey={props.activeKey}
                            onTabClick={props.onTabClick}
                            panes={props.panes}
                        />
                    )}
                />
            </Card>
        </div>
    );
}
