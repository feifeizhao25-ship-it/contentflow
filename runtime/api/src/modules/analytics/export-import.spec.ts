import { AnalyticsService } from './analytics.service';
import { decodeExportText } from './export-encoding';
import { detectPlatform, mapSheetRows } from './export-mapping';
import { parseCsv, readExportTables } from './export-table';
import { buildXlsx } from './xlsx';
import { buildReviewLoop } from './review-loop';

function memoryStore() {
  const rows: any[] = [];
  return {
    rows,
    platformExportRecord: {
      findMany: async ({ where }: any) => rows.filter((row) => row.tenant_id === where.tenant_id),
      findUnique: async ({ where }: any) => {
        const key = where.tenant_id_platform_dedupe_key;
        return rows.find((row) => row.tenant_id === key.tenant_id && row.platform === key.platform && row.dedupe_key === key.dedupe_key) ?? null;
      },
      create: async ({ data }: any) => {
        const row = { id: `r${rows.length + 1}`, ...data };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = rows.find((item) => item.id === where.id);
        Object.assign(row, data);
        return row;
      },
    },
    contentStats: { findMany: async () => [] },
  };
}

describe('平台导出解析', () => {
  it('识别 UTF-8 BOM 与 GB18030 中文表头', () => {
    const utf8 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('作品标题,播放量\n冬季热饮,12\n', 'utf8')]);
    expect(decodeExportText(utf8).encoding).toBe('utf-8-bom');
    const gbk = Buffer.from('d7f7c6b7b1eacce22cb2a5b7c5c1bf2cb5e3d4decafd2cc6c0c2dbcafd2cb7d6cfedcafd2ccad5b2d8cafd2cb7a2b2bccab1bce40ab6acbcbec8c8d2fbd4f5c3b4d1a12c313230302c33302c342c322c382c323032362d31322d30312031383a33303a3030', 'hex');
    const decoded = decodeExportText(gbk);
    expect(decoded.encoding).toBe('gb18030');
    expect(decoded.text).toContain('作品标题');
    expect(parseCsv(decoded.text)[1][0]).toBe('冬季热饮怎么选');
  });

  it('读取 xlsx 工作簿并映射中文列', () => {
    const book = buildXlsx([{
      name: '笔记数据',
      rows: [
        ['笔记标题', '观看数', '点赞数', '评论数', '分享数', '收藏数', '发布时间'],
        ['秋日通勤穿搭', 880, 40, 6, 3, 12, '2026-12-02 19:00:00'],
      ],
    }]);
    const tables = readExportTables('xiaohongshu.xlsx', book);
    expect(tables.kind).toBe('xlsx');
    const mapped = mapSheetRows(tables.sheets[0], 'xiaohongshu.xlsx');
    expect(mapped.platform).toBe('xhs');
    expect(mapped.rows[0]).toMatchObject({ title: '秋日通勤穿搭', views: 880, likes: 40, saves: 12 });
  });

  it('十个平台都能按文件名或表头识别', () => {
    const cases: Array<[string, string[], string]> = [
      ['douyin', ['作品标题', '播放量'], '抖音作品.xlsx'],
      ['xhs', ['笔记标题', '观看数'], '小红书笔记.csv'],
      ['wechat_mp', ['文章标题', '阅读量'], '公众号图文.csv'],
      ['bilibili', ['稿件标题', '播放量'], 'B站稿件.csv'],
      ['weixin', ['视频标题', '播放量'], '视频号助手.csv'],
      ['zhihu', ['标题', '阅读量', '赞同数'], '知乎创作中心.csv'],
      ['weibo', ['标题', '阅读量', '转发数'], '微博创作中心.csv'],
      ['toutiao', ['文章标题', '阅读量'], '今日头条.csv'],
      ['kuaishou', ['作品标题', '播放量'], '快手创作者.csv'],
      ['generic', ['标题', '阅读量'], 'export.csv'],
    ];
    for (const [platform, headers, filename] of cases) {
      expect(detectPlatform({ filename, headers })).toBe(platform);
    }
  });

  it('列别名会归一到标准字段', () => {
    const mapped = mapSheetRows({
      name: 'Sheet1',
      rows: [
        ['文章标题', '曝光量', '赞同数', '评论数', '转发数', '收藏数', '完播率', '发布时间'],
        ['怎样选加湿器', '1.2万', '9', '2', '1', '4', '36%', '2026/12/03 21:10'],
      ],
    }, 'zhihu.csv');
    expect(mapped.rows[0].views).toBe(12000);
    expect(mapped.rows[0].likes).toBe(9);
    expect(mapped.rows[0].shares).toBe(1);
    expect(mapped.rows[0].completionRate).toBe(36);
  });
});

describe('平台导出导入', () => {
  it('拒绝空文件、错误类型和无法识别的表', async () => {
    const service = new AnalyticsService(memoryStore() as never);
    await expect(service.importPlatformExport('t1', { filename: 'a.txt', contentBase64: Buffer.from('x').toString('base64') })).rejects.toThrow(/csv、xls 或 xlsx/);
    await expect(service.importPlatformExport('t1', { filename: 'a.csv', contentBase64: '' })).rejects.toThrow(/文件内容/);
    await expect(service.importPlatformExport('t1', {
      filename: 'a.csv',
      contentBase64: Buffer.from('foo,bar\n1,2\n', 'utf8').toString('base64'),
    })).rejects.toThrow(/标题列/);
  });

  it('重复导入按标题和日期去重并返回中文摘要', async () => {
    const prisma = memoryStore();
    const service = new AnalyticsService(prisma as never);
    const csv = '作品标题,播放量,点赞数,评论数,分享数,收藏数,发布时间\n冬季热饮怎么选,1200,30,4,2,8,2026-12-01 18:30:00\n';
    const first = await service.importPlatformExport('t1', { filename: '抖音作品.csv', contentBase64: Buffer.from(csv, 'utf8').toString('base64') }, 'u1');
    expect(first.platform).toBe('douyin');
    expect(first.created).toBe(1);
    expect(first.updated).toBe(0);
    expect(first.notice).toMatch(/识别平台：抖音/);
    const second = await service.importPlatformExport('t1', { filename: '抖音作品.csv', contentBase64: Buffer.from(csv.replace('1200', '1500'), 'utf8').toString('base64') }, 'u1');
    expect(second.created).toBe(0);
    expect(second.updated).toBe(1);
    expect(prisma.rows).toHaveLength(1);
    expect(prisma.rows[0].views).toBe(1500);
    expect(second.review.available).toBe(true);
    expect(second.review.topics[0].studioPath).toContain('/studio?');
  });

  it('没有导入记录时复盘保持空态', async () => {
    const review = buildReviewLoop([]);
    expect(review.available).toBe(false);
    expect(review.topics).toEqual([]);
    expect(review.notice).toMatch(/上传/);
  });
});
