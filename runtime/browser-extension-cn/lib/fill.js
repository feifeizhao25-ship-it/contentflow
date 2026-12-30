(function (root) {
  const payloadApi = root.FenfaxiaPayload || (typeof require === 'function' ? require('./payload.js') : null);
  const uploadApi = root.FenfaxiaUpload || (typeof require === 'function' ? require('./upload.js') : null);
  const adapterApi = root.FenfaxiaAdapters || (typeof require === 'function' ? require('./adapters.js') : null);

  function dispatchInputEvents(element, value) {
    const view = element.ownerDocument && element.ownerDocument.defaultView;
    const Composition = (view && view.CompositionEvent) || (typeof CompositionEvent === 'function' ? CompositionEvent : null);
    const Input = (view && view.InputEvent) || (typeof InputEvent === 'function' ? InputEvent : null);
    if (Composition) {
      element.dispatchEvent(new Composition('compositionstart', { bubbles: true, data: '' }));
      element.dispatchEvent(new Composition('compositionend', { bubbles: true, data: String(value || '') }));
    }
    if (Input) {
      element.dispatchEvent(new Input('input', { bubbles: true, data: String(value || ''), inputType: 'insertText' }));
    } else {
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setNativeValue(element, value) {
    if (!element) return false;
    const tag = String(element.tagName || '').toLowerCase();
    if (element.focus) element.focus();
    if (tag === 'div' || (element.getAttribute && element.getAttribute('contenteditable') === 'true')) {
      element.textContent = value;
      dispatchInputEvents(element, value);
      return true;
    }
    const proto = tag === 'textarea'
      ? (typeof HTMLTextAreaElement !== 'undefined' ? HTMLTextAreaElement.prototype : null)
      : (typeof HTMLInputElement !== 'undefined' ? HTMLInputElement.prototype : null);
    const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    if (descriptor && descriptor.set) descriptor.set.call(element, value);
    else element.value = value;
    dispatchInputEvents(element, value);
    return true;
  }

  function stepReceipts(result) {
    const steps = [];
    steps.push(result.located ? `已定位页面${result.platformName ? `（${result.platformName}）` : ''}` : '未识别到支持的发布页');
    steps.push(result.titleFilled ? '已填标题' : (result.titleAttempted ? '未找到标题框' : '未提供标题'));
    steps.push(result.bodyFilled ? '已填正文' : (result.bodyAttempted ? '未找到正文框' : '未提供正文'));
    if (result.tagsFilled) steps.push('已填话题');
    if (result.coverUploaded) steps.push(`已放入封面 ${result.coverUploaded} 张`);
    if (result.imagesUploaded) steps.push(`已放入配图 ${result.imagesUploaded} 张`);
    if (result.videoUploaded) steps.push(`已放入视频 ${result.videoUploaded} 个`);
    if (result.fallbackNeeded) steps.push('部分素材需手动选择文件');
    steps.push('待人工确认发布');
    return steps;
  }

  function statusText(result) {
    const parts = [];
    if (result.titleFilled) parts.push('标题');
    if (result.bodyFilled) parts.push('正文');
    if (result.tagsFilled) parts.push('话题');
    const filled = parts.length ? `已填入${parts.join('/')}` : '没有找到可填写的标题或正文框';
    const media = [];
    if (result.coverUploaded) media.push(`封面 ${result.coverUploaded} 张`);
    if (result.imagesUploaded) media.push(`配图 ${result.imagesUploaded} 张`);
    if (result.videoUploaded) media.push(`视频 ${result.videoUploaded} 个`);
    const uploaded = media.length ? `，并自动上传${media.join('、')}` : '';
    const fallback = result.fallbackNeeded
      ? '。部分素材未能自动上传，请用「下载素材」后在平台手动选择文件'
      : '';
    const steps = (result.steps && result.steps.length ? result.steps : stepReceipts(result)).join(' → ');
    return `${steps}。${filled}${uploaded}${fallback}；请核对后点击平台「发布」按钮`;
  }

  function showBanner(doc, text, fallbackAssets) {
    if (!doc || !doc.body) return;
    const old = doc.getElementById && doc.getElementById('fenfaxia-fill-banner');
    if (old && old.remove) old.remove();
    const banner = doc.createElement('div');
    banner.id = 'fenfaxia-fill-banner';
    banner.setAttribute('role', 'status');
    banner.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#111827;color:#fff;padding:10px 12px;border-radius:8px;font-size:13px;max-width:320px;line-height:1.5;font-family:PingFang SC,Noto Sans SC,sans-serif;';
    const message = doc.createElement('div');
    message.textContent = text;
    banner.appendChild(message);
    if (fallbackAssets && fallbackAssets.length) {
      const hint = doc.createElement('div');
      hint.style.marginTop = '8px';
      hint.textContent = '当前平台限制了自动上传，或素材体积较大。请点下方按钮下载素材，再在发布页手动选择这些文件。助手不会替你点击发布。';
      banner.appendChild(hint);
      fallbackAssets.forEach((asset, index) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.textContent = `下载素材 ${index + 1}：${asset.filename || '文件'}`;
        button.style.cssText = 'display:block;margin-top:6px;width:100%;padding:6px;border:0;border-radius:6px;background:#4f46e5;color:#fff;';
        button.addEventListener('click', () => {
          const link = doc.createElement('a');
          link.href = asset.objectUrl || asset.url;
          link.download = asset.filename || `素材-${index + 1}`;
          doc.body.appendChild(link);
          link.click();
          link.remove();
        });
        banner.appendChild(button);
      });
    }
    doc.body.appendChild(banner);
  }

  async function loadFile(asset, fetchMedia) {
    if (!asset || !asset.url) return null;
    const fetched = await fetchMedia(asset);
    if (!fetched || !fetched.ok) return { failed: true, tooLarge: Boolean(fetched && fetched.tooLarge), message: fetched && fetched.message };
    return { file: uploadApi.fileFromBytes(fetched.bytes, asset.filename, fetched.mimeType || asset.mimeType) };
  }

  async function fillPage(doc, rawPayload, options) {
    const payload = payloadApi.normalizePayload(rawPayload);
    const pageUrl = (options && options.url) || (doc.location && doc.location.href) || '';
    const adapter = adapterApi.adapterFor(pageUrl);
    const result = {
      located: Boolean(adapter),
      platformName: adapter ? adapter.name : '',
      titleFilled: false,
      bodyFilled: false,
      tagsFilled: false,
      titleAttempted: Boolean(payload.title),
      bodyAttempted: Boolean(payload.body),
      coverUploaded: 0,
      imagesUploaded: 0,
      videoUploaded: 0,
      fallbackNeeded: false,
      fallbackAssets: [],
      adapter: adapter ? adapter.id : '',
      steps: [],
    };
    const report = options && options.onProgress;
    if (report) report({ stage: 'located', message: result.located ? `已定位页面（${result.platformName}）` : '未识别到支持的发布页' });

    const titleEl = adapterApi.queryFirst(doc, adapter ? adapter.title : ['input[placeholder*="标题"]', 'textarea[placeholder*="标题"]', '#title']);
    if (payload.title && titleEl && setNativeValue(titleEl, payload.title)) {
      result.titleFilled = true;
      if (report) report({ stage: 'title', message: '已填标题' });
    }

    const tagEl = adapter && adapter.tags ? adapterApi.queryFirst(doc, adapter.tags) : null;
    const bodyEl = adapterApi.queryFirst(doc, adapter ? adapter.body : ['textarea[placeholder*="正文"]', 'div[contenteditable="true"]']);
    const bodyText = tagEl ? payload.body : [payload.body, payload.tags].filter(Boolean).join('\n');
    if (bodyText && bodyEl && setNativeValue(bodyEl, bodyText)) {
      result.bodyFilled = Boolean(payload.body);
      if (!tagEl) result.tagsFilled = Boolean(payload.tags);
      if (report) report({ stage: 'body', message: '已填正文' });
    }
    if (payload.tags && tagEl && setNativeValue(tagEl, payload.tags)) {
      result.tagsFilled = true;
      if (report) report({ stage: 'tags', message: '已填话题' });
    }

    const fetchMedia = (options && options.fetchMedia) || (async () => ({ ok: false }));
    const tryUpload = async (kind, assets, selectors) => {
      const files = [];
      for (const asset of assets) {
        if (report) report({ stage: 'media', message: `正在准备${asset.filename || '素材'}` });
        const loaded = await loadFile(asset, fetchMedia);
        if (loaded && loaded.file) files.push({ file: loaded.file, asset });
        else {
          result.fallbackAssets.push(asset);
          if (loaded && loaded.tooLarge) result.tooLarge = true;
        }
      }
      if (!files.length) {
        if (assets.length) result.fallbackNeeded = true;
        return 0;
      }
      const input = uploadApi.pickFileInput(doc, selectors.concat(uploadApi.defaultSelectors(kind)));
      const assigned = input && uploadApi.assignFilesToInput(input, files.map((item) => item.file));
      if (!assigned) {
        result.fallbackNeeded = true;
        files.forEach((item) => result.fallbackAssets.push(item.asset));
        return 0;
      }
      return files.length;
    };

    if (payload.cover) {
      result.coverUploaded = await tryUpload('cover', [payload.cover], adapter ? adapter.cover : []);
    }
    if (payload.images.length) {
      result.imagesUploaded = await tryUpload('images', payload.images, adapter ? adapter.images : []);
    }
    if (payload.video) {
      result.videoUploaded = await tryUpload('video', [payload.video], adapter ? adapter.video : []);
    }

    result.steps = stepReceipts(result);
    const message = statusText(result);
    showBanner(doc, message, result.fallbackNeeded ? result.fallbackAssets : []);
    result.ok = result.titleFilled || result.bodyFilled || result.coverUploaded || result.imagesUploaded || result.videoUploaded;
    result.message = message;
    if (report) report({ stage: 'awaiting_human', message: '待人工确认发布' });
    return result;
  }

  const api = { fillPage, setNativeValue, statusText, showBanner, stepReceipts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaFill = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
