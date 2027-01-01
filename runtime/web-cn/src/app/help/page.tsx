'use client';

import Link from 'next/link';
import { Clock3, HelpCircle, Mail, MessageSquare, Phone, Shield, Wallet } from 'lucide-react';
import { FilingFooter } from '@/components/layout/FilingFooter';
import { IconTile, PageHeader } from '@/components/ui/cn-kit';

const FAQ = [
  { group: '账号与价格', icon: Wallet, q: '不登录能看价格吗？', a: '可以。定价页和首页的会员方案用的是同一套已发布的档位，不登录也能打开、也能看。付款才需要登录。举报投诉页同样不登录也能打开，提交时才需要登录。' },
  { group: '发布', icon: MessageSquare, q: '内容是谁发出去的？', a: '除了已经配置好的微信公众号，其他平台要你自己复制文案和封面，到对应平台发布。这里不会替你登录平台，也不会保存平台密码。' },
  { group: '额度', icon: Wallet, q: '生成额度用完了怎么办？', a: '额度按套餐里写的每月数量计算。用完后可以等下个自然月恢复，或到定价页看更高的档位。页面不会另写一套价格。' },
  { group: '合规', icon: Shield, q: '合规结果算法律意见吗？', a: '不算。命中项、依据和建议都标成待审核，发布前需要你自己核对。' },
  { group: '发布', icon: Clock3, q: '周报统计哪一周？', a: '导出的周报默认是上一完整周（北京时间周一 0 点到下一周一 0 点之前）。刚到周一不会把还没有记录的新一周当成这份报告。' },
];

function filled(raw: string | undefined): string | null {
  const text = String(raw ?? '').trim();
  return text || null;
}

export default function HelpPage() {
  const email = filled(process.env.NEXT_PUBLIC_SUPPORT_EMAIL);
  const wecom = filled(process.env.NEXT_PUBLIC_SUPPORT_WECOM_URL);
  const hotline = filled(process.env.NEXT_PUBLIC_SUPPORT_HOTLINE);
  const groups = [...new Set(FAQ.map((item) => item.group))];
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-zinc-900">
      <PageHeader icon={<HelpCircle className="h-5 w-5" aria-hidden />} title="帮助" subtitle="下面只写这个产品现在实际会做的事。" />
      <div className="mt-8 space-y-6">
        {groups.map((group) => (
          <section key={group} className="space-y-3">
            <h2 className="cn-h2">{group}</h2>
            {FAQ.filter((item) => item.group === group).map((item) => (
              <details key={item.q} className="cn-card p-4">
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <IconTile className="!h-9 !w-9"><item.icon className="h-4 w-4" aria-hidden /></IconTile>
                  <span className="font-semibold">{item.q}</span>
                </summary>
                <p className="cn-measure mt-3 text-sm leading-6 text-zinc-700">{item.a}</p>
              </details>
            ))}
          </section>
        ))}
      </div>
      <section className="cn-card mt-8 space-y-3 p-5 text-sm leading-6">
        <h2 className="text-base font-semibold">客服</h2>
        <p className="flex items-start gap-2"><Clock3 className="mt-1 h-4 w-4" aria-hidden />工作时间：工作日 9:00–18:00（北京时间）。工单在 2 个工作小时内给出首次回复。</p>
        <p className="flex items-start gap-2"><MessageSquare className="mt-1 h-4 w-4" aria-hidden />提交工单：<Link href="/report" className="font-bold text-indigo-700">打开举报投诉页</Link>。提交需要登录。未配置其他渠道时，请优先使用站内工单联系客服。</p>
        <p className="flex items-start gap-2"><Mail className="mt-1 h-4 w-4" aria-hidden />客服邮箱：{email ?? '当前未配置客服邮箱，请登录后通过站内工单联系我们。'}</p>
        <p>企业微信客服：{wecom && wecom.startsWith('https://') ? <a href={wecom} className="font-bold text-indigo-700">打开企业微信客服</a> : '当前未开通企业微信客服，请使用站内工单。'}</p>
        <p className="flex items-start gap-2"><Phone className="mt-1 h-4 w-4" aria-hidden />400 热线待付费用户超过一万后开通。{hotline ? `已配置热线 ${hotline}` : '当前未开通客服热线，请使用站内工单。'}未配置时不展示号码。</p>
      </section>
      <p className="mt-8 text-sm"><Link href="/report">我要举报或投诉</Link></p>
      <FilingFooter />
    </main>
  );
}
