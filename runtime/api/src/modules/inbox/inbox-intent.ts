import type { InboxIntent } from './inbox.constants';

const SPAM = /(加微信|加v|加V|免费领取|兼职日结|点击链接|http:\/\/|https:\/\/|www\.|刷单|代开发票|贷款秒下)/i;
const NEGATIVE = /(骗子|垃圾|差评|投诉|退款|虚假|骗人|举报|太差|恶心|坑人|维权)/;
const HIGH_INTENT = /(多少钱|怎么买|如何购买|合作|报价|咨询|想了解|报名|下单|求链接|怎么联系|课程费用|可以试用|预约)/;

/** 按正文规则分级。不调用外部模型，也不根据分级自动回复。 */
export function classifyInboxIntent(body: string): InboxIntent {
  const text = String(body || '').trim();
  if (!text) return 'normal';
  if (SPAM.test(text)) return 'spam';
  if (NEGATIVE.test(text)) return 'negative';
  if (HIGH_INTENT.test(text)) return 'high_intent';
  return 'normal';
}
