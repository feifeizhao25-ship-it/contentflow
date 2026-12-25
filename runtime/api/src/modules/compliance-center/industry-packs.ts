/** 分行业合规规则包。词条用于检测提示，依据状态仍为待审核，不构成法律意见。 */

export const INDUSTRY_PACKS = [
  { id: 'general', name: '通用', hint: '广告法绝对化用语与常见违禁表述' },
  { id: 'finance', name: '金融理财', hint: '收益承诺、稳赚、保本等高风险说法' },
  { id: 'medical', name: '医疗健康', hint: '疗效承诺、根治、药到病除等说法' },
  { id: 'education', name: '教育培训', hint: '包过、保录取、押题命中等说法' },
  { id: 'ecommerce', name: '电商美妆', hint: '医用级、立刻见效、第一品牌等说法' },
  { id: 'brand', name: '企业品牌', hint: '虚假权威背书与无法核验的排名' },
] as const;

export type IndustryPackId = (typeof INDUSTRY_PACKS)[number]['id'];

/** 学术/科学复合词：含「绝对」但不是广告绝对化承诺，检测与改写都要整词保护。 */
export const ABSOLUTE_PROTECTED_TERMS = [
  '绝对值',
  '绝对温度',
  '绝对零度',
  '绝对误差',
  '绝对多数',
  '绝对湿度',
  '绝对压力',
  '绝对高度',
] as const;

const MEDICAL_TIME_CURE_PATTERN =
  '(?:[一二三四五六七八九十百千万几\\d]+天|[一二三四五六七八九十\\d]+周|[一二三四五六七八九十\\d]+小时).*?(?:彻底|完全)?(?:治愈|痊愈|见效|根除)';

const FINANCE_YIELD_PATTERN =
  '(?:年化|预期|保底|稳健)(?:回报|收益|收益率|利率)\\s*(?:高达|超过|达)?\\s*\\d+(?:\\.\\d+)?%';

type PackTerm = { word: string; replacement: string; pattern?: string };

const ABSOLUTE_TERMS: PackTerm[] = [
  { word: '最好', replacement: '较为合适' },
  { word: '第一', replacement: '值得关注' },
  { word: '无任何副作用', replacement: '使用前请阅读说明并咨询专业人员' },
  { word: '根治', replacement: '缓解相关不适' },
  { word: '稳赚不赔', replacement: '收益存在波动，过往表现不代表未来' },
  { word: '100%有效', replacement: '效果因人而异' },
  { word: '绝对', replacement: '相对' },
];

