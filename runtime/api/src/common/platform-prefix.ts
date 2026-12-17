/** 生成标题和草稿标题里不该带平台名。只去掉开头的「抖音：」这类前缀，不动正文里的平台名。 */
const DOMESTIC_PLATFORM_PREFIX = /^(?:抖音|小红书|视频号|公众号|微信公众号|哔哩哔哩|B站|b站|微博|知乎)\s*[:：]\s*/i;

export function stripDomesticPlatformPrefix(text: string): string {
  let value = String(text ?? '').trim();
  for (let i = 0; i < 3 && DOMESTIC_PLATFORM_PREFIX.test(value); i += 1) {
    value = value.replace(DOMESTIC_PLATFORM_PREFIX, '').trim();
  }
  return value;
}
