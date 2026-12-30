/**
 * 按目标平台做差异化改写，降低多端原文搬运风险。
 * 产出停在草稿，不调用平台发布接口。
 */
import { labelAiGeneratedText } from '../../common/ai-content-label';
import { skillGuidanceForPrompt } from '../growth/skills/skill-guidance';
import { VIRAL_LAB_PLATFORMS, type ViralDiagnosisReport, type ViralLabPlatform } from './viral-diagnose';

export interface ReplicaDraft {
  platform: ViralLabPlatform;
  platformLabel: string;
  title: string;
  body: string;
  tags: string[];
  contentType: string;
  skillId: string;
}

const PLATFORM_SKILL: Record<ViralLabPlatform, string> = {
  xhs: 'cn-xhs-viral-note',
  douyin: 'cn-douyin-gold3-script',
  wechat_mp: 'cn-mp-deep-article',
  bilibili: 'cn-bilibili-knowledge-video',
  kuaishou: 'cn-kuaishou-convert',
  weixin: 'cn-channels-private-domain',
  zhihu: 'cn-zhihu-pro-answer',
};

const CONTENT_TYPE: Record<ViralLabPlatform, string> = {
  xhs: 'article',
  douyin: 'script',
  wechat_mp: 'article',
  bilibili: 'script',
  kuaishou: 'article',
  weixin: 'script',
  zhihu: 'article',
};

function softenClaims(text: string): string {
  return text
    .replace(/国家级|最佳|第一品牌/g, '更稳妥的常见做法')
    .replace(/稳赚/g, '需要自己核对成本')
    .replace(/根治/g, '缓解体验因人而异')
    .replace(/加微信|加V|私信领取/g, '评论区交流');
}

function corePoints(body: string): string[] {
  const parts = body
    .split(/[\n。！？!?]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 6);
  return (parts.length ? parts : [body.trim() || '先把结论说清楚']).slice(0, 6);
}

function rewriteTitle(platform: ViralLabPlatform, title: string): string {
  const clean = title.replace(/[【】[\]]/g, '').trim() || '这条内容还能怎么改';
  if (platform === 'xhs') return `先看结论：${clean}`.slice(0, 22);
  if (platform === 'douyin') return `前3秒说清楚：${clean}`.slice(0, 22);
  if (platform === 'wechat_mp') return `${clean}：把步骤一次讲完`.slice(0, 28);
  if (platform === 'bilibili') return `${clean}｜分步拆解`.slice(0, 28);
  if (platform === 'kuaishou') return `老铁先看这句：${clean}`.slice(0, 22);
  if (platform === 'weixin') return `这件事我想当面说清：${clean}`.slice(0, 22);
  return `如何判断「${clean}」是否值得做`.slice(0, 32);
}

function rewriteBody(platform: ViralLabPlatform, title: string, body: string, report: ViralDiagnosisReport): string {
  const points = corePoints(softenClaims(body));
  const hook = report.actions[0] || '先给结论，再补做法。';
  const skillHint = skillGuidanceForPrompt(PLATFORM_SKILL[platform]) || skillGuidanceForPrompt('cn-multiplatform-anti-copy');
  const hintLine = skillHint ? '写法参考产品内技能方法，发布前仍须人工确认。' : '本稿按平台习惯重写结构，不是原文搬运。';
  if (platform === 'xhs') {
    return [
      `封面先写结果：${softenClaims(title)}`,
      '',
      '先说结论',
      points[0],
      '',
      '可以照着做的清单',
      ...points.slice(0, 4).map((item, index) => `${index + 1}. ${item}`),
      '',
      '容易踩的坑',
      hook,
      '',
      hintLine,
      '觉得有用可以先收藏，评论区说说你卡在哪一步。',
    ].join('\n');
  }
  if (platform === 'douyin') {
    return [
      `【黄金前3秒】${points[0]}`,
      `【接着讲】${points[1] || points[0]}`,
      `【给你步骤】${points.slice(0, 3).join('；')}`,
      `【收尾】${hook}`,
      hintLine,
      '看完先别划走，评论区留下你的场景。',
    ].join('\n');
  }
  if (platform === 'wechat_mp') {
    return [
      `一、先把问题说清楚`,
      points[0],
      '',
      `二、可核对的做法`,
      ...points.slice(0, 4).map((item, index) => `${index + 1}. ${item}`),
      '',
      `三、适用边界`,
      '下面判断只基于当前素材，发布前请再核对事实和合规提示。',
      hook,
      '',
      hintLine,
    ].join('\n');
  }
  if (platform === 'bilibili') {
    return [
      `章节1 这个问题为什么值得讲`,
      points[0],
      `章节2 具体怎么做`,
      ...points.slice(0, 4).map((item, index) => `步骤${index + 1}：${item}`),
      `章节3 复盘`,
      hook,
      hintLine,
      '如果这期对你有帮助，欢迎三连并指出还想看的细节。',
    ].join('\n');
  }
  if (platform === 'kuaishou') {
    return [
      `${points[0]}`,
      `记住就三句：${points.slice(0, 3).join('；')}`,
      hook,
      hintLine,
      '觉得实在就转给需要的人，评论区我按你的情况再说。',
    ].join('\n');
  }
  if (platform === 'weixin') {
    return [
      `我想先跟你说结论：${points[0]}`,
      `具体可以这样做：${points.slice(0, 3).join('，')}`,
      hook,
      hintLine,
      '你要是也遇到同样情况，评论区告诉我，我们按平台规则公开交流。',
    ].join('\n');
  }
  return [
    `先给结论：${points[0]}`,
    '',
    '依据和做法：',
    ...points.slice(0, 4).map((item, index) => `${index + 1}. ${item}`),
    '',
    '适用边界：以上是针对当前素材的整理，不是对所有场景的保证。',
    hook,
    hintLine,
  ].join('\n');
}

export function replicaDraftForPlatform(
  platform: ViralLabPlatform,
  title: string,
  body: string,
  report: ViralDiagnosisReport,
): ReplicaDraft {
  const meta = VIRAL_LAB_PLATFORMS.find((item) => item.id === platform)!;
  const nextTitle = rewriteTitle(platform, softenClaims(title));
  const nextBody = rewriteBody(platform, title, body, report);
  if (nextBody.replace(/\s+/g, '') === body.replace(/\s+/g, '')) {
    throw new Error('复刻结果与原文过于接近，已停止写入草稿');
  }
  return {
    platform,
    platformLabel: meta.label,
    title: nextTitle,
    body: labelAiGeneratedText(nextBody),
    tags: [meta.label, '防搬运复刻', '待人工发布'],
    contentType: CONTENT_TYPE[platform],
    skillId: PLATFORM_SKILL[platform],
  };
}

export function replicaDraftsForPlatforms(
  platforms: ViralLabPlatform[],
  title: string,
  body: string,
  report: ViralDiagnosisReport,
): ReplicaDraft[] {
  return platforms.map((platform) => replicaDraftForPlatform(platform, title, body, report));
}
