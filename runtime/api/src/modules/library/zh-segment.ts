/**
 * 离线中文分词：领域词典正向最大匹配，再补字二元组。
 * 不引入第三方分词库，不联网。未登录词仍靠二元组召回。
 */

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]+/g;
const EN = /[a-z0-9]+/g;
const CN_STOP = new Set('的了是在有我你他她它们这那个一不也都很而会把被让给跟比等还对才能吗呢吧啊么怎要想该应什么哪些怎样如何可以'.split(''));
const EN_STOP = new Set('a an the and or of to in on for with is are be can i my me how what which do does should when why it its at as by from this that these those about into your you we our'.split(' '));

/** 国内分发、合规检索常用词。按长度优先匹配。 */
export const ZH_DOMAIN_LEXICON: string[] = [
  '人工智能生成合成内容标识办法',
  '互联网信息内容多渠道分发服务管理规定',
  '互联网广告管理办法',
  '微短剧发展管理办法',
  '人工智能生成合成内容',
  '生成合成内容标识',
  '多渠道分发',
  '差异化改写',
  '防搬运',
  '同质化内容',
  '同质化',
  '显式标识',
  '隐式标识',
  '深度合成',
  '数字水印',
  '标明广告',
  '购物链接',
  '虚假人设',
  '小红书',
  '爆款图文',
  '微信公众号',
  '公众号',
  '微信视频号',
  '视频号',
  '哔哩哔哩',
  '知识区',
  '长视频',
  '黄金三秒',
  '黄金3秒',
  '口播稿',
  '口播',
  '私域引流',
  '私域',
  '快手',
  '老铁',
  '高转化',
  '知乎',
  '专业回答',
  '抖音',
  '种草笔记',
  '种草',
  '封面构图',
  '人工确认',
  '待审核',
  '广告法',
  '软文',
  '限流',
  '一稿多发',
  '多平台',
  '分发',
  '合规',
  '禁用词',
  '新规',
  '备案',
  '发行许可',
  '生成合成',
  '人工智能',
  '标识办法',
  '元数据',
  '深度伪造',
  '换脸',
  '声音克隆',
  '保健食品',
  '医疗广告',
  '绝对化用语',
  '国家级',
  '最佳',
];

const LEXICON = [...new Set(ZH_DOMAIN_LEXICON)].sort((a, b) => b.length - a.length || a.localeCompare(b, 'zh'));
const MAX_WORD = LEXICON[0]?.length ?? 2;
const LEXICON_SET = new Set(LEXICON);

export function segmentChinese(text: string): string[] {
  const out: string[] = [];
  const value = String(text ?? '').toLowerCase();
  for (const run of value.match(CJK) ?? []) {
    const clean = [...run].filter((ch) => !CN_STOP.has(ch)).join('');
    let i = 0;
    while (i < clean.length) {
      let matched = '';
      const limit = Math.min(MAX_WORD, clean.length - i);
      for (let len = limit; len >= 2; len -= 1) {
        const slice = clean.slice(i, i + len);
        if (LEXICON_SET.has(slice)) {
          matched = slice;
          break;
        }
      }
      if (matched) {
        out.push(matched);
        i += matched.length;
      } else {
        i += 1;
      }
    }
    for (let j = 0; j + 1 < clean.length; j += 1) out.push(clean.slice(j, j + 2));
  }
  for (const word of value.match(EN) ?? []) {
    if (word.length > 1 && !EN_STOP.has(word)) out.push(word);
  }
  return out;
}
