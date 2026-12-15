/** Encouragement follows stored publish counts. Zero published is never called a good rhythm. */
export function encouragementFor(published7d: number, serverTitle: string): string {
  const published = Number.isFinite(published7d) && published7d > 0 ? Math.floor(published7d) : 0;
  if (published <= 0) return 'Nothing went out in the last 7 days. That is not a good rhythm.';
  if (/nice rhythm/i.test(serverTitle)) return serverTitle;
  return `${published} published in the last 7 days.`;
}
