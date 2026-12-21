/**
 * 话题标签：优先用模型标出的完整语义标签，否则只从标题/主题抽取干净名词短语。
 * 不再把正文句子按「与」「的」等虚词切开去拼标签，避免「与其点外卖」变成「其点外卖」。
 * 最终标签都过广告法/合规词扫描和 avoidTerms，命中的整条丢掉。
 */
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { stripDomesticPlatformPrefix } from '../../common/platform-prefix';
import { isGlobalMarket } from '../../common/i18n/market-text';

const TAG_STOP = new Set(['的', '了', '和', '与', '或', '及', '在', '把', '被', '让', '为', '是', '就', '也', '都', '而', '但', '如果', '如何', '怎么', '怎样', '什么', '为什么', '可以', '我们', '你们', '这个', '一个', '进行', '通过', '以及', '不要', '请', '将', '对', '从', '到', '等', '并', '且', '还', '很', '更', '这', '那', '有', '没', '不', '要', '会', '能', '用', '做', '写', '说', '看', '给', '去', '来', '上', '下', '中', '愿意', '每天', '才', '后', '前', '里', '一条', '面向', '关于']);

/**
 * 主题/标题抽词：可按标点和部分连接词断开。
 * 故意不含「与」，避免「与其点外卖」被切成「其点外卖」。
 */
const TOPIC_PHRASE_SPLIT = /[^\u4e00-\u9fffA-Za-z0-9]+|(?:怎么样|为什么|如何|怎么|以及|或者|还是|才能|可以|为了|用来|用于|关于|一条|面向|周边|愿意|每天|不要|请把|帮我|的|地|得|和|或|及|把|被|让|在|从|向|对|给|用|写|做|为|才)/;

const STRUCTURED_LINE = /【\s*话题标签\s*】\s*([^\n]+)|(?:^|\n)\s*话题标签\s*[:：]\s*([^\n]+)/g;

/** 切开后落在词首的虚词、程度词，说明这是半句残片而不是名词短语。 */
const DANGLING_START = /^(其|而|但|却|并|且|或|若|因|故|最|很|太|更|真|超|极|与)/;

/** 单独拿出来没有主题信息的泛称。 */
const FILLER_NOUNS = new Set(['瞬间', '时候', '感觉', '地方', '东西', '事情', '问题', '方法']);

