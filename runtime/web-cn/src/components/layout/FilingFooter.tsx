import Link from 'next/link';
import { filingNumber, filingSlot } from '@/lib/filing-slot';

/** 页脚预留备案位。环境变量没填时不出现号码。 */
export function FilingFooter() {
  const icp = filingNumber(process.env.NEXT_PUBLIC_ICP_FILING);
  const algorithm = filingNumber(process.env.NEXT_PUBLIC_ALGORITHM_FILING);
  const generative = filingNumber(process.env.NEXT_PUBLIC_GENERATIVE_AI_FILING);
  const psb = filingSlot(process.env.NEXT_PUBLIC_PSB_FILING, '公安联网备案号');
  const icpLicense = filingSlot(process.env.NEXT_PUBLIC_ICP_LICENSE, 'ICP 经营许可证号');
  const models = filingSlot(process.env.NEXT_PUBLIC_MODEL_FILING_LIST, '所调用已备案大模型清单与备案号');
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
      {icp ? <span> · 备案号 {icp}</span> : null}
      {algorithm ? <span> · 算法备案 {algorithm}</span> : null}
      {generative ? <span> · 生成式人工智能备案 {generative}</span> : null}
      <span> · {psb.startsWith('待填入') ? psb : `公安联网备案 ${psb}`}</span>
      <span> · {icpLicense.startsWith('待填入') ? icpLicense : `ICP 经营许可证 ${icpLicense}`}</span>
      <span> · {models.startsWith('待填入') ? models : `大模型备案 ${models}`}</span>
    </footer>
  );
}
