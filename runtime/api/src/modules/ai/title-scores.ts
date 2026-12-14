export interface TitleScore {
  title: string;
  length: number;
  absolute: boolean;
  question: boolean;
  hasDigit: boolean;
  note: string;
}

const ABSOLUTE = /国家级|最高级|最佳|第一/;

/** 规则评分。不预测打开率，也不承诺流量。 */
export function scoreTitles(titles: string[]): { scores: TitleScore[]; disclaimer: string } {
  const scores = titles.slice(0, 5).map((raw) => {
    const title = raw.trim();
    return {
      title,
      length: [...title].length,
      absolute: ABSOLUTE.test(title),
      question: /[？?]/.test(title),
      hasDigit: /\d/.test(title),
      note: '按长度、绝对化用语、问句和数字四项规则计，不代表流量',
    };
  });
  return { scores, disclaimer: '这是规则评分，不预测打开率，也不承诺流量。' };
}
