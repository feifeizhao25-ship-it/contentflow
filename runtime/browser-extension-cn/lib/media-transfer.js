(function (root) {
  /** 超过该体积不再整文件塞进扩展消息，改为引导用户本地下载后手动选择。 */
  const MEMORY_LIMIT_BYTES = 48 * 1024 * 1024;
  const CHUNK_BYTES = 512 * 1024;

  function formatBytes(size) {
    const n = Number(size) || 0;
    if (n < 1024) return `${n} 字节`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function overLimit(size, limit) {
    const cap = Number(limit) > 0 ? Number(limit) : MEMORY_LIMIT_BYTES;
    return Number(size) > cap;
  }

  function chunkCount(size, chunkBytes) {
    const total = Math.max(0, Number(size) || 0);
    const step = Number(chunkBytes) > 0 ? Number(chunkBytes) : CHUNK_BYTES;
    return total === 0 ? 0 : Math.ceil(total / step);
  }

  function sliceRange(size, index, chunkBytes) {
    const step = Number(chunkBytes) > 0 ? Number(chunkBytes) : CHUNK_BYTES;
    const start = Math.max(0, Number(index) || 0) * step;
    const end = Math.min(Number(size) || 0, start + step);
    return { start, end, length: Math.max(0, end - start) };
  }

  const api = { MEMORY_LIMIT_BYTES, CHUNK_BYTES, formatBytes, overLimit, chunkCount, sliceRange };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FenfaxiaMediaTransfer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
