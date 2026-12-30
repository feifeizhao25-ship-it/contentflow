import Link from 'next/link';
import { configuredFilingNumber, configuredPsbFilingNumber, ICP_FILING_URL, psbFilingHref } from '@/lib/filing-slot';

/** 公安联网备案的内联警徽。不请求外链图片。 */
function PsbFilingIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="inline-block shrink-0">
      <path fill="#d32f2f" d="M8 0.8 2 3v4.6c0 3.2 2.4 5.5 6 6.8 3.6-1.3 6-3.6 6-6.8V3L8 0.8z" />
      <path fill="#fff8e1" d="M8 3.7 8.9 6.1h2.5L9.8 7.6l.7 2.3L8 8.4l-2.5 1.5.7-2.3-1.6-1.5h2.5L8 3.7z" />
    </svg>
  );
}

function FilingSlot({ label, raw, kind }: { label: string; raw: string | undefined; kind: 'icp' | 'psb' | 'text' }) {
  const number = configuredFilingNumber(raw);
  if (!number) return null;
  const text = `${label} ${number}`;
  if (kind === 'icp') {
    return (
      <span>
        {' · '}
        <a href={ICP_FILING_URL} target="_blank" rel="noopener noreferrer" className="hover:text-zinc-800">{text}</a>
      </span>
    );
  }
  if (kind === 'psb') {
    return (
      <span>
        {' · '}
        <a href={psbFilingHref(number, process.env.NEXT_PUBLIC_MPS_FILING_CODE)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-zinc-800">
          <PsbFilingIcon />
          {text}
        </a>
      </span>
    );
  }
  return <span> · {text}</span>;
}

/** 六个备案位。没配置或值为「待填入」时隐藏该槽位，不写假编号，也不展示占位文字。 */
export function FilingFooter() {
  const icp = process.env.NEXT_PUBLIC_ICP_FILING;
  const psb = configuredPsbFilingNumber(process.env.NEXT_PUBLIC_MPS_FILING, process.env.NEXT_PUBLIC_PSB_FILING) ?? undefined;
  const slots = [
    ['ICP 备案号', icp, 'icp'],
    ['公安联网备案', psb, 'psb'],
    ['算法备案', process.env.NEXT_PUBLIC_ALGORITHM_FILING, 'text'],
    ['生成式人工智能备案', process.env.NEXT_PUBLIC_GENERATIVE_AI_FILING, 'text'],
    ['ICP 经营许可证', process.env.NEXT_PUBLIC_ICP_LICENSE, 'text'],
    ['已备案大模型清单', process.env.NEXT_PUBLIC_MODEL_FILING_LIST, 'text'],
  ] as const;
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
      {slots.map(([label, raw, kind]) => (
        <FilingSlot key={label} label={label} raw={raw} kind={kind} />
      ))}
    </footer>
  );
}
