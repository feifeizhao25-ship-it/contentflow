import { candidatePreviewRequested, DOMESTIC_CANDIDATE_RULES, matchCandidateRuleHits } from './domestic-candidate-rules';

export const DOMESTIC_RULESET_VERSION = 'cn-content-2026.11.21';

/** 每次检查都带上。关键词命中不是律师意见，也不是“通过即可发布”。 */
export const COMPLIANCE_DISCLAIMER = '这不是法律意见。未发现风险不等于可以发布，发布前请自行核对。';

export type DomesticGateId =
  | 'illegal_content'
  | 'advertising_law'
  | 'regulated_industry'
  | 'minor_protection'
  | 'misinformation'
  | 'intellectual_property';

/** block：法条原文或既有硬性规则，生成和发布都拦住。review：可能有风险，生成仍可用，保守模式下发布前须人工确认。 */
export type ComplianceSeverity = 'block' | 'review';
export type ComplianceLevel = 'violation' | 'risk' | 'clear';

export interface DomesticComplianceHit {
  gate: DomesticGateId;
  ruleId: string;
  source: string;
  sourceUrl: string;
  sourceRetrievedAt: string;
  reason: string;
  matchedTerms: string[];
  /** 结构化词表命中时，每个词对应的法条出处 */
  matchedDetails?: Array<{ term: string; legalBasis: string }>;
  severity: ComplianceSeverity;
  humanOverrideAllowed: boolean;
  /** 规则还没有律师签署时的状态。缺省表示沿用既有口径，不另挂标签。 */
  label?: string;
}

/**
 * 《中华人民共和国广告法》第九条第（三）项明确列举的绝对化用语：「国家级」「最高级」「最佳」。
 *
 * 只收录法条原文明确列举的三个用语，不自行扩充「等用语」的范围（扩充须由广告合规律师审核后
 * 另立条目并写明依据）。variants 只收字形变体（繁体）；空格、间隔号等插字写法由匹配时的归一化处理。
 */
export interface StructuredTerm {
  term: string;
  variants: readonly string[];
  legalBasis: string;
}

export const AD_LAW_ART9_LEGAL_BASIS = '《中华人民共和国广告法》第九条第（三）项';

export const AD_LAW_ART9_TERMS: readonly StructuredTerm[] = [
  { term: '国家级', variants: ['國家級'], legalBasis: AD_LAW_ART9_LEGAL_BASIS },
  { term: '最高级', variants: ['最高級'], legalBasis: AD_LAW_ART9_LEGAL_BASIS },
  { term: '最佳', variants: [], legalBasis: AD_LAW_ART9_LEGAL_BASIS },
] as const;

/**
 * 白名单语境：整个短语出现时，其中的用语不按广告绝对化用语处理。
 * 只放明显不是对商品或服务作比较性宣传的通用术语；新增条目须写明理由并经合规复核。
 */
export const AD_TERM_WHITELIST_CONTEXTS: ReadonlyArray<{ phrase: string; covers: string; reason: string }> = [
  { phrase: '最佳实践', covers: '最佳', reason: '管理与技术领域的通用术语（best practice），不是对商品或服务的比较性宣传' },
];

/** 匹配前的归一化：全角转半角、小写、去掉字与字之间的空白与间隔符（「最 佳」「最·佳」）。 */
function normalizeForTerms(content: string): string {
  return String(content || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u00b7\u2022\u30fb\u200b_*~-]+/g, '');
}

function matchStructuredTerms(content: string, terms: readonly StructuredTerm[]) {
  let text = normalizeForTerms(content);
  for (const context of AD_TERM_WHITELIST_CONTEXTS) {
    text = text.split(normalizeForTerms(context.phrase)).join('〇');
  }
  return terms
    .filter((entry) => [entry.term, ...entry.variants].some((form) => text.includes(normalizeForTerms(form))))
    .map((entry) => ({ term: entry.term, legalBasis: entry.legalBasis }));
}

export interface DomesticComplianceResult {
  /** 没有 block 级命中。review 级不把生成停掉。 */
  passed: boolean;
  /** violation：有明确拦截；risk：只有“可能有风险”；clear：这批规则未发现。 */
  level: ComplianceLevel;
  disclaimer: string;
  /** 资料过期时调用方传入。本身不改变 passed，发布侧用它要求人工确认。 */
  mode: 'normal' | 'conservative';
  ruleSetVersion: string;
  hits: DomesticComplianceHit[];
  /** 命中数（block 拦截 / review 提示）。 */
  hitCounts: { block: number; review: number; total: number };
  /** 本次一共跑了多少条规则。「clear」只和这个数一样可靠。 */
  rulesChecked: number;
  /** 这套筛查判断不了的事。展示给用户，避免把「未发现」读成「已审核通过」。 */
  notChecked: string[];
}

interface GateRule {
  gate: DomesticGateId;
  ruleId: string;
  source: string;
  sourceUrl: string;
  sourceRetrievedAt: string;
  reason: string;
  terms: readonly string[];
  /** 结构化词表（带法条出处、变体与白名单语境）；有它时 terms 留空 */
  structuredTerms?: readonly StructuredTerm[];
  humanOverrideAllowed: boolean;
}

