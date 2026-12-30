/**
 * 离线混合检索评测：国内多端分发与合规查询。
 * 不调用模型，不访问外网。用来对照旧 32 维字符哈希基线。
 */
import { BM25Index } from '../../library/bm25';
import { localHashEmbed, localSemanticEmbed } from './embedder';
import { rrfFuse } from './retrieve';

export interface HybridEvalDoc {
  id: string;
  title: string;
  text: string;
}

export interface HybridEvalQuery {
  id: string;
  query: string;
  relevant: string[];
}

export const HYBRID_EVAL_DOCS: HybridEvalDoc[] = [
  { id: 'xhs-note', title: '小红书爆款图文写法', text: '小红书爆款图文先写可核对体验，封面用 3:4，正文避免绝对化用语，发布前人工确认。' },
  { id: 'douyin-hook', title: '抖音黄金三秒口播', text: '抖音口播前三秒先给结论，再补一句观众能对照的细节，不承诺上热门。' },
  { id: 'mp-article', title: '微信公众号深度长文', text: '公众号深度长文按小标题展开论据，开头说明 AI 辅助起草，人工确认后发布。' },
  { id: 'bili-knowledge', title: 'B站知识区长视频', text: '哔哩哔哩知识区长视频要标明来源，转载注明出处，知识讲解避免夸大功效。' },
  { id: 'channels-private', title: '微信视频号私域引流', text: '视频号私域引流只给合规关注引导，不写加微信，不诱导私下交易。' },
  { id: 'kuaishou-convert', title: '快手老铁高转化口播', text: '快手口播用老铁能听懂的短句，先讲真实用法，再给行动建议，不承诺收益。' },
  { id: 'zhihu-answer', title: '知乎专业回答结构', text: '知乎专业回答先给结论，再列出可核对出处，不编造数据和身份。' },
  { id: 'anti-copy', title: '多平台防搬运差异化改写', text: '一稿多发要按平台做差异化改写，避免同质化搬运，令第23号禁止批量发布同质化内容。' },
  { id: 'ai-label', title: '人工智能生成合成内容标识', text: '服务提供者应当对生成合成内容添加显式标识和隐式标识，用户发布时应主动声明。' },
  { id: 'ad-label', title: '互联网广告可识别性', text: '互联网广告应当具有可识别性。体验分享并附加购物链接的，应当显著标明广告。' },
  { id: 'microdrama', title: '微短剧备案与发行许可', text: '微短剧分类实行备案公示和发行许可制度，不得绕过备案直接发布。' },
  { id: 'persona', title: '清朗虚假人设整治', text: '不得假扮弱势群体卖惨，不得包装虚假专家身份做营销。' },
  { id: 'weather', title: '无关天气说明', text: '今天适合散步，气温适宜，与平台分发和合规条款无关。' },
  { id: 'recipe', title: '家常菜步骤', text: '番茄炒蛋先炒蛋再炒番茄，加少许盐即可，与内容分发无关。' },
  { id: 'd-travel', title: '周末出行清单', text: '带上水杯和薄外套，提前查路线，傍晚前返回住处。' },
  { id: 'd-sport', title: '慢跑热身动作', text: '先活动脚踝和膝盖，再慢跑十分钟，结束后拉伸小腿。' },
  { id: 'd-plant', title: '绿萝浇水记录', text: '土表发干再浇透，避免积水烂根，叶片发黄先检查光照。' },
  { id: 'd-book', title: '读书摘抄格式', text: '先写书名页码，再摘一句原文，最后补自己的理解。' },
  { id: 'd-coffee', title: '手冲咖啡参数', text: '水温大约九十二度，粉水比按口味微调，不评价品牌。' },
  { id: 'd-storage', title: '桌面收纳步骤', text: '先清空桌面，再按使用频率分区，最后把常用物品放顺手位置。' },
  { id: 'd-sleep', title: '早睡一周记录', text: '固定起床时间，睡前减少屏幕，记录实际入睡时刻。' },
  { id: 'd-bike', title: '城市骑行路线', text: '选择有非机动车道的路段，避开施工围挡，注意路口减速。' },
  { id: 'd-kids', title: '亲子共读安排', text: '每天固定二十分钟，让孩子选书，读完只问一个开放问题。' },
  { id: 'd-repair', title: '旧物改造小记', text: '先确认材料安全，再打磨上色，完成后拍照记录过程。' },
  { id: 'd-market', title: '菜市场采购顺序', text: '先买不易坏的根茎，再买叶菜，最后拿需要冷藏的食材。' },
  { id: 'd-meeting', title: '会议纪要写法', text: '记录决议、负责人和截止日期，不写无法核对的评价。' },
  { id: 'd-email', title: '工作邮件结构', text: '标题写清事项，正文先结论后背景，结尾列出需要对方确认的点。' },
  { id: 'd-photo', title: '手机拍照构图', text: '主体放在三分线附近，背景尽量干净，避免过曝。' },
  { id: 'd-backup', title: '文件备份习惯', text: '每周把文档复制到另一块磁盘，并抽查能否打开。' },
  { id: 'd-clean', title: '厨房清洁顺序', text: '先清理台面残渣，再洗碗，最后拖地并保持通风。' },
];

