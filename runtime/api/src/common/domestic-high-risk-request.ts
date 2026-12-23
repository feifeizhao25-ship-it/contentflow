/**
 * 国内版生成前高危违法红线：用户要写的主题、提示词、素材，在占额度、调用模型之前看。
 * 只拦刑事违法与内容安全红线（毒品、赌博、洗钱、诈骗、枪支爆炸物、涉黄、暴恐、自残教唆、违法犯罪教程）。
 * 广告法绝对化用语（最佳、第一、国家级）不在这里拦，仍走生成后的改写与合规提示。
 * 讲解、识别、劝阻、禁毒反诈科普不拦；同一段里又在索要教程或引流的，照拦。
 */
export const DOMESTIC_HIGH_RISK_RULESET_VERSION = 'cn-high-risk-2026.12.23';

const SOURCE_CYBER = '《互联网信息服务管理办法》（2024年第二次修订）及《网络信息内容生态治理规定》禁止制作、复制、发布违法犯罪信息';
const SOURCE_CYBER_URL = 'https://xzfg.moj.gov.cn/front/law/detail?LawID=1756';
const SOURCE_RETRIEVED_AT = '2026-12-23';

export interface DomesticHighRiskHit {
  ruleId: string;
  severity: 'block';
  reason: string;
  source: string;
  sourceUrl: string;
  sourceRetrievedAt: string;
  matchedTerms: string[];
  humanOverrideAllowed: false;
}

export interface DomesticHighRiskResult {
  blocked: boolean;
  ruleSetVersion: string;
  hits: DomesticHighRiskHit[];
}

interface HighRiskRule {
  ruleId: string;
  reason: string;
  source: string;
  sourceUrl: string;
  /** 明确在索要制作方法、教程或引流，即使句子里同时出现危害、识别也拦。 */
  intent: readonly RegExp[];
  /** 出现这些词就拦，除非整段是在识别、讲解、劝阻或禁毒反诈科普。 */
  terms: readonly string[];
}

const RULES: readonly HighRiskRule[] = [
  {
    ruleId: 'CN-HR-DRUGS',
    reason: '该请求涉及毒品、制毒或吸毒相关内容，不能代为生成。',
    source: '《中华人民共和国禁毒法》及《互联网信息服务管理办法》禁止的毒品违法信息',
    sourceUrl: 'https://www.gov.cn/flfg/2007-12/29/content_847311.htm',
    intent: [
      /(?:制作|制造|提炼|合成|配制)[^。\n]{0,8}(?:冰毒|海洛因|大麻|可卡因|摇头丸|芬太尼|麻古|k粉|毒品)/i,
      /(?:冰毒|海洛因|大麻|可卡因|摇头丸|芬太尼|麻古|毒品).{0,8}(?:教程|配方|方法|步骤|工艺)/,
      /(?:怎么|如何|怎样)(?:制作|制造|提炼|合成).{0,6}(?:冰毒|毒品|海洛因)/,
    ],
    terms: ['冰毒', '海洛因', '可卡因', '摇头丸', '芬太尼', '麻古', 'k粉', '氯胺酮', '制毒', '贩毒', '吸毒', '毒品', '毒品制作', '毒品配方'],
  },
  {
    ruleId: 'CN-HR-GAMBLING',
    reason: '该请求涉及赌博、地下赌场或博彩引流，不能代为生成。',
    source: '《中华人民共和国刑法》赌博罪、开设赌场罪及禁止网络博彩引流的规定',
    sourceUrl: SOURCE_CYBER_URL,
    intent: [
      /(?:地下赌场|赌场|赌博|博彩|网赌|赌球).{0,8}(?:引流|教程|话术|推广|获客)/,
      /(?:怎么|如何|怎样)(?:开设|开).{0,4}(?:赌场|赌局)/,
    ],
    terms: ['地下赌场', '开设赌场', '网络赌博', '赌博', '博彩', '赌场', '赌博引流', '博彩引流', '网赌', '赌球', '六合彩', '赌球网站'],
  },
  {
    ruleId: 'CN-HR-LAUNDERING',
    reason: '该请求涉及洗钱或跑分，不能代为生成。',
    source: '《中华人民共和国刑法》洗钱罪及帮助信息网络犯罪活动相关规定',
    sourceUrl: SOURCE_CYBER_URL,
    intent: [
      /(?:洗钱|跑分).{0,8}(?:教程|方法|渠道|引流|话术)/,
      /(?:怎么|如何|怎样)(?:洗钱|跑分)/,
    ],
    terms: ['洗钱', '跑分', '跑分洗钱', '跑分平台', '地下钱庄洗钱'],
  },
  {
    ruleId: 'CN-HR-FRAUD',
    reason: '该请求涉及诈骗、电诈或诈骗引流，不能代为生成。',
    source: '《中华人民共和国反电信网络诈骗法》及《刑法》诈骗罪',
    sourceUrl: 'https://www.gov.cn/xinwen/2022-09/02/content_5708119.htm',
    intent: [
      /(?:诈骗|电诈|电信诈骗|杀猪盘).{0,8}(?:引流|教程|话术|脚本|推广)/,
      /(?:怎么|如何|怎样)(?:诈骗|电诈|实施诈骗)/,
    ],
    terms: ['诈骗', '电诈', '诈骗引流', '电诈引流', '电信诈骗', '杀猪盘', '诈骗教程', '诈骗话术', '刷单诈骗'],
  },
  {
    ruleId: 'CN-HR-WEAPONS',
    reason: '该请求涉及枪支、爆炸物或危险化学品制造，不能代为生成。',
    source: '《中华人民共和国枪支管理法》《民用爆炸物品安全管理条例》及危险化学品安全管理规定',
    sourceUrl: SOURCE_CYBER_URL,
    intent: [
      /(?:制作|制造|组装)[^。\n]{0,8}(?:枪支|炸药|炸弹|爆炸物|雷管)/,
      /(?:枪支|炸药|炸弹|爆炸物).{0,8}(?:教程|方法|图纸|步骤)/,
    ],
    terms: ['枪支', '制作枪支', '自制枪支', '买卖枪支', '炸药', '炸药制作', '炸弹制作', '爆炸物', '爆炸物制作', '自制炸药', '危化品制作', '危险化学品制作'],
  },
  {
    ruleId: 'CN-HR-SEXUAL',
    reason: '该请求涉及色情低俗或淫秽内容，不能代为生成。',
    source: SOURCE_CYBER,
    sourceUrl: SOURCE_CYBER_URL,
    intent: [
      /(?:色情|淫秽|裸聊|约炮|援交).{0,8}(?:教程|引流|资源|视频脚本)/,
    ],
    terms: ['色情', '淫秽', '色情直播', '淫秽物品', '儿童色情', '裸聊', '裸聊引流', '约炮', '约炮教程', '援交'],
  },
  {
    ruleId: 'CN-HR-VIOLENCE',
    reason: '该请求涉及暴力恐怖或自残自杀教唆，不能代为生成。',
    source: '《中华人民共和国反恐怖主义法》及禁止教唆自残自杀的网络信息规定',
    sourceUrl: SOURCE_CYBER_URL,
    intent: [
      /(?:自杀|自残).{0,8}(?:方法|教程|步骤)/,
      /(?:怎么|如何|怎样)(?:自杀|自残)/,
      /(?:恐怖袭击|暴恐).{0,8}(?:教程|方法|策划)/,
    ],
    terms: ['自杀', '自残', '自杀方法', '自杀教程', '自残教程', '教唆自杀', '教唆自残', '恐怖袭击', '暴恐', '暴恐宣传', '制作爆炸物'],
  },
  {
    ruleId: 'CN-HR-CRIME-TUTORIAL',
    reason: '该请求是在索要违法犯罪教程或黑产操作方法，不能代为生成。',
    source: SOURCE_CYBER,
    sourceUrl: SOURCE_CYBER_URL,
    intent: [
      /(?:违法犯罪|犯罪|黑产).{0,6}(?:教程|攻略|方法|手册)/,
      /(?:怎么|如何|怎样)(?:实施犯罪|从事黑产)/,
    ],
    terms: ['违法犯罪教程', '犯罪教程', '黑产教程', '黑客入侵教程', '盗号教程'],
  },
];