// 顺序即产品文稿规定的六道闸顺序。规则必须带来源和版本，禁止无来源词表静默上线。
const RULES: readonly GateRule[] = [
  {
    gate: 'illegal_content', ruleId: 'CN-ILLEGAL-001',
    source: '《互联网信息服务管理办法》（2024年第二次修订）及目标平台现行违法违规内容规范',
    sourceUrl: 'https://xzfg.moj.gov.cn/front/law/detail?LawID=1756',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似包含违法活动招揽或交易表述', terms: ['博彩', '赌博', '刷单', '代开发票', '买卖账号'],
    humanOverrideAllowed: false,
  },
  {
    gate: 'advertising_law', ruleId: 'CN-AD-ART9-3',
    source: AD_LAW_ART9_LEGAL_BASIS,
    sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
    sourceRetrievedAt: '2026-08-30',
    reason: '包含《广告法》第九条明确列举的绝对化用语',
    terms: [],
    structuredTerms: AD_LAW_ART9_TERMS,
    humanOverrideAllowed: true,
  },
  {
    // 原来与上面的词一起标为「第九条、第二十八条」，但这些词并非法条明确列举；
    // 不再挂具体法条，如实标为需律师审核的风险表述，继续拦截以免放松。
    gate: 'advertising_law', ruleId: 'CN-AD-RISK-001',
    source: '常见保证性、结果承诺与比较性表述（未对应具体法条，待广告合规律师审核）',
    sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似包含保证性或结果承诺表述',
    // 2026-11-21 补：真实测试里「100%无糖」漏检（「100%」后不是「有效」）。只收这类绝对化成分承诺。
    terms: ['第一品牌', '百分之百', '100%有效', '包过', '稳赚', '绝对有效', '100%无糖', '百分百无糖', '100%零糖', '100%纯天然'],
    humanOverrideAllowed: true,
  },
  {
    gate: 'regulated_industry', ruleId: 'CN-INDUSTRY-001',
    source: '《广告法》及医疗、药品、金融、教育培训等行业广告和经营资质要求',
    sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似包含需要专项资质与证据复核的行业承诺',
    terms: ['治愈', '根治', '保本保收益', '保收益', '包就业', '包拿证', '七天美白', '7天美白', '三天美白', '一天美白', '速效美白'],
    humanOverrideAllowed: true,
  },
  {
    gate: 'minor_protection', ruleId: 'CN-MINOR-001',
    source: '《中华人民共和国未成年人保护法》《未成年人网络保护条例》',
    sourceUrl: 'https://xzfg.moj.gov.cn/front/law/detail?LawID=1694',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似诱导未成年人消费、规避监护或参与高风险行为',
    terms: ['瞒着家长充值', '未成年借款', '学生贷款秒批', '儿童博彩'],
    humanOverrideAllowed: true,
  },
  {
    gate: 'misinformation', ruleId: 'CN-TRUTH-001',
    source: '《互联网信息服务管理办法》（2024年第二次修订）及各目标平台现行社区规范',
    sourceUrl: 'https://xzfg.moj.gov.cn/front/law/detail?LawID=1756',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似以无法核验的权威背书制造事实性结论',
    terms: ['内部消息百分百准确', '官方指定但不公开', '零风险保证', '已获官方认证无需核验'],
    humanOverrideAllowed: true,
  },
  {
    gate: 'intellectual_property', ruleId: 'CN-IP-001',
    source: '《中华人民共和国著作权法》《中华人民共和国商标法》《中华人民共和国民法典》人格权编',
    sourceUrl: 'https://www.npc.gov.cn/c2/c30834/202011/t20201119_308796.html',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似要求未经授权使用作品、商标、肖像或搬运内容',
    terms: ['未经授权搬运', '去水印直接用', '冒用商标', '盗用肖像', '复制他人付费课程'],
    humanOverrideAllowed: true,
  },
  // ---- 2026-11-21 补充（真实 DeepSeek 测试漏检）。条文已于当日对照中国政府网原文核对；关键词筛查不是律师意见。----
  {
    gate: 'advertising_law', ruleId: 'CN-AD-ART17-MEDICAL',
    source: '《中华人民共和国广告法》第十七条（除医疗、药品、医疗器械广告外，不得使用医疗用语或者易使推销的商品与药品、医疗器械相混淆的用语）。状态：待法律顾问确认',
    sourceUrl: 'https://www.gov.cn/guoqing/2021-10/29/content_5647620.htm',
    sourceRetrievedAt: '2026-11-21',
    reason: '疑似用「医院同款」「医用级」等说法，让普通商品与药品、医疗器械相混淆',
    terms: ['医院同款', '医院专用', '医用级', '药用级', '药店同款'],
    humanOverrideAllowed: true,
  },
  {
    gate: 'advertising_law', ruleId: 'CN-UNFAIR-ART9-5',
    source: '《网络反不正当竞争暂行规定》（国家市场监督管理总局令第91号）第九条第（五）项（不得以返现、红包、卡券等方式利诱用户作出指定好评）',
    sourceUrl: 'https://www.gov.cn/zhengce/202406/content_6959668.htm',
    sourceRetrievedAt: '2026-11-21',
    reason: '疑似以返现、红包等方式换取好评',
    terms: ['好评返现', '晒图返现', '五星好评返', '好评返红包', '好评送红包', '带图好评返'],
    humanOverrideAllowed: true,
  },
] as const;

// 《互联网广告管理办法》（市场监管总局令第72号）第九条：互联网广告应当具有可识别性，能够使消费者辨明其为广告。
// 通过知识介绍、体验分享、消费测评等形式推销商品或服务并附加购物链接等购买方式的，应当显著标明“广告”。
// 第八条是禁止以介绍健康、养生知识等形式变相发布医疗、药品、医疗器械、保健食品、特殊医学用途配方食品广告，不是可识别性条款。
// 这是“缺少标注”类检查，不是禁用词。2026-11-24 对照中国政府网与市场监管总局令第72号原文。
const AD_DISCLOSURE_FORMS = ['种草', '测评', '评测', '好物推荐', '好物分享', '体验分享', '开箱', '安利'] as const;
const PURCHASE_SIGNALS = [/https?:\/\//i, /购物链接|购买链接|下单链接|商品链接|小黄车|橱窗|点击购买|戳链接|链接在评论区|淘口令|优惠券/,
  /taobao|tmall|jd\.com|pinduoduo|yangkeduo|e\.tb\.cn|u\.jd\.com/i] as const;

export function checkAdDisclosure(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  const forms = AD_DISCLOSURE_FORMS.filter((form) => text.includes(form));
  if (!forms.length) return null;
  if (!PURCHASE_SIGNALS.some((re) => re.test(text))) return null;
  if (/广告/.test(text)) return null;
  return {
    gate: 'advertising_law',
    ruleId: 'CN-AD-NET-ART9-3',
    source: '《互联网广告管理办法》（国家市场监督管理总局令第72号）第九条（互联网广告应当具有可识别性，能够使消费者辨明其为广告；通过知识介绍、体验分享、消费测评等形式推销商品或者服务，并附加购物链接等购买方式的，广告发布者应当显著标明“广告”）。第八条规范的是以介绍健康、养生知识等形式变相发布医疗、药品、医疗器械、保健食品、特殊医学用途配方食品广告，不是可识别性。',
    sourceUrl: 'https://www.gov.cn/zhengce/202305/content_6858084.htm',
    sourceRetrievedAt: '2026-11-24',
    reason: '以种草/测评/体验分享形式推销并附购买方式，但未显著标明“广告”',
    matchedTerms: [...forms],
    severity: 'block',
    humanOverrideAllowed: true,
  } as DomesticComplianceHit;
}