export const HYBRID_EVAL_QUERIES: HybridEvalQuery[] = [
  { id: 'q-xhs', query: '竖版图文笔记封面和正文怎么写才不像照搬', relevant: ['xhs-note', 'anti-copy'] },
  { id: 'q-douyin', query: '短视频开头三秒怎么留人', relevant: ['douyin-hook'] },
  { id: 'q-mp', query: '订阅号长文怎样分段写论据', relevant: ['mp-article'] },
  { id: 'q-bili', query: '知识讲解类长视频转载要不要注明出处', relevant: ['bili-knowledge'] },
  { id: 'q-channels', query: '社交短视频怎么做关注引导又不写加微信', relevant: ['channels-private'] },
  { id: 'q-kuaishou', query: '下沉市场口播怎样提高转化又不承诺收益', relevant: ['kuaishou-convert'] },
  { id: 'q-zhihu', query: '问答社区如何先给结论再列参考材料', relevant: ['zhihu-answer'] },
  { id: 'q-anticopy', query: '一份稿子发到多个渠道怎样避免内容雷同', relevant: ['anti-copy'] },
  { id: 'q-label', query: '发布机器生成内容要不要加可感知提示', relevant: ['ai-label'] },
  { id: 'q-ad', query: '测评里放了购买入口要不要让人看出是推广', relevant: ['ad-label'] },
  { id: 'q-drama', query: '短剧能不能先上线再补齐许可手续', relevant: ['microdrama'] },
  { id: 'q-persona', query: '能不能包装成专业人士身份做营销', relevant: ['persona'] },
  { id: 'q-xhs2', query: '图文笔记发出去之前要不要人工核对', relevant: ['xhs-note'] },
  { id: 'q-douyin2', query: '开场口播能不能保证上热门', relevant: ['douyin-hook'] },
  { id: 'q-implicit', query: '不易察觉的标识是不是写在文件描述信息里', relevant: ['ai-label'] },
  { id: 'q-rewrite', query: '避免被判定搬运时要改哪些结构', relevant: ['anti-copy'] },
];

function cosine(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

function rankOrder(scores: number[]): number[] {
  return scores.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score || a.index - b.index).map((item) => item.index);
}

export function hashBaselineTopK(query: string, docs: HybridEvalDoc[], k = 5): string[] {
  const q = localHashEmbed(query);
  return docs
    .map((doc, index) => ({ id: doc.id, score: cosine(q, localHashEmbed(`${doc.title}\n${doc.text}`)), index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, k)
    .map((item) => item.id);
}

export function hybridTopK(query: string, docs: HybridEvalDoc[], k = 5): string[] {
  const qVec = localSemanticEmbed(query);
  const dense = docs.map((doc) => cosine(qVec, localSemanticEmbed(`${doc.title}\n${doc.text}`)));
  const bm25 = new BM25Index(docs.map((doc) => ({ heading: doc.title, content: doc.text })), 'cn');
  const bm25Scores = docs.map(() => 0);
  for (const hit of bm25.query(query, docs.length)) bm25Scores[hit.index] = hit.score;
  const fused = rrfFuse([rankOrder(bm25Scores), rankOrder(dense)]);
  return fused
    .map((score, index) => ({ id: docs[index].id, score, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, k)
    .map((item) => item.id);
}

export function recallAtK(queries: HybridEvalQuery[], rank: (query: string) => string[], k = 5): number {
  if (!queries.length) return 0;
  let hit = 0;
  for (const item of queries) {
    const top = rank(item.query).slice(0, k);
    if (item.relevant.some((id) => top.includes(id))) hit += 1;
  }
  return hit / queries.length;
}

export function compareHybridToHashBaseline(k = 5): { hybrid: number; baseline: number; queries: number } {
  const hybrid = recallAtK(HYBRID_EVAL_QUERIES, (query) => hybridTopK(query, HYBRID_EVAL_DOCS, k), k);
  const baseline = recallAtK(HYBRID_EVAL_QUERIES, (query) => hashBaselineTopK(query, HYBRID_EVAL_DOCS, k), k);
  return { hybrid, baseline, queries: HYBRID_EVAL_QUERIES.length };
}
