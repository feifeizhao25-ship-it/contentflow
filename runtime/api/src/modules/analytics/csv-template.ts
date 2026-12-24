/** 国内数据回流标准表格模板。表头为中文，附一行示例，导入前请删除示例。 */
export const ENGAGEMENT_CSV_HEADER = '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝';

export function engagementCsvTemplate(): string {
  return `${ENGAGEMENT_CSV_HEADER}\n示例任务编号,https://example.com/note,0,0,0,0,0,0,0\n`;
}

export function engagementCsvTemplateNotice(): string {
  return '请按表头填写已发布任务的真实指标。模板里的示例行请删除后再导入。没有从平台后台核对过的数字不要填写，也不要编造。';
}

/** HTTP 响应头只能放 ASCII。中文文件名走 RFC 5987 的 filename*。 */
export const ENGAGEMENT_CSV_DISPOSITION =
  'attachment; filename="engagement-template.csv"; filename*=UTF-8\'\'%E6%95%B0%E6%8D%AE%E5%9B%9E%E6%B5%81%E6%A8%A1%E6%9D%BF.csv';