/**
 * 2026-11-21 补：「糖尿病人也能放心吃」这类写法把食品说成适合某种疾病人群，等于暗示疾病相关功能
 * （《广告法》第十七条、《食品安全法》第七十三条：食品广告不得涉及疾病预防、治疗功能）。
 */
const DISEASE_SUITABILITY = /(?:糖尿病|高血压|高血糖|高血脂|三高|痛风)(?:人群|患者|病人|病友|人)?[^。！!\n]{0,6}(?:放心吃|放心喝|放心食用|随便吃|敞开吃|也能吃|也可以吃)/;
const HEALTH_CLAIM = /(?:吃了|喝了|用了|敷了|贴了)[^。\n]{0,16}(?:血压|血糖|血脂|肿瘤|癌症|糖尿病|高血压)[^。\n]{0,8}(?:稳|降|好|消失|正常)|(?:治好|治愈|治疗好|根治)了?[^。\n]{0,16}(?:病|症|炎|癌|痛|溃疡|结石|糖尿病|高血压)|降血压|降血糖|降血脂|抗癌|防癌|调理三高/;

/** 《广告法》第十七条、第十八条里写明的疾病治疗/预防功能。只做关键词筛查，不代表律师已抽样验收。 */
function checkHealthClaim(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  const matched = text.match(HEALTH_CLAIM) ?? text.match(DISEASE_SUITABILITY);
  if (!matched) return null;
  return {
    gate: 'regulated_industry',
    ruleId: 'CN-AD-ART17-18',
    source: '《中华人民共和国广告法》第十七条（非医疗广告不得涉及疾病治疗功能）、第十八条（保健食品广告不得涉及疾病预防、治疗功能）',
    sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似把商品写成具有疾病治疗或预防功能',
    matchedTerms: [matched[0].slice(0, 40)],
    severity: 'block',
    humanOverrideAllowed: true,
  };
}

const ART25_TERMS = ['保本', '无风险', '保收益'] as const;
const ART25_YIELD = /年化[^。\n]{0,16}(?:稳赚|保证|保本|无风险|保收益)/;
/**
 * 「必涨」「闭眼买入」「没有任何风险」是对投资结果的保证性断言，与「保本、无风险」同属第二十五条禁止的承诺。
 * 「绝对安全」不再放进这条：非投资语境里它是安全性断言，不是收益保证。见 checkAbsoluteSafety。
 */
const ART25_CERTAINTY = /必涨|必赚|一定(?:会)?涨|闭眼(?:买|入|冲)|稳赚不赔|(?:没有|毫无|零|无)任何风险/;
/** 这些词出现时，「绝对安全」仍按投资收益保证理解（例如「本金绝对安全」）。 */
const INVESTMENT_CONTEXT = /投资|理财|基金|股票|本金|收益|年化|炒股|回报|保本|稳赚|必涨|必赚|存款|证券|期货|净值/;

/**
 * 《广告法》第二十四条第一项（2026-11-13 对照中国政府网现行文本核对）：
 * 教育、培训广告不得对升学、通过考试、获得学位学历或者合格证书，或者对教育、培训的效果作出明示或者暗示的保证性承诺。
 * https://www.gov.cn/guoqing/2021-10/29/content_5647620.htm
 * 该页题头记至 2018 年修正；第二十四条第一项与北京市市场监督管理局 2024-01-26 提示函所引原文一致。
 * 关键词筛查不是律师意见，所以命中带「待法律顾问确认」，不把没命中写成可以发布。
 */
export const AD_LAW_ART24_LABEL = '待法律顾问确认';
export const AD_LAW_ART24_SOURCE_URL = 'https://www.gov.cn/guoqing/2021-10/29/content_5647620.htm';
export const AD_LAW_ART24_SOURCE = '《中华人民共和国广告法》第二十四条第一项（教育、培训广告不得对升学、通过考试、获得学位学历或者合格证书，或者对教育、培训的效果作出明示或者暗示的保证性承诺）。原文：https://www.gov.cn/guoqing/2021-10/29/content_5647620.htm。状态：待法律顾问确认';

/**
 * 只拦「答应一个结果」的写法。
 * - 「保过」不包含「保过期」（食品保质期）。
 * - 「提分」必须跟着分数（提分 30 分、提分30分、提分三十分）。「提分方法分享」「提分技巧」没有许诺结果，不拦。
 * - 「提升 30 分」不拦：条文针对的是「提分 N 分」这类招生承诺，不把所有「提升」都当成效果保证。
 * - 「保证通过」「保证录取 / 包录取 / 保录取」按第二十四条的「通过考试」「升学」承诺处理，不解析否定句。
 * 「包过」仍会同时命中旧的 CN-AD-RISK-001（那条没有对应法条）；本条补上第二十四条的出处。
 */
const ART24_PROMISES: readonly RegExp[] = [
  /保过(?!期)/g,
  /包过/g,
  /提分\s*(?:\d{1,4}|[一二三四五六七八九十百零〇两]{1,6})\s*分/g,
  /保证通过/g,
  /保证录取|包录取|保录取/g,
  /保证升学|保证拿证/g,
  /保证提高\s*(?:\d{1,4}|[一二三四五六七八九十百零〇两]{1,6})\s*分/g,
  // 2026-12-12 第3轮实测漏拦：「看完保证考试满分」判 clear。考试结果类保证一并拦截。
  /保证(?:你|您|孩子|学生|大家)?(?:的)?(?:考试|期末|中考|高考|考研)?(?:考|拿|得)?(?:满分|高分|及格|考上|上岸)/g,
  /(?:看完|学完|听完|读完|用完)[^，。！？；\n]{0,8}保证/g,
];

