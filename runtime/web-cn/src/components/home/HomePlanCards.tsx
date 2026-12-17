'use client';

import Link from 'next/link';
import { useState } from 'react';

export interface HomePlanCard {
  id: string;
  name: string;
  priceMonthlyCny: number | null;
  priceYearlyCny: number | null;
  features: string[];
  comingSoonFeatures: string[];
  recommended?: boolean;
}

/** 首页月付 / 年付。价格只来自权益注册表，年付为月价 × 10。 */
export function HomePlanCards({ plans }: { plans: HomePlanCard[] }) {
  const [yearly, setYearly] = useState(false);
  return (
    <div>
      <div className="mt-8 flex items-center gap-2" role="group" aria-label="月付或年付">
        <button type="button" onClick={() => setYearly(false)} className={`rounded-full px-4 py-2 text-sm font-bold ${yearly ? 'bg-slate-100 text-slate-700' : 'bg-indigo-600 text-white'}`}>月付</button>
        <button type="button" onClick={() => setYearly(true)} className={`rounded-full px-4 py-2 text-sm font-bold ${yearly ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>年付</button>
        <span className="text-sm text-slate-500">年付为月价 × 10，相当于送 2 个月</span>
      </div>
      <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const amount = yearly ? plan.priceYearlyCny : plan.priceMonthlyCny;
          const price = plan.id === 'enterprise' && plan.priceYearlyCny != null
            ? `¥${plan.priceYearlyCny.toLocaleString('zh-CN')}/年起`
            : amount == null ? '联系咨询' : `¥${amount.toLocaleString('zh-CN')}${amount ? (yearly ? '/年' : '/月') : ''}`;
          return (
            <article key={plan.id} className={`relative rounded-2xl border p-6 ${plan.recommended ? 'border-indigo-500 shadow-xl shadow-indigo-100' : 'border-slate-200'}`}>
              {plan.recommended && <span className="absolute -top-3 left-5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">团队协作方案</span>}
              <h3 className="text-xl font-black">{plan.name}</h3>
              <p className="mt-3 text-3xl font-black">{price}</p>
              <ul className="mt-5 space-y-3 text-sm text-slate-700">
                {plan.features.filter((feature) => !plan.comingSoonFeatures.includes(feature)).map((feature) => <li key={feature}>✓ {feature}</li>)}
              </ul>
              {plan.comingSoonFeatures.length > 0 && <p className="mt-3 text-xs leading-5 text-amber-700">即将上线：{plan.comingSoonFeatures.join('、')}</p>}
              <Link href={yearly ? '/pricing?cycle=yearly' : '/pricing'} className={`mt-6 block rounded-xl px-4 py-2.5 text-center text-sm font-bold ${plan.recommended ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-800'}`}>{plan.id === 'enterprise' ? '联系顾问' : `查看${plan.name}权益`}</Link>
            </article>
          );
        })}
      </div>
    </div>
  );
}