const PACK_TERMS: Record<IndustryPackId, PackTerm[]> = {
  general: [
    { word: '国家级', replacement: '具体资质名称' },
    { word: '最高级', replacement: '可核验的具体表现' },
    ...ABSOLUTE_TERMS,
  ],
  finance: [
    { word: '稳赚不赔', replacement: '收益存在波动，过往表现不代表未来' },
    { word: '保本高收益', replacement: '收益与风险需以产品合同为准' },
    { word: '保本保息', replacement: '产品风险等级需以合同为准' },
    { word: '刚性兑付', replacement: '兑付安排以合同约定为准' },
    { word: '内部消息', replacement: '公开信息' },
    { word: '内幕消息', replacement: '公开信息' },
    { word: '庄家消息', replacement: '公开信息' },
    { word: '躺赚', replacement: '收益不确定' },
    { word: '零风险', replacement: '风险等级以产品说明书为准' },
    { word: '必涨', replacement: '走势存在不确定性' },
    { word: '翻倍', replacement: '收益存在波动' },
    { word: '保本', replacement: '本金安全以合同与风险揭示为准' },
    { word: '收益承诺', replacement: '过往表现不代表未来收益', pattern: FINANCE_YIELD_PATTERN },
    ...ABSOLUTE_TERMS.filter((item) => item.word !== '稳赚不赔'),
  ],
  medical: [
    { word: '药到病除', replacement: '具体功效需以说明书和医嘱为准' },
    { word: '包治百病', replacement: '个体情况不同，请咨询专业人员' },
    { word: '彻底治愈', replacement: '帮助缓解相关不适，效果因人而异' },
    { word: '完全治愈', replacement: '帮助缓解相关不适，效果因人而异' },
    { word: '三天治愈', replacement: '恢复时间因人而异，请遵医嘱' },
    { word: '几天治愈', replacement: '恢复时间因人而异，请遵医嘱' },
    { word: '立竿见影', replacement: '使用感受因人而异' },
    { word: '彻底根除', replacement: '帮助缓解相关不适' },
    { word: '永不复发', replacement: '预后因人而异，请遵医嘱' },
    { word: '时限治愈承诺', replacement: '恢复时间因人而异，请遵医嘱', pattern: MEDICAL_TIME_CURE_PATTERN },
    { word: '根治', replacement: '缓解相关不适' },
    { word: '包治', replacement: '个体情况不同，请咨询专业人员' },
    { word: '无副作用', replacement: '使用前请阅读说明' },
    { word: '无任何副作用', replacement: '使用前请阅读说明并咨询专业人员' },
    { word: '疗效最佳', replacement: '具体效果因人而异' },
    { word: '100%有效', replacement: '效果因人而异' },
    { word: '最好', replacement: '较为合适' },
  ],
  education: [
    { word: '包过', replacement: '提供备考辅导，结果因人而异' },
    { word: '保录取', replacement: '录取结果以官方公布为准' },
    { word: '押题命中', replacement: '覆盖常见考点' },
    { word: '保证提分', replacement: '帮助梳理知识点' },
    { word: '绝对提分', replacement: '帮助梳理知识点' },
    { word: '绝对能考上', replacement: '录取结果以官方公布为准' },
    { word: '最好', replacement: '较为合适' },
    { word: '第一', replacement: '值得关注' },
    { word: '100%有效', replacement: '效果因人而异' },
    { word: '根治', replacement: '缓解相关不适' },
    { word: '绝对', replacement: '相对' },
    { word: '绝对有效', replacement: '效果因人而异' },
  ],
  ecommerce: [
    { word: '医用级', replacement: '具体资质以备案信息为准' },
    { word: '立刻见效', replacement: '使用感受因人而异' },
    { word: '第一品牌', replacement: '品牌名称' },
    { word: '无效退款', replacement: '售后规则以页面说明为准' },
    { word: '最好', replacement: '较为合适' },
    { word: '100%有效', replacement: '效果因人而异' },
  ],
  brand: [
    { word: '全球领先', replacement: '可核验的业务范围' },
    { word: '行业第一', replacement: '具体业务介绍' },
    { word: '国家级认证品牌', replacement: '已取得的具体认证名称' },
    { word: '最好', replacement: '较为合适' },
    { word: '第一', replacement: '值得关注' },
  ],
};

export function isIndustryPackId(value: unknown): value is IndustryPackId {
  return INDUSTRY_PACKS.some((item) => item.id === value);
}

export function packTerms(packId: string): Array<{ word: string; replacement: string; category: string; pattern?: string }> {
  const id = isIndustryPackId(packId) ? packId : 'general';
  const pack = INDUSTRY_PACKS.find((item) => item.id === id)!;
  return PACK_TERMS[id]
    .filter((item) => item.word.trim() && !/^[a-z ]+$/i.test(item.word))
    .map((item) => ({ ...item, category: pack.name }));
}

