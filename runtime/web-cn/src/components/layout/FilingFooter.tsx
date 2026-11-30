import Link from 'next/link';
import { filingNumber } from '@/lib/filing-slot';

/** 页脚预留备案位。环境变量没填时不出现号码。 */
export function FilingFooter() {
  const filing = filingNumber(process.env.NEXT_PUBLIC_ICP_FILING);
  return (
    <footer className="mt-8 border-t border-zinc-200 px-1 py-4 text-sm text-zinc-500">
      <Link href="/terms" className="hover:text-zinc-800">用户协议</Link>
      <span aria-hidden> · </span>
      <Link href="/privacy" className="hover:text-zinc-800">隐私政策</Link>
      <span aria-hidden> · </span>
      <Link href="/accounts" className="hover:text-zinc-800">撤销平台授权</Link>
      {filing ? <span> · 备案号 {filing}</span> : null}
    </footer>
  );
}
