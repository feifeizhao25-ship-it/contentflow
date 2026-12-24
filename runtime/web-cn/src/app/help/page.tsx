import Link from 'next/link';
import { FilingFooter } from '@/components/layout/FilingFooter';

const FAQ = [
  { q: '不登录能看价格吗？', a: '可以。定价页和首页的会员方案用的是同一套已发布的档位，不登录也能打开、也能看。付款才需要登录。举报投诉页同样不登录也能打开，提交时才需要登录。' },
  { q: '内容是谁发出去的？', a: '除了已经配置好的微信公众号，其他平台要你自己复制文案和封面，到对应平台发布。这里不会替你登录平台，也不会保存平台密码。' },
  { q: '生成额度用完了怎么办？', a: '额度按套餐里写的每月数量计算。用完后可以等下个自然月恢复，或到定价页看更高的档位。页面不会另写一套价格。' },
  { q: '合规结果算法律意见吗？', a: '不算。命中项、依据和建议都标成待审核，发布前需要你自己核对。' },
  { q: '周报统计哪一周？', a: '导出的周报默认是上一完整周（北京时间周一 0 点到下一周一 0 点之前）。刚到周一不会把还没有记录的新一周当成这份报告。' },
];

function filled(raw: string | undefined): string | null {
  const text = String(raw ?? '').trim();
  return text || null;
}

export default function HelpPage() {
  const email = filled(process.env.NEXT_PUBLIC_SUPPORT_EMAIL);
  const wecom = filled(process.env.NEXT_PUBLIC_SUPPORT_WECOM_URL);
  const hotline = filled(process.env.NEXT_PUBLIC_SUPPORT_HOTLINE);
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-zinc-900">
      <h1 className="text-2xl font-black">帮助</h1>
      <p className="mt-2 text-sm text-zinc-600">下面只写这个产品现在实际会做的事。</p>
      <dl className="mt-6 space-y-5">
        {FAQ.map((item) => (
          <div key={item.q}>
            <dt className="font-bold">{item.q}</dt>
            <dd className="mt-1 text-sm leading-6 text-zinc-700">{item.a}</dd>
          </div>
        ))}
      </dl>
      <section className="mt-8 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-sm leading-6">
        <h2 className="text-base font-black">客服</h2>
        <p>工作时间：工作日 9:00–18:00（北京时间）。工单在 2 个工作小时内给出首次回复。</p>
        <p>提交工单：<Link href="/report" className="font-bold text-indigo-700">打开举报投诉页</Link>。提交需要登录。未配置其他渠道时，请优先使用站内工单联系客服。</p>
        <p>客服邮箱：{email ?? '当前未配置客服邮箱，请登录后通过站内工单联系我们。'}</p>
        <p>企业微信客服：{wecom && wecom.startsWith('https://') ? <a href={wecom} className="font-bold text-indigo-700">打开企业微信客服</a> : '当前未开通企业微信客服，请使用站内工单。'}</p>
        <p>400 热线待付费用户超过一万后开通。{hotline ? `已配置热线 ${hotline}` : '当前未开通客服热线，请使用站内工单。'}未配置时不展示号码。</p>
      </section>
      <p className="mt-8 text-sm"><Link href="/report">我要举报或投诉</Link></p>
      <FilingFooter />
    </main>
  );
}
