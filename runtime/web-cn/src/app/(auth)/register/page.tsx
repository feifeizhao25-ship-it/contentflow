'use client';

import React, { useEffect, useState } from 'react';
import { Card, Form, Input, Button, Divider, Checkbox, Tabs, Select } from 'antd';
import { message } from '@/lib/antd-app';
import { UserOutlined, LockOutlined, MailOutlined, TeamOutlined, MobileOutlined } from '@ant-design/icons';
import { passwordVisibilityIcon } from '@/components/a11y/password-icon';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isValidChinaMobile, registerWithEmail, registerWithPhone, sendSmsCode } from '@/lib/auth-service';
import { SmsCodeInput } from '@/components/auth/SmsCodeInput';
import { safeErrorText } from '@/lib/api-error';
import { FilingFooter } from '@/components/layout/FilingFooter';
import { apiClient } from '@/lib/api-client';
import { signupProfileBody } from '@/lib/signup-profile';
import { parseSignupSourceOptions, signupSourceField, SignupSourceOption } from '@/lib/signup-source';



export default function RegisterPage() {
    const [loading, setLoading] = useState(false);
    const [formError, setFormError] = useState('');
    const [smsForm] = Form.useForm();
    const router = useRouter();
    // 注册来源题：后端开关关着或请求失败时为空，题目不显示
    const [sourceOptions, setSourceOptions] = useState<SignupSourceOption[]>([]);

    useEffect(() => {
        let alive = true;
        apiClient.get('/growth/signup-source', { redirectOn401: false })
            .then((payload) => { if (alive) setSourceOptions(parseSignupSourceOptions(payload)); })
            .catch(() => { /* 当作未开启 */ });
        return () => { alive = false; };
    }, []);

    // 注册只走自己的后端（/api/auth/register → NestJS），成功后服务端写入登录 cookie。
    //
    // 此前：直接调 /api/v1/auth/register 并多带一个 plan 字段——后端校验管道
    // forbidNonWhitelisted，**任何注册都是 400**；失败后本应「回退到 Supabase」
    // 注册到境外数据库。套餐也不该在注册时选（下拉里的价格与服务端套餐不一致），
    // 注册一律是免费版，付费在「会员方案」页下单。
    const onFinish = async (values: any) => {
        setLoading(true);
        setFormError('');
        try {
            await registerWithEmail({
                email: values.email,
                password: values.password,
                name: values.name,
                tenantName: values.tenantName,
                agreedToTerms: values.agreement === true,
                confirmedAge16: values.ageConfirmed === true,
                ...signupSourceField(values.signupSource, sourceOptions),
            });
            await saveSignupAnswers(values);
            message.success('注册成功');
            router.push('/studio');
        } catch (error) {
            showFailure(error);
        } finally {
            setLoading(false);
        }
    };

    // 手机号 + 验证码注册：验证码由后端校验（一次性、5 分钟有效、错 5 次作废），同意协议由后端留痕。
    const onPhoneFinish = async (values: any) => {
        setLoading(true);
        setFormError('');
        try {
            await registerWithPhone({
                phone: values.phone,
                code: values.code,
                name: values.name || undefined,
                tenantName: values.tenantName || undefined,
                agreedToTerms: values.agreement === true,
                confirmedAge16: values.ageConfirmed === true,
                ...signupSourceField(values.signupSource, sourceOptions),
            });
            await saveSignupAnswers(values);
            message.success('注册成功');
            router.push('/studio');
        } catch (error) {
            showFailure(error);
        } finally {
            setLoading(false);
        }
    };

    // toast 在部分环境下看不见。失败原因必须留在表单上（role=alert），中文。
    const showFailure = (error: unknown) => {
        const text = safeErrorText(error, '注册失败，请重试');
        setFormError(text);
        try { message.error(text); } catch { /* 页面上的提示已经写明原因 */ }
    };

    const saveSignupAnswers = async (values: Record<string, unknown>) => {
        const body = signupProfileBody(values);
        if (!Object.keys(body).length) return;
        try {
            await apiClient.put('/users/me/signup-profile', body);
        } catch (error) {
            message.warning(safeErrorText(error, '账号已创建。行业、岗位等信息这次没有保存，可稍后在设置里再填'));
        }
    };

    const profileItems = (
        <>
            <Form.Item name="industry" label="你的行业（选填）">
                <Input maxLength={40} placeholder="例如：教育培训" />
            </Form.Item>
            <Form.Item name="job_role" label="你的岗位（选填）">
                <Input maxLength={40} placeholder="例如：内容编辑" />
            </Form.Item>
            <Form.Item name="growth_stage" label="账号成长阶段（选填）">
                <Input maxLength={40} placeholder="例如：刚开始做内容" />
            </Form.Item>
            <Form.Item name="province" label="所在省份（选填）">
                <Input maxLength={20} placeholder="例如：浙江" />
            </Form.Item>
            {sourceOptions.length > 0 && (
                <Form.Item name="signupSource" label="从哪知道我们（选填，可跳过）">
                    <Select
                        allowClear
                        placeholder="不想说可以不选"
                        options={sourceOptions.map((option) => ({ value: option.code, label: option.label }))}
                        data-testid="signup-source"
                    />
                </Form.Item>
            )}
        </>
    );

    const agreementItem = (
        <Form.Item
            name="agreement"
            valuePropName="checked"
            rules={[{
                validator: (_, value) => value
                    ? Promise.resolve()
                    : Promise.reject(new Error('请先阅读并同意用户协议和隐私政策')),
            }]}
        >
            <Checkbox>
                我已阅读并同意 <Link href="/terms" target="_blank" style={{ color: '#4338ca' }}>《用户协议》</Link> 和 <Link href="/privacy" target="_blank" style={{ color: '#4338ca' }}>《隐私政策》</Link>
            </Checkbox>
        </Form.Item>
    );

    // 「我已满 18 周岁」：必须勾选，服务端同样校验（字段名仍是 confirmedAge16，只认布尔 true）
    const failureAlert = formError ? (
        <div
            role="alert"
            style={{
                marginBottom: 16,
                padding: '10px 12px',
                borderRadius: 8,
                background: '#fef2f2',
                color: '#991b1b',
                fontSize: 14,
                lineHeight: 1.5,
            }}
        >
            {formError}
        </div>
    ) : null;

    const ageItem = (
        <Form.Item
            name="ageConfirmed"
            valuePropName="checked"
            rules={[{
                validator: (_, value) => value
                    ? Promise.resolve()
                    : Promise.reject(new Error('请确认您已年满 18 周岁')),
            }]}
        >
            <Checkbox>我已满 18 周岁</Checkbox>
        </Form.Item>
    );

    return (
        <div
            className="safe-auth"
            style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            }}
        >
            <Card
                style={{
                    width: '100%',
                    maxWidth: 500,
                    boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)',
                }}
            >
                <div style={{ textAlign: 'center', marginBottom: 32 }}>
                    <div
                        style={{
                            width: 64,
                            height: 64,
                            borderRadius: 16,
                            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            margin: '0 auto 16px',
                            fontSize: 32,
                            fontWeight: 'bold',
                            color: '#fff',
                        }}
                    >
                        分
                    </div>
                    <h1 style={{ fontSize: 28, fontWeight: 600, margin: 0 }}>创建账号</h1>
                    <p style={{ color: '#6b7280', marginTop: 8 }}>开始您的内容分发之旅</p>
                </div>

                <Tabs
                    defaultActiveKey="phone"
                    centered
                    items={[
                        {
                            key: 'phone',
                            label: '手机号注册',
                            children: (
                                <Form form={smsForm} name="register-phone" onFinish={onPhoneFinish} autoComplete="off" layout="vertical" size="large">
                                    <Form.Item
                                        label="手机号"
                                        name="phone"
                                        rules={[
                                            { required: true, message: '请输入手机号' },
                                            { validator: (_, value) => (!value || isValidChinaMobile(value) ? Promise.resolve() : Promise.reject(new Error('请输入正确的 11 位手机号'))) },
                                        ]}
                                    >
                                        <Input prefix={<MobileOutlined aria-hidden />} placeholder="手机号" inputMode="tel" maxLength={16} />
                                    </Form.Item>
                                    <Form.Item label="验证码" name="code" rules={[{ required: true, message: '请输入验证码' }, { pattern: /^\d{6}$/, message: '验证码为 6 位数字' }]}>
                                        <SmsCodeInput
                                            getPhone={() => String(smsForm.getFieldValue('phone') ?? '')}
                                            send={(phone) => sendSmsCode({ phone, purpose: 'register' })}
                                        />
                                    </Form.Item>
                                    <Form.Item name="name" label="姓名（选填）">
                                        <Input prefix={<UserOutlined aria-hidden />} placeholder="姓名（选填）" maxLength={50} />
                                    </Form.Item>
                                    <Form.Item name="tenantName" label="团队或公司名称（选填）">
                                        <Input prefix={<TeamOutlined aria-hidden />} placeholder="团队/公司名称（选填）" maxLength={100} />
                                    </Form.Item>
                                    {profileItems}
                                    {agreementItem}
                                    {ageItem}
                                    {failureAlert}
                                    <Form.Item>
                                        <Button type="primary" htmlType="submit" block loading={loading} className="cn-cjk-pair cn-register-submit">
                                            注册
                                        </Button>
                                    </Form.Item>
                                </Form>
                            ),
                        },
                        {
                            key: 'email',
                            label: '邮箱注册',
                            children: (
                                <Form name="register" onFinish={onFinish} autoComplete="off" layout="vertical" size="large">
                    <Form.Item
                        label="姓名"
                        name="name"
                        rules={[{ required: true, message: '请输入您的姓名' }]}
                    >
                        <Input
                            prefix={<UserOutlined aria-hidden />}
                            placeholder="姓名"
                        />
                    </Form.Item>

                    <Form.Item
                        label="邮箱"
                        name="email"
                        rules={[
                            { required: true, message: '请输入邮箱' },
                            { type: 'email', message: '请输入有效的邮箱地址' },
                        ]}
                    >
                        <Input
                            prefix={<MailOutlined aria-hidden />}
                            placeholder="邮箱地址"
                        />
                    </Form.Item>

                    <Form.Item
                        label="团队或公司名称"
                        name="tenantName"
                        rules={[{ required: true, message: '请输入团队/公司名称' }]}
                    >
                        <Input
                            prefix={<TeamOutlined aria-hidden />}
                            placeholder="团队/公司名称（必填）"
                        />
                    </Form.Item>

                    <Form.Item
                        label="密码"
                        name="password"
                        rules={[
                            { required: true, message: '请输入密码' },
                            { min: 6, message: '密码至少6位' },
                            { max: 20, message: '密码最多20位' },
                        ]}
                    >
                        <Input.Password
                            prefix={<LockOutlined aria-hidden />}
                            iconRender={passwordVisibilityIcon}
                            placeholder="密码（6-20 位）"
                        />
                    </Form.Item>

                    <Form.Item
                        label="确认密码"
                        name="confirmPassword"
                        dependencies={['password']}
                        rules={[
                            { required: true, message: '请确认密码' },
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (!value || getFieldValue('password') === value) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(new Error('两次输入的密码不一致'));
                                },
                            }),
                        ]}
                    >
                        <Input.Password
                            prefix={<LockOutlined aria-hidden />}
                            iconRender={passwordVisibilityIcon}
                            placeholder="确认密码"
                        />
                    </Form.Item>

                    {profileItems}
                    {agreementItem}
                    {ageItem}
                    {failureAlert}

                    <Form.Item>
                        <Button type="primary" htmlType="submit" block loading={loading} className="cn-cjk-pair cn-register-submit">
                            注册
                        </Button>
                    </Form.Item>

                                </Form>
                            ),
                        },
                    ]}
                />

                <Divider plain>或</Divider>

                <div style={{ textAlign: 'center' }}>
                    <span style={{ color: '#6b7280' }}>已有账号？</span>
                    <Link href="/login" style={{ marginLeft: 8, color: '#4338ca', fontWeight: 500 }}>
                        立即登录
                    </Link>
                </div>
            </Card>
            <div className="mx-auto mt-6 w-full max-w-[450px]"><FilingFooter /></div>
        </div>
    );
}