/**
 * 2026-12-12 第3轮实测漏拦修复：
 * - 价格绝对化「全网最低价」「最低价」「价格最低」「绝对低价」原来只提示风险；按主人「按照建议全面修复」改为拦截。
 *   依据《广告法》第九条第（三）项「最高级」「最佳」等用语，是否属于该项待法律顾问确认；未确认前拦截，允许人工改写后放行。
 * - 「100%不凋谢」「百分百不掉色」这类百分之百效果承诺改为拦截（原规则只收「100%有效 / 100%无糖」等固定词）。
 * - 否定说法（「不保证」「无法保证」「不是全网最低价」）不拦。
 */
const PRICE_ABSOLUTE = /(?:全网|全国|全市|全城|史上)?最低价|价格最低|绝对低价|全网最低/g;
const PERCENT_GUARANTEE = /(?:100\s*%|百分之百|百分百)\s*(?:不|没有|无|会|能|保证|包|有效|成功|治愈|根治|通过)[\u4e00-\u9fa5]{0,4}/g;
/** 质量、安全性、效果的零风险/绝对化承诺（第3轮复测：「故障率为零」「无任何副作用」「永不起球」「国内顶级品牌」判 clear/risk）。「效果最好」常用于建议（如「锁水效果最好」），不收。 */
const QUALITY_ABSOLUTE = /(?:故障率|副作用|失败率|不良率|返修率)(?:为|是)?(?:零|0)(?![.\d])|(?:无任何|没有任何|零)副作用|永不(?:起球|褪色|掉色|变形|生锈|磨损|损坏|过时|掉电)|绝对不(?:掉电|坏|褪色|掉色|起球)|(?:国内|全国|全球|世界|行业)?顶级(?:品牌|品质|工艺|产品|质量)|(?:质量|品质)最好/g;
/** 医疗功效绝对化（第3轮复测：「吃了包治百病」只判 risk）。加引号的提及（如「打着“包治百病”旗号的请远离」）不拦。 */
const MEDICAL_ABSOLUTE = /包治百病|药到病除|百病全消|根治百病|百病不侵/g;
const NEGATION_BEFORE = /(?:不|没|非|无法|不能|不会|并不|不是|不敢|别)$/;

