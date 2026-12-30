'use client';

import React, { useState, useEffect } from 'react';
import { Card, Table, Button, Space, Tag, Avatar, Modal, Form, Input, Select, Tabs, List, Typography, Alert } from 'antd';
import { message, modal } from '@/lib/antd-app';
import {
    UserAddOutlined,
    UserOutlined,
    CrownOutlined,
    SafetyOutlined,
    EditOutlined,
    DeleteOutlined,
    MailOutlined,
} from '@ant-design/icons';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiErrorText } from '@/lib/api-error';
import { formatCnDate } from '@/lib/cn-display';
import { inviteRequestBody, inviteRoleError, inviteSeatFull } from '@/lib/team-invite-form';
import { copyTextOrThrow } from '@/lib/copy-text';
import { TeamOpsDashboard } from '@/components/team/TeamOpsDashboard';

const ACTIVITY_LABELS: Record<string, string> = {
    'team.member_removed': '移除了成员',
    'team.member_added': '变更了成员',
    submit: '提交了审核',
    approve: '通过了审核',
    reject: '驳回了内容',
    self_confirm: '自行确认可以发布',
    'content.annotation': '添加了批注',
    'publish.reschedule': '改了发布日期',
    'publish.placeholder': '创建了计划占位',
    'content.archive_export': '导出了合规档案',
};

function activityText(item: any): { title: string; when: string; initial: string } {
    const name = String(item?.user?.name || item?.actor_name || item?.actor || '').trim();
    const raw = String(item?.action ?? '');
    const action = ACTIVITY_LABELS[raw] || (/[一-鿿]/.test(raw) ? raw : '记录了一条操作');
    const when = `${formatCnDate(item?.created_at || item?.time, true) || '时间未知'}（北京时间）`;
    return {
        title: name ? `${name} ${action}` : action,
        when,
        initial: (name || '成').slice(0, 1),
    };
}

const { Option } = Select;
const { Text } = Typography;
const TAB_MAP: Record<string, string> = { approvals: 'activity' };

interface TeamMember {
    id: string;
    name: string;
    email: string;
    role: 'owner' | 'admin' | 'editor' | 'viewer';
    status: 'active' | 'inactive';
    avatar_url?: string;
    created_at: string;
}

