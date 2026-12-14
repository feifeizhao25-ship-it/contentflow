import { aigcProviderCode } from '../../common/ai-content-label';
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { buildPdf } from '../analytics/pdf';
import type { Sheet } from '../analytics/xlsx';

export interface ArchiveInput {
  title: string;
  body: string;
  aiModel: string | null;
  createdAt: Date;
  reviewLines: string[];
}

/** 合规档案正文。服务提供者编码未配置时只写待配置，不填任何号码。 */
export function complianceArchiveLines(input: ArchiveInput, env: NodeJS.ProcessEnv = process.env): string[] {
  const labelAt = input.body.indexOf('AI 生成');
  const explicit = labelAt >= 0 ? `显式标识位置：第 ${labelAt + 1} 个字符附近` : '显式标识位置：未找到';
  const provider = aigcProviderCode(env);
  const implicit = provider ? '隐式标识写入状态：已配置服务提供者编码（档案不抄录编码本身）' : '隐式标识写入状态：待配置（待主人定）';
  const check = evaluateDomesticContent(input.body || input.title);
  const lines = [
    `标题：${input.title || '未命名内容'}`,
    `AI 生成记录：模型 ${input.aiModel?.trim() || '未记录'}，时间 ${input.createdAt.toISOString()}`,
    explicit,
    implicit,
    `合规检查：${check.level}，规则版本 ${check.ruleSetVersion}`,
    check.disclaimer,
    ...check.hits.slice(0, 8).map((hit) => `命中 ${hit.ruleId}：${hit.reason}`),
    ...(input.reviewLines.length ? input.reviewLines : ['审核人操作记录：还没有审核记录']),
  ];
  if (/\bsk-|api[_-]?key|secret|password/i.test(lines.join('\n'))) {
    throw new Error('档案包含不该导出的内容');
  }
  return lines;
}

export async function complianceArchivePdf(input: ArchiveInput, env?: NodeJS.ProcessEnv): Promise<Buffer> {
  const lines = complianceArchiveLines(input, env);
  const sheets: Sheet[] = [{ name: '合规档案', rows: lines.map((line) => [line]) }];
  return buildPdf(sheets);
}
