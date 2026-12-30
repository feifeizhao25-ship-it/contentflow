(function (root) {
  const adapterApi = root.FenfaxiaAdapters || (typeof require === 'function' ? require('./adapters.js') : null);

  const FIELD_PATTERNS = {
    views: [/播放量?/, /阅读量?/, /观看量?/, /浏览量?/, /播放次数/, /阅读次数/],
    likes: [/点赞量?/, /获赞/, /喜欢/],
    comments: [/评论量?/, /评论数/],
    saves: [/收藏量?/, /收藏数/, /喜欢收藏/],
    shares: [/分享量?/, /转发量?/, /分享数/],
    followers: [/净增粉丝/, /涨粉/, /新增粉丝/, /粉丝增长/],
  };

  function parseCount(raw) {
    const text = String(raw || '').replace(/,/g, '').trim();
    const match = text.match(/^(-?[\d.]+)\s*([万亿wWkK])?/);
    if (!match) return null;
    let value = Number(match[1]);
    if (!Number.isFinite(value) || value < 0) return null;
    const unit = match[2] || '';
    if (unit === '万' || unit === 'w' || unit === 'W') value *= 10000;
    if (unit === '亿') value *= 100000000;
    if (unit === 'k' || unit === 'K') value *= 1000;
    return Math.round(value);
  }

  function visibleText(doc) {
    if (!doc) return '';
    if (doc.body && typeof doc.body.innerText === 'string') return doc.body.innerText;
    if (typeof doc.innerText === 'string') return doc.innerText;
    return String(doc.textContent || '');
  }

  function findLabeledCount(text, labels) {
    for (const label of labels) {
      const pattern = new RegExp(`${label.source}[^\\d万亿]{0,12}([\\d.,]+\\s*[万亿wWkK]?)`);
      const match = text.match(pattern);
      if (match) {
        const value = parseCount(match[1]);
        if (value != null) return value;
      }
    }
    return null;
  }

  function collectFromDocument(doc, url) {
    const adapter = adapterApi.adapterFor(url || (doc && doc.location && doc.location.href) || '');
    const text = visibleText(doc).replace(/\s+/g, ' ');
    const metrics = {
      views: findLabeledCount(text, FIELD_PATTERNS.views),
      likes: findLabeledCount(text, FIELD_PATTERNS.likes),
      comments: findLabeledCount(text, FIELD_PATTERNS.comments),
      saves: findLabeledCount(text, FIELD_PATTERNS.saves),
      shares: findLabeledCount(text, FIELD_PATTERNS.shares),
      followers: findLabeledCount(text, FIELD_PATTERNS.followers),
    };
    const found = Object.keys(metrics).filter((key) => metrics[key] != null);
    return {
      ok: found.length > 0,
      platform: adapter ? adapter.id : '',
      platformName: adapter ? adapter.name : '',
      pageUrl: url || '',
      analyticsPage: adapterApi.isAnalyticsPage(url || ''),
      metrics,
      found,
      message: found.length
        ? `已从本页识别 ${found.length} 项可见指标，请核对后再回传多端燕。`
        : '本页没有识别到阅读、点赞等可见数字。请打开创作者数据页后再采集，或改用表格导入。',
    };
  }

  function toCsvRow(taskId, pageUrl, metrics) {
    const cell = (value) => (value == null ? '0' : String(value));
    return [
      '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝',
      [
        taskId || '',
        pageUrl || '',
        cell(metrics.views),
        cell(metrics.likes),
        cell(metrics.comments),
        cell(metrics.saves),
        cell(metrics.shares),
        '0',
        cell(metrics.followers),
      ].join(','),
    ].join('\n');
  }

  const api = { parseCount, collectFromDocument, toCsvRow, FIELD_PATTERNS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaMetrics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