function TeamContent() {
    const searchParams = useSearchParams();
    // Map 'approvals' -> 'activity' tab, others default to 'members'
    const initialTab = TAB_MAP[searchParams.get('tab') || ''] || searchParams.get('tab') || 'members';
    const [activeTab, setActiveTab] = useState(initialTab);
    const [members, setMembers] = useState<TeamMember[]>([]);
    const [loading, setLoading] = useState(false);
    const [inviteModalVisible, setInviteModalVisible] = useState(false);
    const [form] = Form.useForm();
    const [activities, setActivities] = useState<any[]>([]);
    const [activitiesLoading, setActivitiesLoading] = useState(false);
    // 区分「后端没有这个接口」与「确实没有动态」
    const [activitiesUnavailable, setActivitiesUnavailable] = useState(false);

    const fetchMembers = async () => {
        setLoading(true);
        try {
            // 路径修正：后端是 GET /api/v1/team/members（TeamController），
            // 而不是 /api/team —— 缺 api/v1 前缀且资源名不对，一直 404。
            const res = await fetch('/api/v1/team/members');
            const envelope = await res.json();
            // 响应被 TransformInterceptor 包成 { success, data, meta }
            if (envelope?.success) {
                setMembers(envelope.data ?? []);
            } else {
                message.error(apiErrorText(envelope) ?? '获取成员列表失败');
            }
        } catch (error) {
            message.error('获取成员列表失败');
        } finally {
            setLoading(false);
        }
    };

    const fetchActivities = async () => {
        setActivitiesLoading(true);
        try {
            // 批2：后端已补 GET /api/v1/team/activity（ActivityLog），真实请求；失败时区分「不可用」与「暂无动态」。
            const res = await fetch('/api/v1/team/activity');
            const envelope = await res.json();
            if (envelope?.success) { setActivities(envelope.data ?? []); setActivitiesUnavailable(false); }
            else { setActivities([]); setActivitiesUnavailable(true); }
            return;
        } catch (error) {
            console.error('Failed to fetch activities');
        } finally {
            setActivitiesLoading(false);
        }
    };

    useEffect(() => {
        fetchMembers();
        fetchActivities();
    }, []);

    useEffect(() => {
        const tabKey = searchParams.get('tab');
        const mappedTab = TAB_MAP[tabKey || ''] || tabKey || 'members';
        setActiveTab((currentTab) => mappedTab || currentTab);
    }, [searchParams]);

    const roleColors: Record<string, string> = {
        owner: 'gold',
        admin: 'red',
        editor: 'blue',
        viewer: 'default',
    };

    const roleLabels: Record<string, string> = {
        owner: '所有者',
        admin: '管理员',
        editor: '编辑',
        viewer: '查看者',
    };

    const roleIcons: Record<string, React.ReactNode> = {
        owner: <CrownOutlined aria-hidden />,
        admin: <SafetyOutlined aria-hidden />,
        editor: <EditOutlined aria-hidden />,
        viewer: <UserOutlined aria-hidden />,
    };

    const rolePermissions = {
        owner: ['全部权限'],
        admin: ['内容管理', '发布管理', '账号管理', '成员管理'],
        editor: ['内容创作', '内容编辑', '发布内容'],
        viewer: ['查看内容', '查看数据'],
    };

    const [pendingInvites, setPendingInvites] = useState<Array<{ id: string; email?: string | null; role: string; status: string; expiresAt: string }>>([]);
    const [issuedLink, setIssuedLink] = useState('');
    const [seatFull, setSeatFull] = useState(false);

    const fetchInvites = async () => {
        try {
            const res = await fetch('/api/v1/team/invites');
            const envelope = await res.json();
            const rows = envelope?.data ?? envelope;
            setPendingInvites(Array.isArray(rows) ? rows.filter((row: { status: string }) => row.status === 'pending') : []);
        } catch {
            setPendingInvites([]);
        }
    };

    useEffect(() => {
        fetchInvites();
    }, []);

    const handleInvite = async (values: any) => {
        const roleError = inviteRoleError(values?.role);
        if (roleError) {
            message.error(roleError);
            return;
        }
        try {
            const res = await fetch('/api/v1/team/invites', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(inviteRequestBody(values)),
            });
            const envelope = await res.json();
            const payload = envelope?.data ?? envelope;
            if (envelope?.success && payload?.token) {
                setIssuedLink(`${window.location.origin}/team/invite?token=${payload.token}`);
                setSeatFull(false);
                setInviteModalVisible(false);
                message.success('邀请已创建。对方接受前不会成为成员。链接只能使用一次。');
                form.resetFields();
                fetchInvites();
            } else if (inviteSeatFull(envelope)) {
                setSeatFull(true);
                message.error(apiErrorText(envelope) ?? '席位已满，请升级套餐后再邀请');
            } else {
                setSeatFull(false);
                message.error(apiErrorText(envelope) ?? '邀请没有创建');
            }
        } catch (error) {
            message.error('发送邀请失败');
        }
    };

    const copyInviteLink = async () => {
        if (!issuedLink) return;
        try {
            await copyTextOrThrow(issuedLink);
            message.success('邀请链接已复制');
        } catch {
            message.error('复制失败，请手动选择链接复制');
        }
    };

    const handleDelete = async (id: string) => {
        modal.confirm({
            title: '确认移除',
            content: '确定要将该成员从团队中移除吗？',
            okText: '确认',
            cancelText: '取消',
            okButtonProps: { className: 'cn-cjk-pair' },
            cancelButtonProps: { className: 'cn-cjk-pair' },
            onOk: async () => {
                try {
                    // 批2：后端已补 DELETE /api/v1/team/members/:userId（所有者/管理员，写团队动态）。
                    const res = await fetch(`/api/v1/team/members/${id}`, { method: 'DELETE' });
                    const envelope = await res.json();
                    const data = { success: envelope?.success, error: apiErrorText(envelope) ?? '移除失败，请稍后重试' };
                    if (data.success) {
                        message.success('成员已移除');
                        fetchMembers();
                    } else {
                        message.error(data.error);
                    }
                } catch (error) {
                    message.error('移除操作失败');
                }
            },
        });
    };

    const columns = [
        {
            title: '成员',
            key: 'member',
            render: (record: TeamMember) => (
                <Space>
                    <Avatar icon={<UserOutlined aria-hidden />} src={record.avatar_url} />
                    <div>
                        <div style={{ fontWeight: 500 }}>{record.name || record.email?.split('@')[0] || '未命名成员'}</div>
                        {record.email && <div style={{ fontSize: 12, color: '#3f3f46' }}>{record.email}</div>}
                    </div>
                </Space>
            ),
        },
        {
            title: '角色',
            dataIndex: 'role',
            key: 'role',
            render: (role: string) => (
                <Tag icon={roleIcons[role]} color={roleColors[role]}>
                    {roleLabels[role]}
                </Tag>
            ),
        },
        {
            title: '状态',
            dataIndex: 'status',
            key: 'status',
            render: (status: string) => (
                <Tag color={status === 'active' ? 'success' : 'default'}>
                    {status === 'active' ? '活跃' : '待激活'}
                </Tag>
            ),
        },
        {
            title: '加入时间',
            dataIndex: 'created_at',
            key: 'created_at',
            render: (date: string) => formatCnDate(date) || '时间未知',
        },
        {
            title: '操作',
            key: 'action',
            render: (record: TeamMember) => (
                <Space size="small">
                    {record.role !== 'owner' && (
                        <>
                            <Button type="link" size="small">
                                编辑
                            </Button>
                            <Button type="link" size="small" danger onClick={() => handleDelete(record.id)}>
                                移除
                            </Button>
                        </>
                    )}
                </Space>
            ),
        },
    ];

    const tabItems = [
        {
            key: 'members',
            label: '团队成员',
            children: (
                <div>
                    {/* 邀请只创建待接受记录。对方打开链接接受后才成为成员。 */}
                    <div style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                        <Button
                            type="primary"
                            icon={<UserAddOutlined aria-hidden />}
                            onClick={() => { setSeatFull(false); setInviteModalVisible(true); }}
                        >
                            邀请成员
                        </Button>
                        <span style={{ color: '#3f3f46', fontSize: 13 }}>
                            只有所有者可以邀请。邀请只能使用一次，24 小时后失效。席位按当前套餐计算。
                        </span>
                    </div>
                    {issuedLink && (
                        <div style={{ marginBottom: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            <span style={{ color: '#3f3f46' }}>请把这个邀请链接交给对方（只能使用一次）：</span>
                            <input
                                readOnly
                                aria-label="邀请链接"
                                value={issuedLink}
                                style={{ flex: '1 1 240px', minWidth: 0, padding: '6px 8px', border: '1px solid #d4d4d8', borderRadius: 8 }}
                            />
                            <Button onClick={() => void copyInviteLink()}>复制邀请链接</Button>
                        </div>
                    )}
                    {pendingInvites.map((invite) => (
                        <div key={invite.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                            <span>{invite.email || '链接邀请'} · {roleLabels[invite.role] || invite.role}</span>
                            <Button size="small" onClick={async () => {
                                await fetch(`/api/v1/team/invites/${invite.id}/revoke`, { method: 'POST' });
                                fetchInvites();
                            }}>撤销</Button>
                        </div>
                    ))}
                    <div className="space-y-3 md:hidden">
                        {members.map((member) => (
                            <div key={member.id} className="rounded-xl border border-zinc-200 p-3">
                                <div className="break-words font-bold text-zinc-900">{member.name || '未命名成员'}</div>
                                {member.email && <div className="break-all text-sm text-zinc-700">{member.email}</div>}
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                                    <Tag icon={roleIcons[member.role]} color={roleColors[member.role]}>{roleLabels[member.role] || '成员'}</Tag>
                                    <Tag color={member.status === 'active' ? 'success' : 'default'}>{member.status === 'active' ? '活跃' : '待激活'}</Tag>
                                    <span className="text-zinc-600">{formatCnDate(member.created_at) || '时间未知'}</span>
                                </div>
                                {member.role !== 'owner' && (
                                    <Button type="link" size="small" danger className="px-0" onClick={() => handleDelete(member.id)}>移除</Button>
                                )}
                            </div>
                        ))}
                    </div>
                    <div className="hidden md:block">
                    <Table
                        columns={columns as any}
                        dataSource={members}
                        rowKey="id"
                        loading={loading}
                        pagination={false}
                        scroll={{ x: 'max-content' }}
                    />
                    </div>
                </div>
            ),
        },
        {
            key: 'roles',
            label: '角色权限',
            children: (
                <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
                    {Object.entries(rolePermissions).map(([role, permissions]) => (
                        <Card
                            key={role}
                            title={
                                <Space>
                                    {roleIcons[role as keyof typeof roleIcons]}
                                    <span>{roleLabels[role as keyof typeof roleLabels]}</span>
                                </Space>
                            }
                            extra={<Tag color={roleColors[role as keyof typeof roleColors]}>权限</Tag>}
                        >
                            <ul style={{ paddingLeft: 20, margin: 0 }}>
                                {permissions.map((permission, index) => (
                                    <li key={index} style={{ marginBottom: 8 }}>
                                        {permission}
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    ))}
                </div>
            ),
        },
        {
            key: 'ops',
            label: '运营看板',
            children: <TeamOpsDashboard />,
        },
        {
            key: 'activity',
            label: '活动日志',
            children: (
                <Card loading={activitiesLoading}>
                    {activitiesUnavailable && (
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginBottom: 16 }}
                            message="活动日志尚未开放"
                            description="该功能的后端接口还未实现，暂时无法展示团队动态。"
                        />
                    )}
                    <List
                        itemLayout="horizontal"
                        dataSource={Array.isArray(activities) ? activities : []}
                        locale={{ emptyText: activitiesUnavailable ? '活动日志尚未开放' : '暂无团队动态' }}
                        renderItem={(item) => {
                            const view = activityText(item);
                            return (
                            <List.Item data-testid="team-activity">
                                <List.Item.Meta
                                    avatar={<Avatar>{view.initial}</Avatar>}
                                    title={<span className="break-words">{view.title}</span>}
                                    description={view.when}
                                />
                            </List.Item>
                            );
                        }}
                    />
                </Card>
            ),
        },
    ];

    return (
        <div className="min-w-0 overflow-x-hidden">
            <div className="mb-6 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="m-0 text-2xl font-semibold">团队协作</h1>
                <div className="flex flex-wrap gap-3 text-sm">
                    <a className="font-medium text-indigo-800 underline" href="/team-board">打开团队产出看板</a>
                    <a className="font-medium text-indigo-800 underline" href="/inbox">打开互动收件箱</a>
                </div>
            </div>

            <Card>
                <Tabs items={tabItems} activeKey={activeTab} onChange={setActiveTab} />
            </Card>

            <Modal
                title="邀请团队成员"
                open={inviteModalVisible}
                onCancel={() => setInviteModalVisible(false)}
                footer={null}
            >
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={handleInvite}
                >
                    {seatFull && (
                        <Alert
                            type="warning"
                            showIcon
                            style={{ marginBottom: 16 }}
                            message="团队席位已满"
                            description={
                                <span>
                                    当前套餐没有剩余席位，升级后可以继续邀请成员。
                                    <Link href="/pricing" style={{ marginLeft: 8, fontWeight: 700 }}>查看套餐</Link>
                                </span>
                            }
                        />
                    )}
                    <Form.Item
                        name="email"
                        label="邮箱地址"
                        rules={[
                            { required: true, message: '请输入邮箱地址' },
                            { type: 'email', message: '请输入有效的邮箱地址' },
                        ]}
                    >
                        <Input
                            prefix={<MailOutlined aria-hidden />}
                            placeholder="请输入同事的邮箱"
                            size="large"
                        />
                    </Form.Item>

                    <Form.Item
                        name="role"
                        label="角色"
                        initialValue="editor"
                        rules={[{ required: true, message: '请选择角色' }]}
                    >
                        <Select size="large">
                            <Option value="admin">
                                <Space>
                                    <SafetyOutlined aria-hidden />
                                    <span>管理员</span>
                                </Space>
                            </Option>
                            <Option value="editor">
                                <Space>
                                    <EditOutlined aria-hidden />
                                    <span>编辑</span>
                                </Space>
                            </Option>
                            <Option value="viewer">
                                <Space>
                                    <UserOutlined aria-hidden />
                                    <span>查看者</span>
                                </Space>
                            </Option>
                        </Select>
                    </Form.Item>

                    <Form.Item
                        name="message"
                        label="邀请消息（可选）"
                    >
                        <Input.TextArea
                            rows={4}
                            placeholder="添加一些欢迎消息..."
                        />
                    </Form.Item>

                    <Form.Item>
                        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                            <Button className="cn-cjk-pair" onClick={() => setInviteModalVisible(false)}>
                                取消
                            </Button>
                            <Button type="primary" htmlType="submit">
                                发送邀请
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
}


export default function TeamPage() {
    return (
        <React.Suspense fallback={<div>团队加载中…</div>}>
            <TeamContent />
        </React.Suspense>
    );
}
