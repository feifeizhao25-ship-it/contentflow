(function (root) {
  const adapters = [
    {
      id: 'xhs',
      name: '小红书',
      hosts: ['creator.xiaohongshu.com'],
      publishHints: ['/publish', '/publish/publish'],
      analyticsHints: ['/statistics', '/data', '/analytics', '/creator/data'],
      title: [
        'input[placeholder*="标题"]',
        'textarea[placeholder*="标题"]',
        'input[placeholder*="填写标题"]',
        '.title-input input',
        '#title',
      ],
      body: [
        'textarea[placeholder*="正文"]',
        'div[contenteditable="true"][data-placeholder*="正文"]',
        'div[contenteditable="true"]',
        'textarea[placeholder*="内容"]',
        'textarea[placeholder*="描述"]',
      ],
      tags: [
        'input[placeholder*="话题"]',
        'input[placeholder*="标签"]',
        'input[placeholder*="添加话题"]',
      ],
      cover: [
        'input[type="file"][accept*="image"][name*="cover" i]',
        'input[type="file"][accept*="image"]',
      ],
      images: [
        'input[type="file"][accept*="image"][multiple]',
        'input[type="file"][accept*="image"]',
      ],
      video: [
        'input[type="file"][accept*="video"]',
        'input[type="file"][accept*="mp4"]',
      ],
    },
    {
      id: 'douyin',
      name: '抖音',
      hosts: ['creator.douyin.com'],
      publishHints: ['/creator-micro/content/upload', '/content/upload', '/publish'],
      analyticsHints: ['/creator-micro/data', '/data', '/analytics', '/following'],
      title: [
        'input[placeholder*="标题"]',
        'input[placeholder*="作品"]',
        'input[placeholder*="填写作品标题"]',
      ],
      body: [
        'textarea[placeholder*="描述"]',
        'div[contenteditable="true"]',
        'textarea[placeholder*="简介"]',
        'textarea[placeholder*="添加作品描述"]',
      ],
      tags: [
        'input[placeholder*="话题"]',
        'input[placeholder*="添加话题"]',
        'input[placeholder*="#"]',
      ],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"][accept*="mp4"]', 'input[type="file"]'],
    },
    {
      id: 'wechat_mp',
      name: '公众号',
      hosts: ['mp.weixin.qq.com'],
      publishHints: ['/cgi-bin/appmsg'],
      analyticsHints: ['/misc/appmsganalysis', '/cgi-bin/home'],
      title: ['#title', 'input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
      body: ['#ueditor_0', 'div[contenteditable="true"]', 'textarea[placeholder*="正文"]'],
      tags: ['input[placeholder*="标签"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'bilibili',
      name: 'B站',
      hosts: ['member.bilibili.com'],
      publishHints: ['/platform/upload', '/york/videoup'],
      analyticsHints: ['/platform/data', '/platform/home', '/data-up'],
      title: [
        'input[placeholder*="标题"]',
        'input[name*="title" i]',
        'input[placeholder*="稿件标题"]',
      ],
      body: [
        'textarea[placeholder*="简介"]',
        'div[contenteditable="true"]',
        'textarea[placeholder*="内容"]',
        'textarea[placeholder*="填写更全面的相关信息"]',
      ],
      tags: [
        'input[placeholder*="标签"]',
        'input[placeholder*="按回车键创建标签"]',
        'input[placeholder*="参与话题"]',
      ],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"][accept*="mp4"]', 'input[type="file"]'],
    },
    {
      id: 'weixin',
      name: '视频号',
      hosts: ['channels.weixin.qq.com'],
      publishHints: ['/platform/post', '/post/create'],
      analyticsHints: ['/platform/statistic', '/platform/data', '/statistic'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]', 'input[placeholder*="概括视频"]'],
      body: [
        'textarea[placeholder*="描述"]',
        'div[contenteditable="true"]',
        'textarea[placeholder*="内容"]',
        'textarea[placeholder*="添加描述"]',
      ],
      tags: ['input[placeholder*="话题"]', 'input[placeholder*="#"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
    {
      id: 'zhihu',
      name: '知乎',
      hosts: ['zhuanlan.zhihu.com', 'www.zhihu.com'],
      publishHints: ['/write', '/creator'],
      analyticsHints: ['/creator/analytics', '/organization/analytics', '/data'],
      title: ['textarea[placeholder*="标题"]', 'input[placeholder*="标题"]', 'textarea[placeholder*="请输入标题"]'],
      body: ['div[contenteditable="true"]', 'textarea[placeholder*="正文"]', '.public-DraftEditor-content'],
      tags: ['input[placeholder*="话题"]', 'input[placeholder*="搜索话题"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'weibo',
      name: '微博',
      hosts: ['weibo.com'],
      publishHints: [],
      analyticsHints: ['/data', '/profile'],
      title: ['input[placeholder*="标题"]'],
      body: ['textarea[placeholder*="分享"]', 'textarea[placeholder*="新鲜"]', 'div[contenteditable="true"]', 'textarea'],
      tags: ['input[placeholder*="话题"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"][multiple]', 'input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'toutiao',
      name: '今日头条',
      hosts: ['mp.toutiao.com'],
      publishHints: ['/profile_v4/graphic/publish', '/profile_v4/xigua/upload-video', '/publish'],
      analyticsHints: ['/profile_v4/analysis', '/profile_v4/data', '/analysis'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]', 'textarea[placeholder*="请输入文章标题"]'],
      body: [
        'div[contenteditable="true"]',
        'textarea[placeholder*="正文"]',
        'div[contenteditable="true"][data-placeholder*="正文"]',
      ],
      tags: ['input[placeholder*="标签"]', 'input[placeholder*="话题"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
    {
      id: 'baijiahao',
      name: '百家号',
      hosts: ['baijiahao.baidu.com'],
      publishHints: [],
      analyticsHints: [],
      title: ['input[placeholder*="标题"]'],
      body: ['div[contenteditable="true"]', 'textarea[placeholder*="正文"]'],
      tags: ['input[placeholder*="标签"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'kuaishou',
      name: '快手',
      hosts: ['cp.kuaishou.com'],
      publishHints: ['/article/publish'],
      analyticsHints: ['/statistics', '/data'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]', 'input[placeholder*="作品"]'],
      body: ['textarea[placeholder*="描述"]', 'textarea[placeholder*="简介"]', 'div[contenteditable="true"]', 'textarea[placeholder*="内容"]'],
      tags: ['input[placeholder*="话题"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
  ];

  const CORE_PLATFORM_IDS = ['xhs', 'douyin', 'weixin', 'toutiao', 'zhihu', 'bilibili'];

  function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
  }

  function pathOf(url) {
    try { return new URL(url).pathname.toLowerCase(); } catch { return ''; }
  }

  function adapterFor(url) {
    const host = hostOf(url);
    return adapters.find((item) => item.hosts.some((allowed) => host === allowed || host.endsWith('.' + allowed))) || null;
  }

  function pathMatches(url, hints) {
    const path = pathOf(url);
    if (!path || !hints || !hints.length) return false;
    return hints.some((hint) => path.includes(String(hint).toLowerCase()));
  }

  function isAnalyticsPage(url) {
    const adapter = adapterFor(url);
    if (!adapter) return false;
    if (pathMatches(url, adapter.analyticsHints)) return true;
    const path = pathOf(url);
    return /statistic|analytics|analysis|\/data(?:\/|$)|数据/.test(path);
  }

  function isPublishPage(url) {
    const adapter = adapterFor(url);
    if (!adapter) return false;
    if (isAnalyticsPage(url)) return false;
    if (pathMatches(url, adapter.publishHints)) return true;
    return Boolean(adapter);
  }

  function queryIn(doc, selectors) {
    if (!doc || !doc.querySelector) return null;
    for (const selector of selectors || []) {
      try {
        const found = doc.querySelector(selector);
        if (found) return found;
      } catch { /* 忽略无效选择器 */ }
    }
    return null;
  }

  function queryFirst(doc, selectors) {
    const direct = queryIn(doc, selectors);
    if (direct) return direct;
    if (!doc || !doc.querySelectorAll) return null;
    const frames = doc.querySelectorAll('iframe');
    for (const frame of frames) {
      try {
        const inner = frame.contentDocument;
        const found = queryIn(inner, selectors);
        if (found) return found;
      } catch { /* 跨域框架不读取 */ }
    }
    return null;
  }

  const api = {
    adapters,
    CORE_PLATFORM_IDS,
    adapterFor,
    queryFirst,
    isPublishPage,
    isAnalyticsPage,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaAdapters = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
