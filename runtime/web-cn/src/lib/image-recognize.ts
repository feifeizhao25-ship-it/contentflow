import { AI_TEXT_LABEL } from './ai-content-label';

export const IMAGE_RECOGNIZE_MAX_BYTES = 4 * 1024 * 1024;

export type ImageRecognizeResult = {
  summary: string;
  visibleText: string;
  topics: string[];
  notice: string;
  aiGenerated: boolean;
  aiLabel: string;
};

function asRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
}

/** 解析拍照识别响应。兼容 aiLabel / ai_label；aiGenerated 为真且没有文案时回退国内显式标识。 */
export function parseImageRecognizeResult(payload: unknown): ImageRecognizeResult {
  const json = asRecord(payload);
  const aiGenerated = json.aiGenerated === true || json.ai_generated === true;
  const rawLabel = String(json.aiLabel ?? json.ai_label ?? '').trim();
  const topics = Array.isArray(json.topics)
    ? json.topics.map((item) => String(item).trim()).filter(Boolean)
    : [];
  const notice = String(json.notice ?? '').trim();
  return {
    summary: String(json.summary ?? '').trim(),
    visibleText: String(json.visibleText ?? json.visible_text ?? '').trim(),
    topics,
    notice: notice || '识别完成，发布前请人工核对。',
    aiGenerated,
    aiLabel: rawLabel || (aiGenerated ? AI_TEXT_LABEL : ''),
  };
}

export function recognizeImageMime(file: { type?: string; name?: string }): string {
  const type = String(file.type ?? '').trim().toLowerCase();
  if (type === 'image/jpg') return 'image/jpeg';
  if (type === 'image/jpeg' || type === 'image/png' || type === 'image/webp') return type;
  const name = String(file.name ?? '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return '';
}

export function checkRecognizeImageFile(file: { size: number; type?: string; name?: string }): { ok: true } | { ok: false; message: string } {
  const mime = recognizeImageMime(file);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    return { ok: false, message: '只支持常见静态图片，请换一张再试' };
  }
  if (file.size <= 0) return { ok: false, message: '没有读到图片，请换一张再试' };
  if (file.size > IMAGE_RECOGNIZE_MAX_BYTES) return { ok: false, message: '图片需小于 4MB，请压缩后再识别' };
  return { ok: true };
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('图片内容无法读取，请换一张再试'));
    reader.onload = () => {
      const value = String(reader.result ?? '');
      const comma = value.indexOf(',');
      resolve(comma >= 0 ? value.slice(comma + 1) : value);
    };
    reader.readAsDataURL(file);
  });
}
