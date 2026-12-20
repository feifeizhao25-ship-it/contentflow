import * as fs from 'node:fs';
import type { Request, Response } from 'express';

export type ByteRange = { start: number; end: number };

/**
 * Parse a single HTTP Range header for a known file size.
 * Returns null when the header is absent or not a single bytes range (caller serves the whole file).
 * Returns 'unsatisfiable' when the range cannot be served (HTTP 416).
 */
export function parseByteRange(header: string | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header) return null;
  const raw = header.trim();
  if (!/^bytes=/i.test(raw) || raw.includes(',')) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(raw);
  if (!match) return null;
  const startRaw = match[1];
  const endRaw = match[2];
  if (startRaw === '' && endRaw === '') return null;
  if (size <= 0) return 'unsatisfiable';

  if (startRaw === '') {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'unsatisfiable';
    const start = Math.max(size - suffix, 0);
    return { start, end: size - 1 };
  }

  const start = Number(startRaw);
  if (!Number.isFinite(start) || start < 0 || start >= size) return 'unsatisfiable';
  const end = endRaw === '' ? size - 1 : Number(endRaw);
  if (!Number.isFinite(end) || end < start) return 'unsatisfiable';
  return { start, end: Math.min(end, size - 1) };
}

export function applyVideoHeaders(res: Response, mimeType: string): void {
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

/** Stream a local MP4 with Range / 206 support so AVPlayer, Safari and ExoPlayer can seek. */
export function sendVideoFile(req: Request, res: Response, filePath: string, size: number, mimeType = 'video/mp4'): void {
  applyVideoHeaders(res, mimeType);
  const range = parseByteRange(typeof req.headers.range === 'string' ? req.headers.range : undefined, size);
  if (range === 'unsatisfiable') {
    res.status(416);
    res.setHeader('Content-Range', `bytes */${size}`);
    res.setHeader('Content-Length', '0');
    res.end();
    return;
  }

  const head = String(req.method || 'GET').toUpperCase() === 'HEAD';
  if (!range) {
    res.status(200);
    res.setHeader('Content-Length', String(size));
    if (head) {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.status(206);
  res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  res.setHeader('Content-Length', String(range.end - range.start + 1));
  if (head) {
    res.end();
    return;
  }
  fs.createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
}
