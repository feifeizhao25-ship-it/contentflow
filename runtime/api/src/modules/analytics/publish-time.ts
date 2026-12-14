export interface TimedSample {
  hour: number;
  views: number;
  saves: number;
}

/** 样本不足 20 条时不给建议。小时按调用方已经换成的北京时间。 */
export function suggestPublishHour(samples: readonly TimedSample[]): { available: false; message: '样本不足' } | { available: true; hour: number; sampleSize: number; basis: string } {
  if (samples.length < 20) return { available: false, message: '样本不足' };
  const buckets = new Map<number, { views: number; saves: number; n: number }>();
  for (const sample of samples) {
    if (sample.hour < 0 || sample.hour > 23 || sample.views <= 0) continue;
    const bucket = buckets.get(sample.hour) ?? { views: 0, saves: 0, n: 0 };
    bucket.views += sample.views;
    bucket.saves += sample.saves;
    bucket.n += 1;
    buckets.set(sample.hour, bucket);
  }
  if (buckets.size === 0) return { available: false, message: '样本不足' };
  let bestHour = 0;
  let bestRate = -1;
  for (const [hour, bucket] of buckets) {
    const rate = bucket.saves / bucket.views;
    if (rate > bestRate) { bestRate = rate; bestHour = hour; }
  }
  return {
    available: true,
    hour: bestHour,
    sampleSize: samples.length,
    basis: `依据最近 ${samples.length} 条已填写或接口返回的数据，按北京时间比较各小时的收藏率，不保证下一次发布的结果`,
  };
}
