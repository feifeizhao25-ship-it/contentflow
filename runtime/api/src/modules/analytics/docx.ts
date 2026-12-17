import type { Cell, Sheet } from './xlsx';

const TABLE_WIDTH = 9360;

function border(tag: string): string {
  return `<w:${tag} w:val="single" w:sz="4" w:space="0" w:color="1F4D4F"/>`;
}

/** 概览是「名称 + 数字」，第一行是数据。内容、发布、互动表才有真正的表头。 */
function rowIsHeader(row: Cell[] | undefined, columns: number): boolean {
  if (!row || columns < 3 || row.length !== columns) return false;
  return row.every((cell) => typeof cell === 'string' && cell.trim() !== '');
}

/** 与周报同一份表格结构的 docx。真正的表头浅底、加粗，并在跨页时重复。 */
function tableXml(rows: Cell[][]): string {
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const width = Math.floor(TABLE_WIDTH / columns);
  const grid = Array.from({ length: columns }, () => `<w:gridCol w:w="${width}"/>`).join('');
  const hasHeader = rowIsHeader(rows[0], columns);
  const body = rows.map((row, rowIndex) => {
    const header = hasHeader && rowIndex === 0;
    const cells = Array.from({ length: columns }, (_, index) => {
      const text = escapeXml(cellText(row[index]));
      const shade = header ? '<w:shd w:val="clear" w:color="auto" w:fill="E6F4F1"/>' : '';
      const bold = header ? '<w:rPr><w:b/></w:rPr>' : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shade}</w:tcPr><w:p><w:r>${bold}<w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:tc>`;
    }).join('');
    const repeat = header ? '<w:trPr><w:tblHeader/></w:trPr>' : '';
    return `<w:tr>${repeat}${cells}</w:tr>`;
  }).join('');
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${borders}</w:tblBorders>` +
    `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${grid}</w:tblGrid>${body}</w:tbl>`;
}

function headingParagraph(text: string): string {
  return `<w:p><w:pPr><w:spacing w:before="280" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="1" w:color="1F4D4F"/></w:pBdr></w:pPr>` +
    `<w:r><w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/><w:color w:val="1F4D4F"/></w:rPr><w:t>${escapeXml(text)}</w:t></w:r></w:p>`;
}

export function buildDocx(sheets: Sheet[]): Buffer {
  const paragraphs = sheets.flatMap((sheet) => {
    const blocks = [headingParagraph(sheet.name)];
    let table: Cell[][] = [];
    const flush = () => {
      if (!table.length) return;
      blocks.push(tableXml(table));
      table = [];
    };
    for (const [index, row] of sheet.rows.entries()) {
      const text = row.map((cell) => cellText(cell)).filter(Boolean).join('　');
      if (!text) {
        flush();
        continue;
      }
      if (row.length >= 2) {
        table.push(row);
        continue;
      }
      flush();
      const heading = index === 0 ? '<w:pPr><w:pStyle w:val="Heading2"/></w:pPr>' : '';
      blocks.push(`<w:p>${heading}<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`);
    }
    flush();
    return blocks;
  });
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join('')}</w:body></w:document>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;
  return packDocx([
    { name: '[Content_Types].xml', data: Buffer.from(types, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rels, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(document, 'utf8') },
  ]);
}

function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return '';
  return String(cell);
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function packDocx(files: { name: string; data: Buffer }[]): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    locals.push(local, file.data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + file.data.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}
