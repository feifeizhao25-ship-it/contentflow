/**
 * 读取用户上传的平台导出：CSV（含 GBK）、xlsx、xls。
 * 不依赖第三方表格库；xlsx 走 zip + XML，xls 走 OLE + BIFF。
 */
import { inflateRawSync } from 'zlib';
import { decodeExportText, stripBom } from './export-encoding';

export type SheetTable = { name: string; rows: string[][] };

const MAX_ROWS = 8000;
const MAX_COLS = 80;

function xmlUnescape(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

export function parseCsv(text: string): string[][] {
  const src = stripBom(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ',' || ch === '\t') {
      row.push(cell.trim());
      cell = '';
      continue;
    }
    if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((item) => item)) rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= MAX_ROWS) break;
      continue;
    }
    cell += ch;
  }
  row.push(cell.trim());
  if (row.some((item) => item) && rows.length < MAX_ROWS) rows.push(row);
  return rows.map((item) => item.slice(0, MAX_COLS));
}

function readU16(buf: Buffer, offset: number): number {
  return buf.readUInt16LE(offset);
}
function readU32(buf: Buffer, offset: number): number {
  return buf.readUInt32LE(offset);
}

function unzipEntries(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = readU32(buf, offset);
    if (sig !== 0x04034b50) break;
    const method = readU16(buf, offset + 8);
    const flags = readU16(buf, offset + 6);
    let compressed = readU32(buf, offset + 18);
    let uncompressed = readU32(buf, offset + 22);
    const nameLen = readU16(buf, offset + 26);
    const extraLen = readU16(buf, offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    let dataStart = offset + 30 + nameLen + extraLen;
    if (flags & 0x8) {
      // 数据描述符：向后找到下一个本地头或中央目录
      let scan = dataStart;
      while (scan + 4 <= buf.length) {
        const next = readU32(buf, scan);
        if (next === 0x08074b50 || next === 0x04034b50 || next === 0x02014b50) break;
        scan += 1;
      }
      compressed = Math.max(0, scan - dataStart - (readU32(buf, scan) === 0x08074b50 ? 16 : 0));
    }
    const data = buf.subarray(dataStart, dataStart + compressed);
    let raw: Buffer;
    if (method === 0) raw = Buffer.from(data);
    else if (method === 8) raw = inflateRawSync(data);
    else throw new Error('表格压缩方式无法读取');
    if (uncompressed && raw.length !== uncompressed && method === 0) {
      raw = raw.subarray(0, uncompressed);
    }
    out.set(name.replace(/\\/g, '/'), raw);
    offset = dataStart + compressed;
    if (flags & 0x8) {
      if (readU32(buf, offset) === 0x08074b50) offset += 16;
    }
  }
  if (!out.size) throw new Error('Excel 文件无法打开');
  return out;
}

function colIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, n - 1);
}

function parseSharedStrings(xml: string): string[] {
  const items: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRe.exec(xml))) {
    const texts = [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => xmlUnescape(item[1]));
    items.push(texts.join(''));
  }
  return items;
}

function parseSheetXml(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1]))) {
      const attrs = cellMatch[1] || cellMatch[3] || '';
      const body = cellMatch[2] || '';
      const ref = (attrs.match(/\br="([A-Z]+[0-9]+)"/) || [])[1] || '';
      const type = (attrs.match(/\bt="([^"]+)"/) || [])[1] || '';
      const idx = ref ? colIndex(ref) : cells.length;
      while (cells.length < idx) cells.push('');
      let value = '';
      if (type === 's') {
        const v = (body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1];
        value = shared[Number(v)] ?? '';
      } else if (type === 'inlineStr') {
        value = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => xmlUnescape(item[1])).join('');
      } else if (type === 'b') {
        value = ((body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1] || '') === '1' ? '是' : '否';
      } else {
        const v = (body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1];
        if (v != null) value = xmlUnescape(v);
      }
      cells[idx] = value.trim();
    }
    if (cells.some((item) => item)) rows.push(cells.slice(0, MAX_COLS));
    if (rows.length >= MAX_ROWS) break;
  }
  return rows;
}

