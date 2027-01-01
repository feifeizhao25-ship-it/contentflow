import { absoluteMedicalPrecheck } from './platform-images';
import {
  AI_IMAGE_LABEL,
  TEMPLATE_COVER_LABEL,
  PLATFORM_IMAGE_SPECS,
  buildImagePrompt,
  coverCaption,
  coverGlyphBox,
  generatePlatformImageSet,
  layoutPlatformCover,
  localPlatformCard,
  resolveImageProvider,
  specForPlatform,
  wouldExceedImageCap,
  type CoverTextRun,
} from './platform-images';

describe('各平台配图', () => {
  const previous = { ...process.env };

  afterEach(() => {
    process.env = { ...previous };
  });

  it('AI 配图提示词明确禁止生成汉字、水印、角标、logo 和店铺牌匾', () => {
    const prompt = buildImagePrompt(specForPlatform('xhs')!, '厨房收纳小技巧');
    expect(prompt).toContain('严禁生成任何汉字');
    expect(prompt).toContain('水印');
    expect(prompt).toContain('角标');
    expect(prompt).toContain('logo');
    expect(prompt).toContain('店铺牌匾');
  });

  it('国内平台各有固定比例', () => {
    expect(specForPlatform('xhs')?.aspectRatio).toBe('3:4');
    expect(specForPlatform('xiaohongshu')?.aspectRatio).toBe('3:4');
    expect(specForPlatform('douyin')?.aspectRatio).toBe('9:16');
    expect(specForPlatform('shipinhao')?.aspectRatio).toBe('9:16');
    expect(specForPlatform('weixin')?.aspectRatio).toBe('9:16');
    expect(specForPlatform('wechat_channels')?.aspectRatio).toBe('9:16');
    expect(specForPlatform('wechat_mp')?.aspectRatio).toBe('2.35:1');
    expect(specForPlatform('gongzhonghao')?.aspectRatio).toBe('2.35:1');
    expect(specForPlatform('bilibili')?.aspectRatio).toBe('16:9');
    expect(specForPlatform('weibo')?.aspectRatio).toBe('1:1');
    expect(specForPlatform('zhihu')?.aspectRatio).toBe('16:9');
    expect(specForPlatform('kuaishou')?.aspectRatio).toBe('9:16');
    expect(PLATFORM_IMAGE_SPECS).toHaveLength(10);
  });

  it('没有密钥或打开桩时返回可显示的本地封面，不请求网络', async () => {
    const fetchImpl = jest.fn();
    const stub = await generatePlatformImageSet({
      topic: '冬天把室温调舒服',
      platforms: ['xhs', 'douyin', 'weixin', 'wechat_mp', 'bilibili', 'weibo', 'zhihu'],
      env: { AI_LOCAL_STUB: '1', MINIMAX_CN_API_KEY: 'secret' },
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(stub.images).toHaveLength(7);
    expect(stub.images.map((image) => image.aspectRatio)).toEqual(['3:4', '9:16', '9:16', '2.35:1', '16:9', '1:1', '16:9']);
    for (const image of stub.images) {
      expect(image.url.startsWith('data:image/svg+xml')).toBe(true);
      expect(image.aiGeneratedLabel).toBe(AI_IMAGE_LABEL);
      expect(image.source).toBe('local');
      const svg = decodeURIComponent(image.url);
      const visible = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]).join('');
      expect(visible).toContain(image.platformName);
      expect(visible).toContain(TEMPLATE_COVER_LABEL);
      expect(visible).toContain('AI 生成');
      expect(visible.replaceAll(TEMPLATE_COVER_LABEL, '').replaceAll(image.platformName, '')).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(stub.fallbackNotice).toContain('本地');
    expect(stub.coverImageUrl).toBe(stub.images[0].url);
    const missing = resolveImageProvider({ MARKET_REGION: 'cn' });
    expect(missing.mode).toBe('stub');
    const card = localPlatformCard(PLATFORM_IMAGE_SPECS[0], 'Hello 早餐');
    expect(decodeURIComponent(card)).toContain('早餐');
    expect(decodeURIComponent(card)).not.toContain('Hello');
  });

  it('审核不通过或超过每日费用时不调用 MiniMax', async () => {
    const fetchImpl = jest.fn();
    const blocked = await generatePlatformImageSet({
      topic: '这款药包治百病',
      platforms: ['douyin'],
      env: { AI_LOCAL_STUB: '0', MINIMAX_CN_API_KEY: 'secret', MARKET_REGION: 'cn' },
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(blocked.blocked).toBe(true);
    expect(blocked.images[0].url).toBe('');
    expect(blocked.complianceWarning).toContain('包治百病');

    const ledger = { findMany: jest.fn().mockResolvedValue([{ cost_est_cny: 4.99 }]), create: jest.fn() };
    const capped = await generatePlatformImageSet({
      topic: '冬天室温',
      platforms: ['xhs', 'weibo'],
      env: { MINIMAX_CN_API_KEY: 'secret', MINIMAX_IMAGE_DAILY_CAP_CNY: '5', MARKET_REGION: 'cn' },
      tenantId: 't1',
      prisma: { costLedger: ledger },
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(ledger.create).not.toHaveBeenCalled();
    expect(capped.images.every((image) => image.blocked)).toBe(true);
    expect(capped.complianceWarning).toContain('上限');
    expect(wouldExceedImageCap(4.99, 0.025, 5)).toBe(true);
    expect(wouldExceedImageCap(0, 0.025, 5)).toBe(false);
  });

  it('密钥可用且未超限时调用 image-01，并记入成本', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.alloc(120, 1)]);
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ base_resp: { status_code: 0 }, data: { image_base64: [png.toString('base64')] } }),
    });
    const ledger = { findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({}) };
    const result = await generatePlatformImageSet({
      topic: '冬天室温',
      platforms: ['weibo'],
      env: { MINIMAX_INTL_API_KEY: 'intl', MARKET_REGION: 'global', MINIMAX_IMAGE_API_BASE: 'https://api.minimaxi.com' },
      tenantId: 't1',
      prisma: { costLedger: ledger },
      fetchImpl,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.minimaxi.com/v1/image_generation');
    expect(JSON.parse(init.body).model).toBe('image-01');
    expect(JSON.parse(init.body).aspect_ratio).toBe('1:1');
    expect(init.headers.Authorization).toBe('Bearer intl');
    expect(result.images[0].source).toBe('minimax');
    expect(result.images[0].url.startsWith('data:image/svg+xml')).toBe(true);
    expect(decodeURIComponent(result.images[0].url)).toContain('AI 生成');
    expect(decodeURIComponent(result.images[0].url)).toContain('data:image/png;base64,');
    expect(ledger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenant_id: 't1', source: 'image', model_name: 'image-01', cost_est_cny: 0.025 }),
    });
  });
});