function cleanToken(raw: string): string {
  return raw.replace(/^[#＃]+/, '').replace(/[#＃].*$/, '').trim();
}

/** 口语、从句、谓宾、人称和否定残片不能当话题。完整名词短语（如「冬季养生」「护颈指南」）保留。 */
const COLLOQUIAL_MARKERS = [
  '不想', '不是', '自己', '那种', '这种', '有点', '总是', '想喝', '太麻烦', '很容易', '不知不觉',
  '觉得', '怎么', '为什么', '真的', '一下', '就是', '还是', '因为', '所以', '如果', '时候', '的话',
  '可以', '需要', '应该', '变得', '就会', '三四点', '两三点',
];
const COLLOQUIAL_PARTICLES = ['又', '把', '被', '给', '让', '呢', '吧', '吗', '呀', '啊', '了', '着', '过'];

function looksLikeHalfSentence(part: string): boolean {
  if ([...part].length > 8 || [...part].length < 2) return true;
  if (/[。！？!?，,；;：:]/.test(part)) return true;
  if (/(一到|一吹|加上|以后|之后|的时候|起来|来说|而言)/.test(part)) return true;
  if (/更容易|反而比|比夏天|比冬天|很容易|不知不觉/.test(part)) return true;
  if (COLLOQUIAL_MARKERS.some((marker) => part.includes(marker))) return true;
  if (COLLOQUIAL_PARTICLES.some((marker) => part.includes(marker))) return true;
  // 口语从句碎片：总是 / 想喝 / 有点 / 变得 / 就会 / 怎么 / 为什么 等，不是独立话题。
  if (/(总是|想喝|很容易|不知不觉|有点|变得|就会|怎么|为什么|怎样|如何)/.test(part)) return true;
  if (/^(冬天|夏天|春天|秋天|今天|明天|昨天)/.test(part) && [...part].length >= 4) return true;
  if (/[的了着过]$/.test(part)) return true;
  // 副词、程度补语或未完动词收尾，多半是从半句截出来的残片。
  if (/(很容易|非常|比较|更加|越来越|渐渐|慢慢|悄悄|正在|已经|突然|反而|甚至|几乎|简直|特别|十分|相当|有点|有些|不知不觉中?)$/.test(part)) return true;
  if (/[很更最也都就才还又再]$/.test(part) && [...part].length >= 3) return true;
  if (/变$/.test(part) && /(不知不觉|很容易|慢慢|渐渐|正在|已经|中变)/.test(part)) return true;
  if (/(总是凉|想喝点|点热)$/.test(part)) return true;
  return false;
}

/** 国内标签必须是 2–8 个汉字的名词短语，不能是形容词、泛称或切开的半句。 */
export function isCleanChineseNounHashtag(part: string): boolean {
  const word = cleanToken(part);
  if (!/^(?=.*[\u4e00-\u9fff])[\u4e00-\u9fffA-Za-z0-9]{2,8}$/.test(word)) return false;
  if (TAG_STOP.has(word) || FILLER_NOUNS.has(word)) return false;
  if (DANGLING_START.test(word)) return false;
  if (/这是一|脚本|草稿|标题/.test(word)) return false;
  if (word.includes('的')) return false;
  if (/^(这是|那是|就是|不如|适合)/.test(word)) return false;
  if (looksLikeHalfSentence(word)) return false;
  // 动宾或「点外卖」这类从句子里切出来的碎片。
  if (/^(点|去|来|做|写|看|买|吃|喝).{1,6}$/.test(word) && /(外卖|东西|一下)/.test(word)) return false;
  if (/点外卖$/.test(word)) return false;
  return true;
}

function acceptToken(raw: string, tags: string[], maxChars: number): void {
  const part = cleanToken(raw);
  const latin = /^[A-Za-z0-9]+$/.test(part);
  if (isGlobalMarket() || latin) {
    const len = latin ? part.length : [...part].length;
    if (len < 2 || len > (latin ? 24 : maxChars) || TAG_STOP.has(part)) return;
    if (!latin && looksLikeHalfSentence(part)) return;
  } else if (!isCleanChineseNounHashtag(part) || [...part].length > maxChars) {
    return;
  }
  const tag = `#${part}`;
  if (!tags.includes(tag)) tags.push(tag);
}

/** 从「【话题标签】」行取出模型给出的完整话题。没有这一行就返回空数组。 */
export function extractStructuredHashtags(text: string, limit = 5): string[] {
  const tags: string[] = [];
  const source = String(text || '');
  for (const match of source.matchAll(STRUCTURED_LINE)) {
    const line = (match[1] || match[2] || '').trim();
    const pieces = line.split(/[#＃\s、，,|/]+/).map((part) => part.trim()).filter(Boolean);
    for (const piece of pieces) acceptToken(piece, tags, 8);
    if (tags.length >= limit) break;
  }
  return tags.slice(0, Math.max(0, limit));
}

/**
 * 从标题或主题抽出 2–8 字名词短语。
 * 只按标点和主题连接词断开，不拿正文句子来切，也不按固定字数硬切。
 */
export function keywordHashtags(text: string, count: number): string[] {
  const clean = stripDomesticPlatformPrefix(text)
    .replace(/[#＃]/g, ' ')
    .replace(/【[^】\n]{0,12}】/g, ' ');
  const tags: string[] = [];
  for (const clause of clean.split(/[^\u4e00-\u9fffA-Za-z0-9]+/)) {
    const piece = clause.trim();
    if (!piece) continue;
    if ([...piece].length <= 8) {
      acceptToken(piece, tags, 8);
    } else {
      // 只有超长主题/标题才按连接词拆名词短语；2–8 字的句子不再按「的」「与」切开。
      for (const part of piece.split(TOPIC_PHRASE_SPLIT)) {
        acceptToken(part, tags, 8);
        if (tags.length >= count) break;
      }
    }
    if (tags.length >= count) break;
  }
  return tags.slice(0, Math.max(0, count));
}

function tagBlocked(word: string): boolean {
  if (isGlobalMarket()) return false;
  const result = evaluateDomesticContent(word);
  return result.hits.some((hit) => hit.severity === 'block');
}

/**
 * 丢掉命中禁用词或 avoidTerms 的标签。
 * 国际版保留 #AIGenerated，不拿中文词表去扫英文标签。
 */
export function sanitizeHashtags(tags: readonly string[], avoidTerms: readonly string[] = [], options?: { ensureAiGenerated?: boolean; limit?: number }): string[] {
  const avoid = avoidTerms.map((term) => String(term || '').trim()).filter(Boolean);
  const out: string[] = [];
  const push = (tag: string) => {
    if (!out.includes(tag)) out.push(tag);
  };
  for (const raw of tags) {
    let token = String(raw || '').trim();
    if (!token) continue;
    if (token.startsWith('＃')) token = `#${token.slice(1)}`;
    if (!token.startsWith('#')) token = `#${token}`;
    const word = token.slice(1).trim();
    if (!word) continue;
    if (word.toLowerCase() === 'aigenerated') {
      push('#AIGenerated');
      continue;
    }
    const latin = /^[A-Za-z0-9]+$/.test(word);
    const len = [...word].length;
    if (latin) {
      if (word.length < 2 || word.length > 24) continue;
    } else if (isGlobalMarket()) {
      if (len < 2 || len > 8) continue;
      if (looksLikeHalfSentence(word)) continue;
    } else if (!isCleanChineseNounHashtag(word)) {
      continue;
    }
    if (avoid.some((term) => word.includes(term))) continue;
    if (tagBlocked(word)) continue;
    push(`#${word}`);
  }
  if (options?.ensureAiGenerated) push('#AIGenerated');
  const limit = options?.limit;
  return typeof limit === 'number' && limit >= 0 ? out.slice(0, limit) : out;
}

/** 正文里已经写上的违规话题也去掉，避免人工发布素材再从正文里把它们抽出来。 */
export function stripBlockedHashtags(body: string, avoidTerms: readonly string[] = []): string {
  return String(body || '').replace(/[#＃][^\s#＃]{1,30}/g, (token) => (sanitizeHashtags([token], avoidTerms).length ? token : ''));
}
