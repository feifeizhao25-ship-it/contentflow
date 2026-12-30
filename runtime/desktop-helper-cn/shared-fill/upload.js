(function (root) {
  function dataTransferCtor() {
    if (typeof DataTransfer === 'function') return DataTransfer;
    if (root && typeof root.DataTransfer === 'function') return root.DataTransfer;
    return null;
  }

  function fileCtor() {
    if (typeof File === 'function') return File;
    if (root && typeof root.File === 'function') return root.File;
    return null;
  }

  function bytesFromBase64(base64) {
    if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(base64, 'base64'));
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }

  function fileFromBytes(bytes, filename, mimeType) {
    const FileImpl = fileCtor();
    const type = mimeType || 'application/octet-stream';
    if (FileImpl) return new FileImpl([bytes], filename || '素材', { type });
    const blob = new Blob([bytes], { type });
    blob.name = filename || '素材';
    return blob;
  }

  /**
   * 把文件写进平台标准的 <input type="file">。
   * 成功返回 true；浏览器或页面拦截程序化赋值时返回 false，由调用方走下载兜底。
   */
  function assignFilesToInput(input, files) {
    if (!input || String(input.type || '').toLowerCase() !== 'file') return false;
    const list = Array.isArray(files) ? files.filter(Boolean) : [];
    if (!list.length) return false;
    const Transfer = dataTransferCtor();
    if (!Transfer) return false;
    try {
      const transfer = new Transfer();
      for (const file of list) transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return Boolean(input.files && input.files.length);
    } catch {
      return false;
    }
  }

  function pickFileInput(doc, selectors) {
    const rootDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!rootDoc || !rootDoc.querySelector) return null;
    for (const selector of selectors || []) {
      try {
        const found = rootDoc.querySelector(selector);
        if (found && String(found.type || '').toLowerCase() === 'file') return found;
      } catch { /* 忽略无效选择器 */ }
    }
    return null;
  }

  function defaultSelectors(kind) {
    if (kind === 'video') {
      return [
        'input[type="file"][accept*="video"]',
        'input[type="file"][accept*="mp4"]',
        'input[type="file"][name*="video" i]',
      ];
    }
    if (kind === 'cover') {
      return [
        'input[type="file"][accept*="image"][name*="cover" i]',
        'input[type="file"][accept*="image"][id*="cover" i]',
        'input[type="file"][accept*="image"]',
      ];
    }
    return [
      'input[type="file"][accept*="image"][multiple]',
      'input[type="file"][accept*="image"]',
      'input[type="file"]',
    ];
  }

  const api = { assignFilesToInput, pickFileInput, defaultSelectors, fileFromBytes, bytesFromBase64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaUpload = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