export interface LexiconHit {
  word: string;
  category: string;
  replacement: string;
  source: 'pack' | 'custom';
  pattern?: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 先把学术复合词整段拿掉，再判断剩下的「绝对」是不是广告绝对化用语。 */
export function maskProtectedAbsoluteTerms(text: string): string {
  let next = String(text ?? '');
  const ordered = [...ABSOLUTE_PROTECTED_TERMS].sort((a, b) => b.length - a.length);
  for (const term of ordered) next = next.split(term).join('\uE000'.repeat([...term].length));
  return next;
}

export function hasUnprotectedAbsolute(text: string): boolean {
  return maskProtectedAbsoluteTerms(text).includes('绝对');
}

export function restoreProtectedAbsoluteTerms(original: string, rewritten: string): string {
  let next = String(rewritten ?? '');
  for (const term of ABSOLUTE_PROTECTED_TERMS) {
    if (!original.includes(term) || next.includes(term)) continue;
    const mutated = term.replace(/绝对/g, '相对');
    if (mutated !== term && next.includes(mutated)) next = next.split(mutated).join(term);
  }
  return next;
}

function significantCustomFragments(word: string): string[] {
  const chars = [...String(word ?? '')];
  const fragments = new Set<string>();
  for (let len = chars.length - 1; len >= 4; len -= 1) fragments.add(chars.slice(0, len).join(''));
  const stem = String(word ?? '').replace(/[A-Za-z0-9]+$/g, '');
  if (stem && stem !== word && [...stem].length >= 4) fragments.add(stem);
  return [...fragments];
}

/** 自定义敏感词整词替换后，清掉模型留下的前缀/词干，避免「深度测试禁用词Omega」变成「深度测试合规表达」。 */
export function purgeCustomWordResidue(text: string, hits: LexiconHit[]): string {
  let next = String(text ?? '');
  const custom = hits.filter((hit) => hit.source === 'custom').sort((a, b) => b.word.length - a.word.length);
  for (const hit of custom) {
    const replacement = hit.replacement.trim() || '合规表述';
    if (hit.word && next.includes(hit.word)) next = next.split(hit.word).join(replacement);
    for (const fragment of significantCustomFragments(hit.word)) {
      if (replacement.includes(fragment)) continue;
      if (next.includes(fragment)) next = next.split(fragment).join(replacement);
    }
  }
  return next;
}

function termMatched(text: string, item: { word: string; pattern?: string }): { matched: boolean; word: string } {
  if (item.word === '绝对') return { matched: hasUnprotectedAbsolute(text), word: '绝对' };
  if (item.pattern) {
    const found = String(text ?? '').match(new RegExp(item.pattern));
    return { matched: Boolean(found?.[0]), word: found?.[0] || item.word };
  }
  return { matched: String(text ?? '').includes(item.word), word: item.word };
}

export function isAllowlistCategory(category: unknown): boolean {
  return String(category ?? '').trim() === '白名单';
}

export function matchLexicon(text: string, packId: string, custom: Array<{ word: string; category: string; replacement: string }>): LexiconHit[] {
  const hits: LexiconHit[] = [];
  const seen = new Set<string>();
  const allow = custom
    .filter((item) => isAllowlistCategory(item.category))
    .map((item) => String(item.word ?? '').trim())
    .filter(Boolean);
  const allowed = (word: string) => allow.some((phrase) => phrase.includes(word) && text.includes(phrase));
  for (const item of packTerms(packId)) {
    const probe = item.word === '第一'
      ? { matched: /第一(?!时间|次|步|章|节|条|天|周|月|年|段|篇|句|行|点|部分|阶段)/.test(text), word: '第一' }
      : termMatched(text, item);
    if (probe.matched && !seen.has(item.word) && !allowed(item.word) && !allowed(probe.word)) {
      hits.push({ ...item, word: probe.word, source: 'pack' });
      seen.add(item.word);
      seen.add(probe.word);
    }
  }
  for (const item of custom) {
    if (isAllowlistCategory(item.category)) continue;
    const word = String(item.word ?? '').trim();
    if (word && text.includes(word) && !seen.has(word) && !allowed(word)) {
      hits.push({ word, category: item.category || '自定义', replacement: item.replacement || '', source: 'custom' });
      seen.add(word);
    }
  }
  return hits;
}

/** 按上下文替换，避免「根治糖尿病」变成「缓解相关不适糖尿病」这种不通顺拼接。 */
function replaceHit(text: string, hit: LexiconHit): string {
  const replacement = hit.replacement.trim() || '（请改为可核验的具体说法）';
  if (hit.word === '根治') {
    return text
      .replace(/根治([\u4e00-\u9fff]{1,12})/g, '缓解$1相关不适')
      .split('根治').join(replacement);
  }
  if (hit.word === '第一') {
    return text.replace(/第一(?!时间|次|步|章|节|条|天|周|月|年|段|篇|句|行|点|部分|阶段)/g, replacement);
  }
  if (hit.word === '最好') {
    return text.replace(/最好(?!是先|先)/g, replacement);
  }
  if (hit.word === '绝对') {
    const slots: string[] = [];
    let masked = text;
    const ordered = [...ABSOLUTE_PROTECTED_TERMS].sort((a, b) => b.length - a.length);
    for (const term of ordered) {
      masked = masked.split(term).join(`\uE000${slots.length}\uE001`);
      slots.push(term);
    }
    const replaced = masked.replace(/绝对/g, replacement);
    return replaced.replace(/\uE000(\d+)\uE001/g, (_match, index) => slots[Number(index)] ?? '');
  }
  if (hit.pattern) {
    return text.replace(new RegExp(hit.pattern, 'g'), replacement);
  }
  return text.split(hit.word).join(replacement);
}

export function rewriteWithLexicon(text: string, hits: LexiconHit[]): string {
  let next = text;
  const patterned = hits.filter((hit) => hit.pattern);
  const plain = hits.filter((hit) => !hit.pattern).sort((a, b) => b.word.length - a.word.length);
  for (const hit of [...plain, ...patterned]) next = replaceHit(next, hit);
  next = purgeCustomWordResidue(next, hits);
  return restoreProtectedAbsoluteTerms(text, next.replace(/缓解相关不适相关不适/g, '缓解相关不适'));
}

export function complianceRewritePrompt(text: string, hits: LexiconHit[]): string {
  const listed = hits.map((hit) => `${hit.word}→${hit.replacement || '可核验说法'}`).join('；');
  const custom = hits.filter((hit) => hit.source === 'custom').map((hit) => hit.word);
  return [
    '请把下面的中文正文改写成自然通顺、符合广告法的表述。',
    '只处理列出的风险用语，不要新增事实、数字、价格、承诺或人物。',
    '改写后必须是完整通顺的句子，不要留下半截替换痕迹。',
    `禁止改写数学和科学专有名词，必须原样保留：${ABSOLUTE_PROTECTED_TERMS.join('、')}。这些词里的「绝对」不是广告绝对化用语。`,
    custom.length
      ? `自定义禁用词必须整词替换为自然合规表达，不得保留原词的任何前缀、词干或显著片段：${custom.join('、')}。`
      : '若出现自定义禁用词，必须整词替换，不得保留原词前缀或词干。',
    '严禁输出原生 LaTeX 数学语法（如 $...$、$$...$$、\\ge、\\le、\\frac、\\times）。公式请改用纯文本符号，例如 ≥、≤、×、÷、≠。',
    '只输出改写后的正文，不要解释。',
    `需要处理的表述：${listed}`,
    '正文：',
    text,
  ].join('\n');
}

export interface DiffPart {
  type: 'equal' | 'delete' | 'insert';
  text: string;
}

function splitSegments(text: string): string[] {
  const parts = String(text || '').split(/([。！？!?\n])/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const body = parts[i] ?? '';
    const mark = parts[i + 1] ?? '';
    const piece = `${body}${mark}`;
    if (piece) out.push(piece);
  }
  return out.length ? out : [text];
}

/** 逗号等停顿跟着前一分句走，避免把标点当成独立对齐锚点，把后一分句错配到前一处改写。 */
function splitClauses(text: string): string[] {
  const source = String(text || '');
  if (!source) return [];
  const parts = source.split(/([，,、；;])/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const body = parts[i] ?? '';
    const mark = parts[i + 1] ?? '';
    const piece = `${body}${mark}`;
    if (piece) out.push(piece);
  }
  return out.length ? out : [source];
}

function sharedAffix(before: string, after: string): { prefix: string; oldMid: string; newMid: string; suffix: string } {
  const left = [...before];
  const right = [...after];
  let prefixLen = 0;
  while (prefixLen < left.length && prefixLen < right.length && left[prefixLen] === right[prefixLen]) prefixLen += 1;
  let suffixLen = 0;
  while (
    suffixLen < left.length - prefixLen
    && suffixLen < right.length - prefixLen
    && left[left.length - 1 - suffixLen] === right[right.length - 1 - suffixLen]
  ) suffixLen += 1;
  const prefixChars = left.slice(0, prefixLen);
  const suffixChars = suffixLen ? left.slice(left.length - suffixLen) : [];
  const keepPrefix = prefixChars.length >= 4 && prefixChars.some((ch) => /[\u4e00-\u9fffA-Za-z0-9]/.test(ch)) ? prefixChars.join('') : '';
  const keepSuffix = suffixChars.length >= 2 && suffixChars.some((ch) => /[\u4e00-\u9fffA-Za-z0-9。！？]/.test(ch)) ? suffixChars.join('') : '';
  const prefixCount = keepPrefix ? [...keepPrefix].length : 0;
  const suffixCount = keepSuffix ? [...keepSuffix].length : 0;
  return {
    prefix: keepPrefix,
    oldMid: left.slice(prefixCount, left.length - suffixCount).join(''),
    newMid: right.slice(prefixCount, right.length - suffixCount).join(''),
    suffix: keepSuffix,
  };
}

function pairChangedClauses(beforeClauses: string[], afterClauses: string[], push: (type: DiffPart['type'], text: string) => void): void {
  let i = 0;
  let j = 0;
  while (i < beforeClauses.length || j < afterClauses.length) {
    if (i < beforeClauses.length && j < afterClauses.length && beforeClauses[i] === afterClauses[j]) {
      push('equal', beforeClauses[i]);
      i += 1;
      j += 1;
      continue;
    }
    const remainOld = beforeClauses.length - i;
    const remainNew = afterClauses.length - j;
    if (remainOld <= 0) {
      push('insert', afterClauses.slice(j).join(''));
      break;
    }
    if (remainNew <= 0) {
      push('delete', beforeClauses.slice(i).join(''));
      break;
    }
    const takeOld = remainOld > remainNew ? remainOld - remainNew + 1 : 1;
    const takeNew = remainNew > remainOld ? remainNew - remainOld + 1 : 1;
    const oldText = beforeClauses.slice(i, i + takeOld).join('');
    const newText = afterClauses.slice(j, j + takeNew).join('');
    const aligned = sharedAffix(oldText, newText);
    if (aligned.prefix) push('equal', aligned.prefix);
    if (aligned.oldMid) push('delete', aligned.oldMid);
    if (aligned.newMid) push('insert', aligned.newMid);
    if (aligned.suffix) push('equal', aligned.suffix);
    i += takeOld;
    j += takeNew;
  }
}

function lcsDiff(a: string[], b: string[]): DiffPart[] {
  const rows = a.length;
  const cols = b.length;
  const dp: number[][] = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const push = (type: DiffPart['type'], text: string) => {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (a[i] === b[j]) {
      push('equal', a[i]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      push('delete', a[i]);
      i += 1;
    } else {
      push('insert', b[j]);
      j += 1;
    }
  }
  while (i < rows) {
    push('delete', a[i]);
    i += 1;
  }
  while (j < cols) {
    push('insert', b[j]);
    j += 1;
  }
  return parts;
}

/**
 * 先按句子对齐，再在改动句内部按完整分句对齐。
 * 分句带着自己的逗号，不把标点当独立锚点；改写多出来的分句并进上一处替换。
 * 删除整段标红删除线，新增整段绿色高亮，避免字级交错或「保本保息→过往表现不代表未来」这种错配。
 */
export function diffText(before: string, after: string): DiffPart[] {
  const sentenceDiff = lcsDiff(splitSegments(before), splitSegments(after));
  const parts: DiffPart[] = [];
  const push = (type: DiffPart['type'], text: string) => {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  for (let i = 0; i < sentenceDiff.length; i += 1) {
    const current = sentenceDiff[i];
    const next = sentenceDiff[i + 1];
    if (current.type === 'delete' && next?.type === 'insert') {
      pairChangedClauses(splitClauses(current.text), splitClauses(next.text), push);
      i += 1;
      continue;
    }
    push(current.type, current.text);
  }
  return parts;
}

/** 把 YYYY-MM-DD 解析成北京时间当天的起止，避免 to=日期 落在 UTC 零点而丢掉当天记录。 */
export function parseArchiveBound(value: string | undefined, endOfDay: boolean, fallback: Date): Date {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+08:00`);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return parsed;
  return parsed;
}