function workbookSheetNames(xml: string): Array<{ name: string; rid: string }> {
  return [...xml.matchAll(/<sheet\b([^>]*)\/?>/g)].map((match) => {
    const attrs = match[1];
    return {
      name: xmlUnescape((attrs.match(/\bname="([^"]*)"/) || [])[1] || 'Sheet'),
      rid: (attrs.match(/\br:id="([^"]+)"/) || attrs.match(/\bid="([^"]+)"/) || [])[1] || '',
    };
  });
}

function workbookRels(xml: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of xml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const attrs = match[1];
    const id = (attrs.match(/\bId="([^"]+)"/) || [])[1];
    const target = (attrs.match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) map.set(id, target.replace(/^\//, '').replace(/^\.\.\//, ''));
  }
  return map;
}

export function parseXlsx(buf: Buffer): SheetTable[] {
  const files = unzipEntries(buf);
  const workbook = files.get('xl/workbook.xml')?.toString('utf8') || '';
  const rels = workbookRels(files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') || '');
  const shared = parseSharedStrings(files.get('xl/sharedStrings.xml')?.toString('utf8') || '');
  const sheets = workbookSheetNames(workbook);
  const tables: SheetTable[] = [];
  const fallback = [...files.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort();
  const targets = sheets.length
    ? sheets.map((sheet, index) => {
        const rel = rels.get(sheet.rid);
        const path = rel ? (rel.startsWith('xl/') ? rel : `xl/${rel}`) : `xl/worksheets/sheet${index + 1}.xml`;
        return { name: sheet.name, path };
      })
    : fallback.map((path, index) => ({ name: `Sheet${index + 1}`, path }));
  for (const sheet of targets) {
    const xml = files.get(sheet.path)?.toString('utf8');
    if (!xml) continue;
    tables.push({ name: sheet.name, rows: parseSheetXml(xml, shared) });
  }
  if (!tables.length) throw new Error('Excel 里没有可读取的工作表');
  return tables;
}

/** OLE 复合文档（旧版 .xls）。只读取 Workbook 流里的常用单元格。 */
function parseOleWorkbook(buf: Buffer): Buffer {
  if (buf.length < 512 || buf.readUInt32LE(0) !== 0xe011cfd0) throw new Error('不是可识别的 Excel 文件');
  const sectorShift = buf.readUInt16LE(30);
  const sectorSize = 1 << sectorShift;
  const fatSectors = buf.readUInt32LE(44);
  const dirStart = buf.readUInt32LE(48);
  const miniCutoff = buf.readUInt32LE(56);
  const miniFatStart = buf.readUInt32LE(60);
  const difat: number[] = [];
  for (let i = 0; i < 109; i += 1) difat.push(buf.readUInt32LE(76 + i * 4));
  const fat: number[] = [];
  const readSector = (index: number) => buf.subarray(512 + index * sectorSize, 512 + (index + 1) * sectorSize);
  for (const fatIndex of difat) {
    if (fatIndex >= 0xfffffffa) continue;
    const sector = readSector(fatIndex);
    for (let i = 0; i < sectorSize; i += 4) fat.push(sector.readUInt32LE(i));
    if (fat.length / (sectorSize / 4) >= fatSectors) break;
  }
  const chain = (start: number) => {
    const out: number[] = [];
    let current = start;
    const seen = new Set<number>();
    while (current < 0xfffffffa && !seen.has(current)) {
      seen.add(current);
      out.push(current);
      current = fat[current] ?? 0xfffffffe;
    }
    return out;
  };
  const readChain = (start: number, size?: number) => {
    const parts = chain(start).map(readSector);
    const joined = Buffer.concat(parts);
    return size != null ? joined.subarray(0, size) : joined;
  };
  const dir = readChain(dirStart);
  let workbook: { start: number; size: number } | null = null;
  let miniStream: { start: number; size: number } | null = null;
  for (let offset = 0; offset + 128 <= dir.length; offset += 128) {
    const nameLen = dir.readUInt16LE(offset + 64);
    const name = dir.subarray(offset, offset + Math.max(0, nameLen - 2)).toString('utf16le');
    const type = dir.readUInt8(offset + 66);
    const start = dir.readUInt32LE(offset + 116);
    const size = dir.readUInt32LE(offset + 120);
    if (type === 5) miniStream = { start, size };
    if (type === 2 && /^(Workbook|Book)$/i.test(name)) workbook = { start, size };
  }
  if (!workbook) throw new Error('Excel 文件里没有工作簿');
  if (workbook.size < miniCutoff && miniStream) {
    const miniFat = readChain(miniFatStart);
    const miniData = readChain(miniStream.start, miniStream.size);
    const miniSize = 64;
    const parts: Buffer[] = [];
    let current = workbook.start;
    const seen = new Set<number>();
    while (current < 0xfffffffa && !seen.has(current)) {
      seen.add(current);
      parts.push(miniData.subarray(current * miniSize, current * miniSize + miniSize));
      current = miniFat.readUInt32LE(current * 4);
    }
    return Buffer.concat(parts).subarray(0, workbook.size);
  }
  return readChain(workbook.start, workbook.size);
}

function parseBiff(workbook: Buffer): SheetTable[] {
  const sheets: SheetTable[] = [];
  let offset = 0;
  const records: Array<{ type: number; data: Buffer }> = [];
  while (offset + 4 <= workbook.length) {
    const type = workbook.readUInt16LE(offset);
    const size = workbook.readUInt16LE(offset + 2);
    const data = workbook.subarray(offset + 4, offset + 4 + size);
    records.push({ type, data });
    offset += 4 + size;
    if (records.length > 200000) break;
  }
  const sst: string[] = [];
  const boundSheets: Array<{ name: string; offset: number }> = [];
  for (const rec of records) {
    if (rec.type === 0x0085 && rec.data.length >= 8) {
      const nameLen = rec.data.readUInt8(6);
      const flags = rec.data.readUInt8(7);
      const name = flags & 1 ? rec.data.subarray(8, 8 + nameLen * 2).toString('utf16le') : rec.data.subarray(8, 8 + nameLen).toString('latin1');
      boundSheets.push({ name, offset: rec.data.readUInt32LE(0) });
    }
    if (rec.type === 0x00fc) {
      let p = 8;
      const total = rec.data.readUInt32LE(4);
      while (sst.length < total && p < rec.data.length) {
        if (p + 3 > rec.data.length) break;
        const chars = rec.data.readUInt16LE(p);
        const flags = rec.data.readUInt8(p + 2);
        p += 3;
        const wide = Boolean(flags & 1);
        const rich = Boolean(flags & 8);
        const asian = Boolean(flags & 4);
        let extra = 0;
        if (rich) {
          extra += 2;
        }
        if (asian) extra += 4;
        if (rich) {
          const runs = rec.data.readUInt16LE(p);
          p += 2;
          extra = runs * 4 + (asian ? 4 : 0);
        } else if (asian) {
          p += 4;
        }
        const byteLen = wide ? chars * 2 : chars;
        const raw = rec.data.subarray(p, p + byteLen);
        sst.push(wide ? raw.toString('utf16le') : raw.toString('latin1'));
        p += byteLen + (rich ? extra : 0);
      }
    }
  }
  const sheetStarts = boundSheets.length ? boundSheets : [{ name: 'Sheet1', offset: 0 }];
  for (const sheet of sheetStarts) {
    const rows = new Map<number, string[]>();
    let p = sheet.offset;
    while (p + 4 <= workbook.length) {
      const type = workbook.readUInt16LE(p);
      const size = workbook.readUInt16LE(p + 2);
      const data = workbook.subarray(p + 4, p + 4 + size);
      p += 4 + size;
      if (type === 0x000a) break;
      const ensure = (r: number, c: number) => {
        const row = rows.get(r) ?? [];
        while (row.length <= c) row.push('');
        rows.set(r, row);
        return row;
      };
      if (type === 0x00fd && data.length >= 10) {
        const r = data.readUInt16LE(0);
        const c = data.readUInt16LE(2);
        const idx = data.readUInt32LE(6);
        ensure(r, c)[c] = sst[idx] ?? '';
      } else if (type === 0x0203 && data.length >= 14) {
        const r = data.readUInt16LE(0);
        const c = data.readUInt16LE(2);
        ensure(r, c)[c] = String(data.readDoubleLE(6));
      } else if (type === 0x027e && data.length >= 10) {
        const r = data.readUInt16LE(0);
        const c = data.readUInt16LE(2);
        const rk = data.readInt32LE(6);
        ensure(r, c)[c] = String(decodeRk(rk));
      } else if (type === 0x0204 && data.length >= 8) {
        const r = data.readUInt16LE(0);
        const c = data.readUInt16LE(2);
        const len = data.readUInt16LE(6);
        const flags = data.readUInt8(8);
        const raw = data.subarray(9, 9 + (flags & 1 ? len * 2 : len));
        ensure(r, c)[c] = flags & 1 ? raw.toString('utf16le') : raw.toString('latin1');
      }
    }
    const table = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, cols]) => cols);
    if (table.length) sheets.push({ name: sheet.name, rows: table });
  }
  if (!sheets.length) throw new Error('Excel 里没有可读取的工作表');
  return sheets;
}

function decodeRk(rk: number): number {
  const div = rk & 1;
  let value: number;
  if (rk & 2) value = rk >> 2;
  else {
    const buf = Buffer.alloc(8);
    buf.writeInt32LE(rk & 0xfffffffc, 4);
    value = buf.readDoubleLE(0);
  }
  return div ? value / 100 : value;
}

export function parseXls(buf: Buffer): SheetTable[] {
  return parseBiff(parseOleWorkbook(buf));
}

function looksLikeHtmlTable(text: string): boolean {
  return /<table[\s>]/i.test(text) && /<tr[\s>]/i.test(text);
}

function parseHtmlTable(text: string): string[][] {
  const rows: string[][] = [];
  for (const rowMatch of text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
      cell[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim(),
    );
    if (cells.some((item) => item)) rows.push(cells);
  }
  return rows;
}

export function detectExportKind(filename: string, buf: Buffer): 'csv' | 'xlsx' | 'xls' {
  const lower = filename.toLowerCase();
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) return 'xlsx';
  if (buf.length >= 8 && buf.readUInt32LE(0) === 0xe011cfd0) return 'xls';
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.xls')) return 'xls';
  return 'csv';
}

export function readExportTables(filename: string, buf: Buffer): { kind: 'csv' | 'xlsx' | 'xls'; encoding?: string; sheets: SheetTable[] } {
  const kind = detectExportKind(filename, buf);
  if (kind === 'xlsx') return { kind, sheets: parseXlsx(buf) };
  if (kind === 'xls') {
    try {
      return { kind, sheets: parseXls(buf) };
    } catch {
      const decoded = decodeExportText(buf);
      if (looksLikeHtmlTable(decoded.text)) return { kind: 'xls', encoding: decoded.encoding, sheets: [{ name: 'Sheet1', rows: parseHtmlTable(decoded.text) }] };
      throw new Error('无法读取这份 Excel 文件，请另存为 xlsx 或 csv 后再上传');
    }
  }
  const decoded = decodeExportText(buf);
  if (looksLikeHtmlTable(decoded.text)) {
    return { kind: 'csv', encoding: decoded.encoding, sheets: [{ name: 'Sheet1', rows: parseHtmlTable(decoded.text) }] };
  }
  return { kind: 'csv', encoding: decoded.encoding, sheets: [{ name: 'Sheet1', rows: parseCsv(decoded.text) }] };
}
