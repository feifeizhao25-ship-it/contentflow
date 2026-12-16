'use client';

import React, { useEffect, useState } from 'react';
import { Button, Input } from 'antd';
import { apiClient } from '@/lib/api-client';
import { trackEvent } from '@/lib/analytics';

const STEPS = ['回答三个问题', '生成首篇', '完成合规检查', '打开发布材料', '记下发布'] as const;

export function readWeekSteps(): string[] {
  try { return JSON.parse(localStorage.getItem('cf-week-steps') || '[]'); } catch { return []; }
}

export function markWeekStep(step: string) {
  const next = [...new Set([...readWeekSteps(), step])];
  localStorage.setItem('cf-week-steps', JSON.stringify(next));
  trackEvent('onboarding_step', { step });
}

export function OnboardingFlow({ onClose }: { onClose: () => void }) {
  const [audience, setAudience] = useState('');
  const [platforms, setPlatforms] = useState('');
  const [action, setAction] = useState('');

  const finish = async (skipped: boolean) => {
    if (skipped) {
      localStorage.setItem('cf-onboarding', 'skip');
      trackEvent('onboarding_step', { step: '跳过' });
      onClose();
      return;
    }
    try {
      await apiClient.post('/persona', {
        name: '默认人设',
        audience,
        platforms,
        sampleParagraph: action,
        description: [audience, platforms, action].filter(Boolean).join('；'),
      });
    } catch { /* 人设保存失败仍允许结束引导 */ }
    localStorage.setItem('cf-onboarding', 'done');
    markWeekStep('回答三个问题');
    onClose();
  };

  return (
    <section className="rounded-3xl border border-indigo-200 bg-indigo-50 p-5" data-testid="onboarding-flow">
      <h2 className="text-lg font-black">先回答三个问题</h2>
      <div className="mt-3 space-y-2">
        <Input aria-label="服务谁" placeholder="服务谁" value={audience} onChange={(e) => setAudience(e.target.value)} />
        <Input aria-label="发在哪些平台" placeholder="发在哪些平台" value={platforms} onChange={(e) => setPlatforms(e.target.value)} />
        <Input aria-label="希望读者做什么" placeholder="希望读者做什么" value={action} onChange={(e) => setAction(e.target.value)} />
      </div>
      <div className="mt-3 flex gap-2">
        <Button type="primary" onClick={() => void finish(false)}>完成建档</Button>
        <Button onClick={() => void finish(true)}>跳过</Button>
      </div>
    </section>
  );
}

export function WeekChecklist() {
  const [done, setDone] = useState<string[]>(readWeekSteps());
  useEffect(() => {
    apiClient.get<{ done?: string[] }>('/home/week-steps', { redirectOn401: false })
      .then((res) => { if (Array.isArray(res?.done)) setDone(res.done); })
      .catch(() => undefined);
  }, []);
  return (
    <details className="rounded-2xl border border-zinc-200 bg-white p-4" data-testid="week-checklist">
      <summary className="cursor-pointer text-sm font-bold">首周 5 步</summary>
      <p className="text-xs text-zinc-500">完成度 {done.length} / {STEPS.length}</p>
      <ul className="mt-2 space-y-1 text-sm">
        {STEPS.map((step) => <li key={step}>{done.includes(step) ? '已完成' : '未完成'} · {step}</li>)}
      </ul>
    </details>
  );
}

export function onboardingShouldOpen(): boolean {
  if (typeof window === 'undefined') return false;
  const flag = localStorage.getItem('cf-onboarding');
  return flag !== 'done' && flag !== 'skip';
}