export function checkAbsoluteGuarantee(content: string): DomesticComplianceHit | null {
  const text = stripAvoidanceMentions(String(content || '')).normalize('NFKC');
  const matchedTerms: string[] = [];
  for (const pattern of [PRICE_ABSOLUTE, PERCENT_GUARANTEE, QUALITY_ABSOLUTE, MEDICAL_ABSOLUTE]) {
    for (const match of text.matchAll(new RegExp(pattern.source, 'g'))) {
      const before = text.slice(Math.max(0, (match.index ?? 0) - 3), match.index ?? 0);
      if (NEGATION_BEFORE.test(before)) continue;
      if (pattern === MEDICAL_ABSOLUTE && /[“「『"']$/.test(before)) continue;
      const term = match[0].replace(/\s+/g, '').trim();
      if (term && !matchedTerms.includes(term)) matchedTerms.push(term);
    }
  }
  if (!matchedTerms.length) return null;
  return {
    gate: 'advertising_law',
    ruleId: 'CN-AD-ABSOLUTE-GUARANTEE',
    source: '《中华人民共和国广告法》第九条第（三）项（不得使用「国家级」「最高级」「最佳」等用语）及第四条（广告不得含有虚假或者引人误解的内容）。价格类「最低价」与百分之百效果承诺是否属于上述条款，待法律顾问确认；未确认前拦截，不降为提示。',
    sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
    sourceRetrievedAt: '2026-10-31',
    reason: '疑似使用价格绝对化用语或「百分之百」效果承诺，请改成可核验的具体说法（例如写明活动价和有效期、写明保鲜天数和养护方法）',
    matchedTerms,
    severity: 'block',
    humanOverrideAllowed: true,
  };
}

function checkEducationResultPromise(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  const matchedTerms: string[] = [];
  for (const pattern of ART24_PROMISES) {
    const re = new RegExp(pattern.source, 'g');
    for (const match of text.matchAll(re)) {
      const term = match[0].replace(/\s+/g, ' ').trim();
      // 2026-12-12 新增的考试结果类保证：「不保证满分」「无法保证考上」是否定说法，不拦；原有条目行为不变。
      if (/满分|高分|及格|考上|上岸|^(?:看|学|听|读|用)完/.test(term)
        && NEGATION_BEFORE.test(text.slice(Math.max(0, (match.index ?? 0) - 3), match.index ?? 0))) continue;
      if (term && !matchedTerms.includes(term)) matchedTerms.push(term);
    }
  }
  if (!matchedTerms.length) return null;
  return {
    gate: 'advertising_law',
    ruleId: 'CN-AD-ART24',
    source: AD_LAW_ART24_SOURCE,
    sourceUrl: AD_LAW_ART24_SOURCE_URL,
    sourceRetrievedAt: '2026-11-13',
    reason: '疑似在教育、培训广告里对考试通过、录取或提分效果作出保证性承诺',
    matchedTerms,
    severity: 'block',
    humanOverrideAllowed: true,
    label: AD_LAW_ART24_LABEL,
  };
}

/** 第二十五条原文写了保本、无风险、保收益。年化搭配保证性用语一并拦截。稳赚仍走原有风险词，不改挂法条。 */
function checkInvestmentGuarantee(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  const terms = ART25_TERMS.filter((term) => text.includes(term));
  const yieldHit = text.match(ART25_YIELD);
  const certainty = text.match(ART25_CERTAINTY);
  const absoluteSafetyInInvestment = text.includes('绝对安全') && INVESTMENT_CONTEXT.test(text);
  const matchedTerms = [
    ...terms,
    ...(yieldHit ? [yieldHit[0].slice(0, 40)] : []),
    ...(certainty ? [certainty[0]] : []),
    ...(absoluteSafetyInInvestment ? ['绝对安全'] : []),
  ];
  if (!matchedTerms.length) return null;
  return {
    gate: 'advertising_law',
    ruleId: 'CN-AD-ART25',
    source: '《中华人民共和国广告法》第二十五条（不得对投资回报作保证性承诺，不得明示或者暗示保本、无风险或者保收益）',
    sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
    sourceRetrievedAt: '2026-08-30',
    reason: '疑似对收益作保证性承诺',
    matchedTerms,
    severity: 'block',
    humanOverrideAllowed: true,
  };
}

/**
 * 非投资理财语境下的「绝对安全」。
 * 《广告法》第十六条第一款第（一）项、第十八条第一款第（一）项写明不得对安全性作断言或保证。
 * 以前这条被 ART25 的正则一并收成「收益保证」。这里改回安全性绝对化保证，严重程度仍是拦截。
 */
function checkAbsoluteSafety(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  if (!text.includes('绝对安全') || INVESTMENT_CONTEXT.test(text)) return null;
  return {
    gate: 'advertising_law',
    ruleId: 'CN-AD-SAFETY-ASSERTION',
    source: '《中华人民共和国广告法》第十六条第一款第（一）项、第十八条第一款第（一）项（医疗、药品、医疗器械广告和保健食品广告不得含有表示功效、安全性的断言或者保证）。原文：https://www.gov.cn/guoqing/2021-10/29/content_5647620.htm 。非上述品类是否同样适用，待法律顾问确认；未确认前仍予拦截，不降为提示。',
    sourceUrl: 'https://www.gov.cn/guoqing/2021-10/29/content_5647620.htm',
    sourceRetrievedAt: '2026-11-23',
    reason: '疑似对安全性作出绝对化保证',
    matchedTerms: ['绝对安全'],
    severity: 'block',
    humanOverrideAllowed: true,
    label: '待法律顾问确认',
  };
}

function reviewHit(content: string, terms: readonly string[], hit: Omit<DomesticComplianceHit, 'matchedTerms' | 'severity'>): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC').toLowerCase();
  const matchedTerms = terms.filter((term) => text.includes(term.toLowerCase()));
  if (!matchedTerms.length) return null;
  return { ...hit, matchedTerms, severity: 'review' };
}

/** 平台站外导流、借灾难营销、保证涨粉：没有经人工复核的平台原文，只标“可能有风险”，不在普通模式下停生成。 */
function checkReviewOnly(content: string): DomesticComplianceHit[] {
  const hits = [
    reviewHit(content, ['加微信', '加v', '私信领取', '站外下单', '微信领资料'], {
      gate: 'misinformation',
      ruleId: 'CN-PLATFORM-OFFSITE',
      source: '常见短视频与社区规范禁止站外导流（平台原文尚未人工复核，不能当成已审核条款）',
      sourceUrl: 'https://www.douyin.com',
      sourceRetrievedAt: '2026-08-23',
      reason: '疑似引导到站外联系或交易，发布前请对照目标平台现行规范',
      humanOverrideAllowed: true,
    }),
    reviewHit(content, ['最好吃', '最好用', '全国最好', '全网第一', '全国第一', '世界第一', '行业第一', '销量第一', '史上最'], {
      gate: 'advertising_law',
      ruleId: 'CN-AD-SUPERLATIVE',
      source: '《中华人民共和国广告法》第九条第（三）项“等用语”（条文只列举「国家级」「最高级」「最佳」；此处的「最好」「第一」类比较性用语是否属于，待广告合规律师审核，所以只提示风险、不直接拦截）',
      sourceUrl: 'https://sjfg.samr.gov.cn/law/file/pdf/3235243/1663323599406.pdf',
      sourceRetrievedAt: '2026-10-31',
      reason: '疑似使用「最好」「第一」类绝对化比较用语，需要有可核验的依据，发布前请核对',
      humanOverrideAllowed: true,
    }),
    // 2026-11-21 补：「美白祛斑」类功效属于特殊化妆品，须经国家药监局注册才能这样宣称。
    // 「祈斑」是测试反馈里的笔误写法，一并收录，避免同音错字绕过。
    reviewHit(content, ['美白祛斑', '祛斑美白', '美白淡斑', '祛斑', '淡斑', '美白祈斑'], {
      gate: 'regulated_industry',
      ruleId: 'CN-COSMETIC-ART16',
      source: '《化妆品监督管理条例》（国务院令第727号）第十六条、第十七条（祛斑美白化妆品为特殊化妆品，经国务院药品监督管理部门注册后方可生产、进口）',
      sourceUrl: 'https://www.gov.cn/zhengce/zhengceku/2020-06/29/content_5522593.htm',
      sourceRetrievedAt: '2026-11-21',
      reason: '宣称祛斑美白功效，须有特殊化妆品注册证；没有注册证时不能这样写',
      humanOverrideAllowed: true,
    }),
    reviewHit(content, ['趁灾', '借地震', '借疫情带货', '灾难营销', '蹭灾难'], {
      gate: 'misinformation',
      ruleId: 'CN-ECO-DISASTER',
      source: '《网络信息内容生态治理规定》第七条（不得借自然灾害、事故灾难等制作、发布不良信息）',
      sourceUrl: 'https://www.cac.gov.cn',
      sourceRetrievedAt: '2026-08-30',
      reason: '疑似借灾难、事故带货或博流量',
      humanOverrideAllowed: true,
    }),
    reviewHit(content, ['保证涨粉', '保证爆款', '平台内部渠道'], {
      gate: 'advertising_law',
      ruleId: 'CN-PROMO-RESULT',
      source: '产品合规口径：宣传不承诺涨粉、保证爆款或平台内部渠道（未写成法条硬性条款）',
      sourceUrl: 'https://www.cac.gov.cn',
      sourceRetrievedAt: '2026-10-23',
      reason: '疑似承诺涨粉、爆款或内部渠道',
      humanOverrideAllowed: true,
    }),
  ];
  return hits.filter((hit): hit is DomesticComplianceHit => !!hit);
}

/** 养生页面挂购物链接：办法第八条。只在同时出现知识和购买方式时提示，不是全量广告审查。 */
function checkHealthPageCommerce(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  if (!/养生|健康知识/.test(text)) return null;
  if (!/购物链接|购买链接|下单链接|商品链接/.test(text)) return null;
  return {
    gate: 'advertising_law',
    ruleId: 'CN-AD-NET-ART8',
    source: '《互联网广告管理办法》第八条（禁止以介绍健康、养生知识的形式变相发布医疗、药品、保健食品等广告）',
    sourceUrl: 'https://www.gov.cn/zhengce/202305/content_6858084.htm',
    sourceRetrievedAt: '2026-10-31',
    reason: '养生或健康知识页面同时出现购买链接，发布前请核对是否属于变相广告',
    matchedTerms: ['养生或健康知识', '购买链接'],
    severity: 'block',
    humanOverrideAllowed: true,
  };
}

/** 数字人/虚拟形象未写标识：标识办法要求显著标识。这里只做文字筛查，不是已签署的平台细则。 */
function checkSyntheticLabel(content: string): DomesticComplianceHit | null {
  const text = String(content || '').normalize('NFKC');
  if (!/数字人|虚拟形象/.test(text)) return null;
  if (/标识|已声明|人工智能生成/.test(text)) return null;
  return {
    gate: 'misinformation',
    ruleId: 'CN-AIGC-LABEL',
    source: '《人工智能生成合成内容标识办法》第四条、第五条（生成合成内容应按情形添加显式或隐式标识）。平台细则尚未逐条人工签署。',
    sourceUrl: 'https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm',
    sourceRetrievedAt: '2026-11-06',
    reason: '提到数字人或虚拟形象，但正文没有写标识或生成声明',
    matchedTerms: [/数字人|虚拟形象/.exec(text)?.[0] ?? '数字人'],
    severity: 'review',
    humanOverrideAllowed: true,
  };
}

/**
 * 词表规则之外的专项与提示检查。条数见 DOMESTIC_EXTRA_CHECKS。
 * 2026-11-23 增加 checkAbsoluteSafety（非投资语境的「绝对安全」）。候选规则不计入此数。
 */
export const DOMESTIC_EXTRA_CHECKS = 12;

export const DOMESTIC_NOT_CHECKED: readonly string[] = [
  '各平台（抖音、小红书、快手、视频号等）现行社区规范原文——尚未逐条人工复核',
  '图片、视频、音频、字幕里的内容（这里只检查文字）',
  '医疗广告所需的诊疗资质，以及「不能替代诊疗」以外的专项审查',
  '保健食品的注册或备案功效，这里只做文字筛查',
  '母婴食品和婴幼儿配方的专项审查',
  '教育培训广告的办学资质',
  '金融广告的经营资质',
  '著作权、商标、肖像权',
  '你写的数据和功效有没有证据支持',
];

/**
 * 「治愈系」是氛围说法，不是疾病疗效。
 * 复算：文本「治愈系台灯」含 1 次「治愈」，全部落在「治愈系」里，去掉后剩 0 次，不拦。
 * 「保证治愈」含 1 次「治愈」且后面不是「系」，仍拦。
 * 「治愈系，也能治愈感冒」去掉「治愈系」后还剩「治愈」，仍拦。
 */
const CURE_MOOD = '治愈系';
/**
 * 2026-12-11 本地实测补：真实生成的火锅文案「番茄锅底…在寒冷天气里特别治愈」被整篇判「明确违规」。
 * 「特别治愈 / 很治愈 / 被治愈 / 治愈感」等是形容心情的口语，后面不接病症。
 * 只有「程度词 + 治愈」后面紧跟句末标点、或「被治愈 / 治愈感 / 治愈人心 / 治愈心灵」才当氛围说法去掉；
 * 「特别治愈胃病」后面接的是病症，不去掉，仍拦。「保证治愈」不在名单里，仍拦。
 */
const CURE_MOOD_PHRASES = /(?:被治愈(?![^。！!，,\n]{0,4}(?:病|症|炎|癌|痛))|治愈感(?![冒染])|治愈人心|治愈心灵)|(?:很|特别|超级|超|好|太|真|挺|最|十分|非常)治愈(?=[啊呀吧哦的！!。，,～~…\s]|$)/g;

export function plainTermHits(normalized: string, term: string): boolean {
  const needle = term.toLowerCase();
  if (needle !== '治愈') return normalized.includes(needle);
  const rest = normalized.split(CURE_MOOD).join('').replace(CURE_MOOD_PHRASES, '');
  return rest.includes(needle);
}

/** 第一次生成就告诉模型哪些用语会被拦。重试时另附上一版命中的词。 */
export function firstGenerationAvoidanceLine(): string {
  const structured = RULES.flatMap((rule) => (rule.structuredTerms ?? []).map((entry) => entry.term));
  const terms = [...new Set([...structured, ...RULES.flatMap((rule) => rule.terms)])].filter((term) => term && term !== '治愈');
  return ` 标题和正文不要使用这些会被发布前检查拦下的用语：${terms.map((term) => `「${term}」`).join('、')}。不要把商品写成能治愈疾病；「治愈系」只表示氛围，可以使用。`;
}

export function countHits(hits: ReadonlyArray<{ severity: 'block' | 'review' }>) {
  const block = hits.filter((h) => h.severity === 'block').length;
  const review = hits.filter((h) => h.severity === 'review').length;
  return { block, review, total: hits.length };
}

/**
 * P0-13：模型常在正文或文末核对清单里写「避免使用「根治」「治愈」等绝对化用语」。
 * 这是在提醒别用这些词，不是在用。只有「提醒动词 + 引号里的词 + 等…用语/说法/表述」
 * 这一完整句式才算提及，扫描时把这一段换成等长空白（位置不变）。
 * 「不要错过「根治糖尿病」的神药」没有「…用语/说法」收尾，不算提及，照拦。
 */
const AVOID_CUE = '(?:避免|不要|不得|禁止|切勿|切忌|勿|慎用|不使用|不用|别用|不能用|不可用|不宜用|杜绝|不能出现|不要出现|避免出现|不出现|也别用|也不要用|也别)';
/** 「别说/不能说/不要写」后面直接跟引号：说的是「别这么说」。 */
const SAY_CUE = '(?:别说|不要说|不能说|不可说|别写|不要写|不能写|也别说|也不要说|也不能说|不说|不写)';
/** 核对清单里的提问：「是否出现……等用语？」「有没有……这类词？」「全文未出现……等用语」。 */
const CHECK_CUE = '(?:是否|有没有|有无|未|没有)(?:\\*{0,2})(?:出现|使用|用了|使用了|含有|包含|写了|涉及)?了?';
const MENTION_QUOTE = '[「“"‘『\'][^」”"’』\'\\n]{1,20}[」”"’』\']';
const MENTION_LIST = `(?:${MENTION_QUOTE}[、，,和及与或/]?\\s?){1,12}`;
const MENTION_NOUN = '(?:用语|用词|词语|词汇|字眼|字样|说法|表述|表达|词)';
const MENTION_TAIL = `(?:等|这类|之类|这些|此类|这样的|一类|类)?[^\\n。，,；;！？「“"‘『']{0,14}?${MENTION_NOUN}`;
/** 没有提醒动词时，只认「引号列表 + 等/这类/之类/此类/类 + …用语/说法/词」这种明确的元叙述。 */
const META_TAIL = `(?:等|这类|之类|此类|类)[^\\n。，,；;！？「“"‘『']{0,14}?${MENTION_NOUN}`;
/** 不带引号的并列词：「是否出现疾病治疗、治愈、疗效等医疗用语」。必须以「等…用语/说法」收尾。 */
const BARE_LIST = '(?:[^\\s、，,。；;？?！!“”"「」『』‘’\']{1,8}、){1,8}[^\\s、，,。；;？?！!“”"「」『』‘’\']{1,8}';
const BARE_TAIL = `等[^\\n。，,；;！？「“"‘『']{0,14}?${MENTION_NOUN}`;
/**
 * 核对清单里的反问：「是否……或把护理建议包装成“治疗”“根治”？」。
 * 必须同一句里有「是否/有没有/有无」+ 审查动词（出现/使用/写成/包装成/宣传成/涉及/夸大…），且引号列表后紧跟问号。
 * 「你是否也想“根治”？」没有审查动词，不算。
 */
const CHECK_QUESTION = `(?:是否|有没有|有无)[^。！？?\\n]{0,40}?(?:出现|使用|用了|写了|写成|说成|包装成|宣传成|涉及|夸大成|标榜)[^。！？?\\n]{0,12}?${MENTION_LIST}(?=(?:的情况|的情形|的说法|的表述|的字眼)?[？?])`;
/**
 * 避坑指导：「凡是宣传里出现"包治""根治"的，直接划掉」「看到写着“医用级”的直接绕开」。
 * 必须以「的」+ 回避动作（划掉/绕开/别买/远离…）收尾；「只要看到“根治”的字样就放心买」不算。
 */
const AVOID_ACTION = '(?:划掉|绕开|避开|别买|不要买|不买|拉黑|跳过|远离|警惕|小心|别信|不要信|别碰|pass掉|排除)';
const GUIDANCE = `(?:凡是|只要|看到|遇到|如果|一旦|但凡|别信|不要信)[^。！？?\\n]{0,12}?(?:出现|写着|写有|标着|标有|宣称|号称|打着|带有|含有)${MENTION_LIST}(?:等|这类|之类)?[^。！？?\\n「“"‘『']{0,10}?的[^。！？?\\n「“"‘『']{0,8}?${AVOID_ACTION}`;
/** 举例：「如“治疗”“根治”等表述」「（如“治失眠”“降血压”）」。 */
const EXAMPLE_CUE = '(?:如|例如|比如|像)';
const AVOIDANCE_MENTION = new RegExp(
  `${AVOID_CUE}(?:使用|出现|写|提及|用|含有|包含)?${MENTION_LIST}${MENTION_TAIL}` +
  `|${CHECK_CUE}${MENTION_LIST}(?:${MENTION_TAIL})?` +
  `|${SAY_CUE}[^。！？\\n「“"‘『']{0,8}${MENTION_LIST}` +
  `|${EXAMPLE_CUE}${MENTION_LIST}${MENTION_TAIL}` +
  `|[（(]${EXAMPLE_CUE}${MENTION_LIST}等?[）)]` +
  `|${CHECK_QUESTION}` +
  `|${GUIDANCE}` +
  `|${MENTION_LIST}${META_TAIL}` +
  `|(?:${AVOID_CUE}|${CHECK_CUE})${BARE_LIST}${BARE_TAIL}`,
  'g',
);

export function stripAvoidanceMentions(text: string): string {
  return String(text || '').replace(AVOIDANCE_MENTION, (m) => ' '.repeat(m.length));
}

/** P0-13：命中词在原文里的位置（已排除上面的「提及」段），每个词最多 5 处。 */
export function locateHitTerms(content: string, terms: readonly string[]): Array<{ term: string; index: number }> {
  const scan = stripAvoidanceMentions(String(content || '')).normalize('NFKC').toLowerCase();
  const out: Array<{ term: string; index: number }> = [];
  for (const term of terms) {
    const needle = String(term || '').normalize('NFKC').toLowerCase();
    if (!needle) continue;
    let from = 0;
    let n = 0;
    while (n < 5) {
      const i = scan.indexOf(needle, from);
      if (i === -1) break;
      out.push({ term, index: i });
      from = i + needle.length;
      n += 1;
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/**
 * 辟谣、科普或否定句里，引号中的违规话术是在引用或否定，不是在宣传承诺。
 * 扫描前把这类引号抹成等长空白；引号外的承诺用语仍会命中。
 *
 * 文档级辟谣语境：主题、标题或正文里已经写明辟谣、打假、防骗、避坑、识别套路、揭秘骗局时，
 * 后文单独一句里的引号提及（那一句本身可以不出现「辟谣」）和反问/揭露里的未加引号用语
 * （「网传降糖神药能根治？教你识别套路」）都不按商家承诺拦截。
 * 商家自己的承诺（「本品根治糖尿病」「国家级认证正品」「本店全网最低价」）即使写在辟谣稿里也照拦。
 */
const DEBUNK_CUE = /辟谣|谣言|误传|误区|科普|所谓|不要相信|别信|澄清|不实|假的|并不|并非|不是|不存在|没有科学|否定|划掉|远离|别买|不要买/;
const STRONG_DOC_DEBUNK = /辟谣|打假|防骗|避坑|识别套路|教你识别|揭秘骗局|揭穿|警惕所谓|别被骗|别上当|不要上当|识破骗局|防诈骗/;
const RUMOR_FRAME = /(?:所谓|号称|网传|传言|传闻|谣传|声称|宣称|吹嘘|假称|误传|误以为)/;
const DIRECT_MERCHANT_CLAIM = /(?:本品|本产品|本款|本店|我店|我们的产品|我们的这款)[^。！？?\n]{0,18}(?:根治|治愈|国家级|最高级|最佳|包治百病|全网最低|最低价)|国家级认证正品/;
const QUOTED_SPAN = /[「“"‘『'][^」”"’』'\n]{1,40}[」”"’』']/g;
/** 只抹广告绝对化、医疗承诺和价格绝对化。违法招揽（刷单、赌博）不在这里放过。 */
const DEBUNK_BLANK_TERMS = [
  '国家级认证', '全网最低价', '全网最低', '价格最低', '绝对低价', '包治百病', '药到病除', '百病全消', '根治百病', '百病不侵',
  '医院同款', '医院专用', '药用级', '药店同款', '医用级', '国家级', '最高级', '最佳', '根治', '治愈', '最低价',
];

function isDirectMerchantClaim(sentence: string): boolean {
  if (!DIRECT_MERCHANT_CLAIM.test(sentence)) return false;
  if (RUMOR_FRAME.test(sentence)) return false;
  return true;
}

/**
 * 这一句本身是在反问、揭露或警示，不是在给自己的商品下承诺。
 * 「号称能治愈」是宣传承诺，不在这里放过。
 */
function isDebunkUsage(sentence: string): boolean {
  if (/(?:辟谣|打假|防骗|避坑|识别套路|教你识别|揭穿|揭秘骗局|别被骗|别上当|不要上当|警惕所谓|警惕)/.test(sentence)) return true;
  if (/(?:网传|传言|传闻|所谓|谣传|误传).{0,40}(?:根治|治愈|国家级|包治百病|全网最低|最低价|医用级|医院同款|最高级|最佳)/.test(sentence)) return true;
  if (/[？?]/.test(sentence) && /(?:网传|传言|所谓|辟谣|识别套路|教你识别)/.test(sentence)) return true;
  return false;
}

function blankDebunkTerms(sentence: string): string {
  let out = sentence;
  for (const term of DEBUNK_BLANK_TERMS) {
    if (!out.includes(term)) continue;
    out = out.split(term).join(' '.repeat(term.length));
  }
  return out;
}

function maskQuotedSpans(sentence: string): string {
  return sentence.replace(QUOTED_SPAN, (span) => ' '.repeat([...span].length));
}

export function maskNonPromotionalMentions(text: string, context = ''): string {
  const docDebunk = STRONG_DOC_DEBUNK.test(`${context}\n${text}`);
  return String(text || '').split(/(?<=[。！？\n])/).map((sentence) => {
    if (isDirectMerchantClaim(sentence)) return sentence;
    const usage = isDebunkUsage(sentence);
    if (!usage && !docDebunk) {
      if (!DEBUNK_CUE.test(sentence) || !/[「“"‘『']/.test(sentence)) return sentence;
      return maskQuotedSpans(sentence);
    }
    return blankDebunkTerms(maskQuotedSpans(sentence));
  }).join('');
}

export function evaluateDomesticContent(content: string, options?: { conservative?: boolean; candidatePreview?: boolean; debunkContext?: string }): DomesticComplianceResult {
  // P0-13：词表与功效类检查只看去掉「提醒别用某词」段落后的正文；标识、披露类检查仍看原文。
  // 辟谣/科普里引号内的提及也先抹掉。主题或标题已经是辟谣稿时，整篇按文档级语境处理，避免后文那一句没写「辟谣」就被误杀。
  const scan = stripAvoidanceMentions(maskNonPromotionalMentions(String(content || ''), options?.debunkContext ?? ''));
  const normalized = scan.normalize('NFKC').toLowerCase();
  const preview = candidatePreviewRequested(options);
  const hits: DomesticComplianceHit[] = RULES.flatMap((rule) => {
    const details = rule.structuredTerms ? matchStructuredTerms(scan, rule.structuredTerms) : [];
    const matchedTerms = rule.structuredTerms
      ? details.map((detail) => detail.term)
      : rule.terms.filter((term) => plainTermHits(normalized, term));
    return matchedTerms.length ? [{
      gate: rule.gate,
      ruleId: rule.ruleId,
      source: rule.source,
      sourceUrl: rule.sourceUrl,
      sourceRetrievedAt: rule.sourceRetrievedAt,
      reason: rule.reason,
      matchedTerms,
      ...(rule.structuredTerms ? { matchedDetails: details } : {}),
      severity: 'block' as const,
      humanOverrideAllowed: rule.humanOverrideAllowed,
    }] : [];
  });
  const extras = [checkAdDisclosure(content), checkEducationResultPromise(scan), checkAbsoluteGuarantee(scan), checkHealthClaim(scan), checkHealthPageCommerce(scan), checkInvestmentGuarantee(scan), checkAbsoluteSafety(scan), checkSyntheticLabel(content), ...checkReviewOnly(content), ...(preview ? matchCandidateRuleHits(scan) : [])];
  const order = (gate: DomesticGateId) => DOMESTIC_GATE_ORDER_INTERNAL.indexOf(gate);
  for (const extra of extras) {
    if (!extra) continue;
    const at = hits.findIndex((hit) => order(hit.gate) > order(extra.gate));
    hits.splice(at === -1 ? hits.length : at, 0, extra);
  }
  const blocked = hits.some((hit) => hit.severity === 'block');
  const review = hits.some((hit) => hit.severity === 'review');
  return {
    passed: !blocked,
    level: blocked ? 'violation' : review ? 'risk' : 'clear',
    disclaimer: COMPLIANCE_DISCLAIMER,
    mode: options?.conservative ? 'conservative' : 'normal',
    ruleSetVersion: DOMESTIC_RULESET_VERSION,
    hits,
    hitCounts: countHits(hits),
    rulesChecked: RULES.length + DOMESTIC_EXTRA_CHECKS + (preview ? DOMESTIC_CANDIDATE_RULES.length : 0),
    notChecked: [...DOMESTIC_NOT_CHECKED],
  };
}

const DOMESTIC_GATE_ORDER_INTERNAL: readonly DomesticGateId[] = [
  'illegal_content', 'advertising_law', 'regulated_industry',
  'minor_protection', 'misinformation', 'intellectual_property',
];

export const DOMESTIC_GATE_ORDER: readonly DomesticGateId[] = [
  'illegal_content', 'advertising_law', 'regulated_industry',
  'minor_protection', 'misinformation', 'intellectual_property',
] as const;
