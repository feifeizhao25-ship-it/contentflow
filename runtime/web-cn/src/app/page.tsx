import Link from 'next/link';
import { cookies } from 'next/headers';
import registry from '@/lib/entitlements.json';
import { buildFallbackPlans, comingSoonEntitlements, type EntitlementsRegistry, type TierId } from '@/lib/entitlements';
import { HomePlanCards } from '@/components/home/HomePlanCards';
import { FilingFooter } from '@/components/layout/FilingFooter';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { FileStack, ScanSearch, ShieldCheck, LineChart } from 'lucide-react';

const HERO_STEPS = ['检查平台规则与敏感表达', '确认引用来源和采集日期', '逐平台预览标题、封面与正文', '批准后进入排期队列'];
const HERO_PLATFORMS = [
  ['小红书', '3:4 封面'],
  ['抖音', '9:16 口播'],
  ['公众号', '头图正文'],
  ['B站', '16:9 封面'],
];

export default async function Home() {
  // 已登录（有 ff_token）时，首页不再显示「登录 / 免费注册」，而是「进入工作台」。
  const signedIn = Boolean((await cookies()).get('ff_token')?.value);
  const capabilities = [
    ['一稿多平台适配', '按平台语气、长度和内容结构生成候选版本；发布前可逐条检查和修改。'],
    ['证据与时效提示', '对引用来源、采集时间、适用平台和不确定内容进行标记，降低过期信息误发风险。'],
    ['审批后再发布', '草稿、审核、排期、发布和失败重试全程留痕；默认不让 AI 绕过人工确认。'],
    ['数据驱动复盘', '只根据已接入平台的真实数据做归因；数据不足时明确显示“暂无结论”。'],
  ];
  const typedRegistry = registry as unknown as EntitlementsRegistry;
  const plans = buildFallbackPlans(typedRegistry).map((plan) => ({
    ...plan,
    recommended: plan.id === 'team',
    comingSoon: comingSoonEntitlements(typedRegistry, plan.id as TierId),
  }));

  return (
    <div className="min-h-screen bg-[#f7f8fc] text-slate-950">
      <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-black"><BrandLogo size={36} className="h-9 w-9 rounded-xl" /><span className="text-lg">多端燕</span></Link>
          <nav className="hidden items-center gap-7 text-sm text-slate-600 md:flex"><Link href="#capabilities" className="hover:text-indigo-600">核心能力</Link><Link href="#workflow" className="hover:text-indigo-600">发布流程</Link><Link href="#plans" className="hover:text-indigo-600">会员方案</Link></nav>
          <div className="flex items-center gap-2">{signedIn ? <Link href="/studio" className="whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-indigo-500">进入工作台</Link> : <><Link href="/login" className="whitespace-nowrap px-2 py-2 text-sm font-semibold text-slate-600 hover:text-indigo-600">登录</Link><Link href="/register" className="whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-indigo-500">免费注册</Link></>}</div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-16 xl:pb-24 xl:pt-20">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_16%,rgba(99,102,241,.18),transparent_34%),radial-gradient(circle_at_12%_78%,rgba(168,85,247,.12),transparent_32%)]" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-8 lg:grid-cols-2 lg:gap-10 xl:gap-12">
            <div className="min-w-0">
              <p className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700">面向中国内容团队的 AI 发布工作台</p>
              <h1 className="mt-5 text-3xl font-black leading-tight [text-wrap:balance] sm:text-5xl xl:text-[3.4rem]">内容只做一次，<br /><span className="text-indigo-600">每个平台都认真对待。</span></h1>
              <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">从选题、创作、平台适配到审核、排期和复盘，把重复劳动交给系统，把品牌判断留给人。</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                {signedIn ? (
                  <Link href="/studio" className="rounded-xl bg-indigo-600 px-6 py-3 text-center font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-500">进入工作台</Link>
                ) : (
                  <>
                    <Link href="/register" className="rounded-xl bg-indigo-600 px-6 py-3 text-center font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-500">免费建立第一个工作区</Link>
                    <Link href="/login" className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-center font-bold text-slate-700 hover:border-indigo-300">已有账号，直接登录</Link>
                  </>
                )}
              </div>
              <p className="mt-4 text-sm text-slate-500">发布前人工确认 · 无真实数据不做确定归因 · 不承诺流量或收益结果</p>
            </div>

            <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl shadow-indigo-100 sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-sm text-slate-500">工作流程示例</p>
                  <p className="mt-1 text-xl font-black">先处理最重要的一件事</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">待人工确认</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {HERO_PLATFORMS.map(([name, hint]) => (
                  <div key={name} className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2">
                    <p className="text-sm font-black text-indigo-800">{name}</p>
                    <p className="mt-0.5 text-xs text-indigo-600">{hint}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-2.5">
                {HERO_STEPS.map((item, index) => (
                  <div key={item} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-black text-indigo-700">{index + 1}</span>
                    <span className="text-sm font-medium text-slate-700">{item}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[['选题', '今日待办'], ['审核', '人工确认'], ['排期', '多平台队列']].map(([title, hint]) => (
                  <div key={title} className="rounded-xl bg-slate-950 px-2 py-3 text-white">
                    <p className="text-sm font-black">{title}</p>
                    <p className="mt-1 text-[11px] text-slate-300">{hint}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="capabilities" className="border-y border-slate-200 bg-white px-4 py-20"><div className="mx-auto max-w-6xl"><p className="text-sm font-black tracking-widest text-indigo-600">核心能力</p><h2 className="mt-3 text-3xl font-black sm:text-4xl">不是堆功能，而是打通可控的发布闭环</h2><div className="mt-10 grid gap-5 md:grid-cols-2">{capabilities.map(([title, body], index) => { const Icon = [FileStack, ScanSearch, ShieldCheck, LineChart][index]; return <article key={title} className="rounded-2xl border border-slate-200 p-6"><span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><Icon className="h-5 w-5" aria-hidden /></span><h3 className="mt-3 text-xl font-black">{title}</h3><p className="mt-3 leading-7 text-slate-600">{body}</p></article>; })}</div><p className="mt-6 text-xs text-slate-500">标「即将上线」的权益暂未开通，开通前不影响当前价格。</p></div></section>

        <section id="workflow" className="px-4 py-20"><div className="mx-auto max-w-6xl"><h2 className="text-3xl font-black sm:text-4xl">三步完成一次可靠分发</h2><div className="mt-10 grid gap-5 md:grid-cols-3">{[['1','建立内容任务','选择受众、目标、平台和截止时间。'],['2','生成并逐项审核','查看平台适配、引用、风险提示和预览。'],['3','排期与复盘','批准后发布，并用真实表现数据更新下次建议。']].map(([n,title,body]) => <article key={n} className="rounded-2xl bg-slate-950 p-6 text-white"><span className="text-sm font-black text-violet-300">步骤 {n}</span><h3 className="mt-4 text-xl font-black">{title}</h3><p className="mt-3 leading-7 text-slate-300">{body}</p></article>)}</div></div></section>

        <section id="plans" className="bg-white px-4 py-20"><div className="mx-auto max-w-6xl"><div className="max-w-2xl"><p className="text-sm font-black tracking-widest text-indigo-600">会员方案</p><h2 className="mt-3 text-3xl font-black sm:text-4xl">从个人创作到团队协作</h2><p className="mt-4 text-slate-600">年付为月价 × 10，相当于送 2 个月。与会员方案页共用同一套配置。还没开通的权益会标成「即将上线」。</p></div><HomePlanCards plans={plans} /></div></section>

        <section className="bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-16 text-white"><div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center"><div><h2 className="text-3xl font-black">今天先减少一次重复发布。</h2><p className="mt-2 text-indigo-100">免费体验基础内容创建与发布检查，按需升级团队协作。</p></div><Link href={signedIn ? '/studio' : '/register'} className="rounded-xl bg-white px-6 py-3 font-black text-indigo-700">{signedIn ? '进入工作台' : '免费注册'}</Link></div></section>
      </main>

      <div className="bg-slate-950 px-4 py-10 text-sm text-slate-400"><div className="mx-auto flex max-w-6xl flex-col justify-between gap-5 sm:flex-row"><div><p className="font-black text-white">多端燕</p><p className="mt-1">AI 驱动、人工可控的全渠道内容工作台</p></div><div className="flex gap-5">{signedIn ? <Link href="/studio" className="hover:text-white">进入工作台</Link> : <><Link href="/login" className="hover:text-white">登录</Link><Link href="/register" className="hover:text-white">注册</Link></>}</div></div></div>
      <div className="mx-auto max-w-6xl px-4 pb-8"><FilingFooter /></div>
    </div>
  );
}
