(function (root) {
  const adapters = [
    {
      id: 'xhs',
      name: '小红书',
      hosts: ['creator.xiaohongshu.com'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]', '#title'],
      body: ['textarea[placeholder*="正文"]', 'div[contenteditable="true"]', 'textarea[placeholder*="内容"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"][multiple]', 'input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'douyin',
      name: '抖音',
      hosts: ['creator.douyin.com'],
      title: ['input[placeholder*="标题"]', 'input[placeholder*="作品"]'],
      body: ['textarea[placeholder*="描述"]', 'div[contenteditable="true"]', 'textarea[placeholder*="简介"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
    {
      id: 'wechat_mp',
      name: '公众号',
      hosts: ['mp.weixin.qq.com'],
      title: ['#title', 'input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
      body: ['#ueditor_0', 'div[contenteditable="true"]', 'textarea[placeholder*="正文"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'bilibili',
      name: 'B站',
      hosts: ['member.bilibili.com'],
      title: ['input[placeholder*="标题"]', 'input[name*="title" i]'],
      body: ['textarea[placeholder*="简介"]', 'div[contenteditable="true"]', 'textarea[placeholder*="内容"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
    {
      id: 'weixin',
      name: '视频号',
      hosts: ['channels.weixin.qq.com'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
      body: ['textarea[placeholder*="描述"]', 'div[contenteditable="true"]', 'textarea[placeholder*="内容"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
    {
      id: 'zhihu',
      name: '知乎',
      hosts: ['zhuanlan.zhihu.com', 'www.zhihu.com'],
      title: ['textarea[placeholder*="标题"]', 'input[placeholder*="标题"]'],
      body: ['div[contenteditable="true"]', 'textarea[placeholder*="正文"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'weibo',
      name: '微博',
      hosts: ['weibo.com'],
      title: ['input[placeholder*="标题"]'],
      body: ['textarea[placeholder*="分享"]', 'textarea[placeholder*="新鲜"]', 'div[contenteditable="true"]', 'textarea'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"][multiple]', 'input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'toutiao',
      name: '今日头条',
      hosts: ['mp.toutiao.com'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]'],
      body: ['div[contenteditable="true"]', 'textarea[placeholder*="正文"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'baijiahao',
      name: '百家号',
      hosts: ['baijiahao.baidu.com'],
      title: ['input[placeholder*="标题"]'],
      body: ['div[contenteditable="true"]', 'textarea[placeholder*="正文"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]'],
    },
    {
      id: 'kuaishou',
      name: '快手',
      hosts: ['cp.kuaishou.com'],
      title: ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]', 'input[placeholder*="作品"]'],
      body: ['textarea[placeholder*="描述"]', 'textarea[placeholder*="简介"]', 'div[contenteditable="true"]', 'textarea[placeholder*="内容"]'],
      cover: ['input[type="file"][accept*="image"]'],
      images: ['input[type="file"][accept*="image"]'],
      video: ['input[type="file"][accept*="video"]', 'input[type="file"]'],
    },
  ];

  function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
  }

  function adapterFor(url) {
    const host = hostOf(url);
    return adapters.find((item) => item.hosts.some((allowed) => host === allowed || host.endsWith('.' + allowed))) || null;
  }

  function queryFirst(doc, selectors) {
    if (!doc || !doc.querySelector) return null;
    for (const selector of selectors || []) {
      try {
        const found = doc.querySelector(selector);
        if (found) return found;
      } catch { /* 忽略无效选择器 */ }
    }
    return null;
  }

  const api = { adapters, adapterFor, queryFirst };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaAdapters = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