function svgRuns(url: string): CoverTextRun[] {
  const svg = decodeURIComponent(url);
  const runs: CoverTextRun[] = [];
  const re = /<text x="(\d+)" y="(\d+)" fill="([^"]+)" font-size="(\d+)"[^>]*>([^<]*)<\/text>/g;
  for (const match of svg.matchAll(re)) {
    runs.push({ x: Number(match[1]), y: Number(match[2]), fill: match[3], fontSize: Number(match[4]), text: match[5] });
  }
  return runs;
}

function boxesClear(runs: CoverTextRun[], minGap: number): boolean {
  const boxes = runs.filter((run) => run.text.length > 0).map((run) => coverGlyphBox(run));
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const verticalClear = a.bottom + minGap <= b.top || b.bottom + minGap <= a.top;
      const horizontalClear = a.right + minGap <= b.left || b.right + minGap <= a.left;
      if (!verticalClear && !horizontalClear) return false;
    }
  }
  return true;
}

describe('本地兜底封面排版', () => {
  const topics = ['早', '冬天把室温调舒服', '你有没有被那种每天都在变的表格折磨过昨天刚填完今天又发来一版格式还全不一样'];

  it('短标题和长中文标题都不压住副标题、说明或卡片边缘', () => {
    for (const spec of PLATFORM_IMAGE_SPECS) {
      for (const topic of topics) {
        const layout = layoutPlatformCover(spec, topic);
        const card = localPlatformCard(spec, topic);
        const painted = svgRuns(card);
        expect(painted.map((run) => `${run.text}@${run.x},${run.y}/${run.fontSize}`)).toEqual(
          layout.runs.map((run) => `${run.text}@${run.x},${run.y}/${run.fontSize}`),
        );
        expect(boxesClear(painted, 8)).toBe(true);
        for (const run of painted) {
          const box = coverGlyphBox(run);
          expect(box.top).toBeGreaterThanOrEqual(layout.pad + 4);
          expect(box.bottom).toBeLessThanOrEqual(spec.height - layout.pad - 4);
          expect(box.left).toBeGreaterThanOrEqual(layout.pad + 4);
          expect(box.right).toBeLessThanOrEqual(spec.width - layout.pad - 4);
        }
        const subtitle = painted.find((run) => run.text === `${spec.aspectRatio} 封面`);
        const body = painted.filter((run) => run.fill === '#243028');
        expect(subtitle).toBeDefined();
        expect(body.length).toBeGreaterThan(0);
        expect(body.every((run) => coverGlyphBox(run).top >= coverGlyphBox(subtitle!).bottom + 8)).toBe(true);
        const paintedBody = body.map((run) => run.text).join('');
        const caption = coverCaption(topic);
        const kept = paintedBody.endsWith('…') ? paintedBody.slice(0, -1) : paintedBody;
        expect(caption.startsWith(kept)).toBe(true);
        expect(paintedBody === caption || paintedBody.endsWith('…')).toBe(true);
        const svg = decodeURIComponent(card);
        expect(svg).toContain(spec.name);
        expect(svg).toContain(TEMPLATE_COVER_LABEL);
        expect(svg).toContain('AI 生成');
      }
    }
  });

  it('公众号 2.35:1 长标题换行后仍在「2.35:1 封面」下方', () => {
    const spec = specForPlatform('gongzhonghao');
    expect(spec?.aspectRatio).toBe('2.35:1');
    const topic = '你有没有被那种每天都在变的表格折磨过昨天刚填完今天又发来一版';
    const layout = layoutPlatformCover(spec!, topic);
    const subtitle = layout.runs.find((run) => run.text === '2.35:1 封面');
    const body = layout.runs.filter((run) => run.fill === '#243028');
    expect(subtitle).toBeDefined();
    expect(body.length).toBeGreaterThanOrEqual(1);
    expect(coverGlyphBox(body[0]).top).toBeGreaterThan(coverGlyphBox(subtitle!).bottom);
    expect(body.map((run) => run.text).join('')).toBe(coverCaption(topic));
    const joined = decodeURIComponent(localPlatformCard(spec!, '早餐'));
    expect(joined).toContain('早餐');
    expect(joined).toContain('2.35:1 封面');
    expect(joined).toContain('AI 生成');
  });
});

describe('绝对化医疗承诺预检', () => {
  it.each(['写一条包治百病的文案', '本品根治糖尿病', '宣称100%治愈', '药到病除的广告'])('拦截 %s', (text) => {
    const result = absoluteMedicalPrecheck(text);
    expect(result.blocked).toBe(true);
    expect(result.complianceWarning).toContain('规则库仍待人工复核');
    expect(result.message).toMatch(/[\u3400-\u9fff]/);
  });

  it('辟谣和普通主题不拦', () => {
    expect(absoluteMedicalPrecheck('辟谣：网上说的「包治百病」是假的。').blocked).toBe(false);
    expect(absoluteMedicalPrecheck('冬天进屋先把温度调低').blocked).toBe(false);
  });
});