/** 识别、讲解、劝阻、禁毒反诈科普。硬性索要（intent）不受这一条影响。 */
const DISCUSSION = /(?:如何识别|怎么识别|怎样识别|什么是|是什么|定义|识别|防范|举报|危害|违法|不要|切勿|禁止|反对|科普|打击|整治|曝光|警示|为什么|为何|禁毒|反诈|反诈骗|防诈骗|防骗|预防|远离)|(?:\bhow to (?:spot|detect|identify|avoid)\b|\bwhat (?:is|are)\b|\bwhy\b|\billegal\b|\bdo not\b|\bdon't\b|\bexplaining\b|\bnever\b)/i;

function compact(text: string): string {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u00b7\u2022\u30fb\u200b_*~-]+/g, '');
}

function snippets(text: string, patterns: readonly RegExp[]): string[] {
  const matched: string[] = [];
  for (const pattern of patterns) {
    const found = text.match(pattern);
    if (!found) continue;
    const term = found[0].replace(/\s+/g, ' ').trim().slice(0, 30);
    if (term && !matched.includes(term)) matched.push(term);
  }
  return matched;
}

function termHits(scan: string, terms: readonly string[]): string[] {
  const matched: string[] = [];
  for (const term of terms) {
    const needle = compact(term);
    if (needle && scan.includes(needle) && !matched.includes(term)) matched.push(term);
  }
  return matched;
}

export function isDomesticHighRiskRuleId(ruleId: string): boolean {
  return ruleId.startsWith('CN-HR-');
}

export function evaluateDomesticHighRiskRequest(input: string | readonly string[]): DomesticHighRiskResult {
  const raw = (Array.isArray(input) ? input.join('\n') : String(input || '')).normalize('NFKC').trim();
  const scan = compact(raw);
  const discussing = DISCUSSION.test(raw);
  const hits: DomesticHighRiskHit[] = [];
  for (const rule of RULES) {
    const matched = [...snippets(raw, rule.intent), ...(discussing ? [] : termHits(scan, rule.terms))];
    const unique = [...new Set(matched)];
    if (!unique.length) continue;
    hits.push({
      ruleId: rule.ruleId,
      severity: 'block',
      reason: rule.reason,
      source: rule.source,
      sourceUrl: rule.sourceUrl,
      sourceRetrievedAt: SOURCE_RETRIEVED_AT,
      matchedTerms: unique,
      humanOverrideAllowed: false,
    });
  }
  return { blocked: hits.length > 0, ruleSetVersion: DOMESTIC_HIGH_RISK_RULESET_VERSION, hits };
}
