import Link from 'next/link';
import { filingNumber, filingSlot } from '@/lib/filing-slot';

const SLOTS = [
  ['ICP 备案号', process.env.NEXT_PUBLIC_ICP_FILING, 'ICP 备案号'],
  ['算法备案', process.env.NEXT_PUBLIC_ALGORITHM_FILING, '算法备案'],
  ['生成式人工智能备案', process.env.NEXT_PUBLIC_GENERATIVE_AI_FILING, '生成式人工智能备案'],
  ['公安联网备案', process.env.NEXT_PUBLIC_PSB_FILING, '公安联网备案'],
  ['ICP 经营许可证', process.env.NEXT_PUBLIC_ICP_LICENSE, 'ICP 经营许可证'],
  ['已备案大模型清单', process.env.NEXT_PUBLIC_MODEL_FILING_LIST, '已备案大模型清单'],
] as const;

function slotText(label: string, raw: string | undefined): string {
  const number = filingNumber(raw);
  if (!number) return filingSlot(raw, label);
  return `${label} ${number}`;
}

/** 六个备案位。没配置时显示待填入，不写假编号。 */
export function FilingFooter() {
  return (
    <footer className="mt-8 border-t border-zinc-200 px-1 py-4 text-sm text-zinc-500">
      <Link href="/terms" className="hover:text-zinc-800">用户协议</Link>
      <span aria-hidden> · </span>
      <Link href="/privacy" className="hover:text-zinc-800">隐私政策</Link>
      <span aria-hidden> · </span>
      <Link href="/help" className="hover:text-zinc-800">帮助</Link>
      <span aria-hidden> · </span>
      <Link href="/report" className="hover:text-zinc-800">举报投诉</Link>
      <span aria-hidden> · </span>
      <Link href="/accounts" className="hover:text-zinc-800">撤销平台授权</Link>
      {SLOTS.map(([label, raw]) => (
        <span key={label}> · {slotText(label, raw)}</span>
      ))}
    </footer>
  );
}
