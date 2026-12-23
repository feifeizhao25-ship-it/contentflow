/** 国内数据回流标准表格模板。只提供表头，不预填任何播放或互动数字。 */
export const ENGAGEMENT_CSV_HEADER = '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝';

export function engagementCsvTemplate(): string {
  return `${ENGAGEMENT_CSV_HEADER}\n`;
}

export function engagementCsvTemplateNotice(): string {
  return '请按表头填写已发布任务的真实指标。没有从平台后台核对过的数字不要填写，也不要编造。';
}
