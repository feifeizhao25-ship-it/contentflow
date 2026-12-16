import { XHS_TITLE_LIMIT, titleCharCount, titleLimitFor } from './title-parser';

export interface TitleScore {
  title: string;
  length: number;
  absolute: boolean;
  question: boolean;
  hasDigit: boolean;
  overLimit: boolean;
  note: string;
}

const ABSOLUTE = /国家级|最高级|最佳|第一/;

/** 规则评分。不预测打开率，也不承诺流量。超长标题仍保留，只标超出上限。 */
export function scoreTitles(titles: string[], platform?: string): { scores: TitleScore[]; disclaimer: string } {
  const xhs = titleLimitFor(platform) === XHS_TITLE_LIMIT;
  const scores = titles.slice(0, 5).map((raw) => {
    const title = raw.trim();
    const length = titleCharCount(title);
    const overLimit = xhs && length > XHS_TITLE_LIMIT;
    return {
      title,
      length,
      absolute: ABSOLUTE.test(title),
      question: /[？?]/.test(title),
      hasDigit: /\d/.test(title),
      overLimit,
      note: overLimit
        ? `超出小红书标题上限 ${XHS_TITLE_LIMIT} 字。按长度、绝对化用语、问句和数字四项规则计，不代表流量`
        : '按长度、绝对化用语、问句和数字四项规则计，不代表流量',
    };
  });
  return { scores, disclaimer: '这是规则评分，不预测打开率，也不承诺流量。' };
}
