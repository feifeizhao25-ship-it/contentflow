import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { MaterialsService } from './materials.service';
import { inspectMaterialBuffer, readLocalMaterial, storeMaterialFile } from './material-store';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('素材库上传落盘', () => {
  const previous = { ...process.env };
  let dir = '';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'materials-'));
    process.env = { ...previous, MATERIAL_STORE_DIR: dir };
    delete process.env.ALIYUN_OSS_ACCESS_KEY_ID;
    delete process.env.ALIYUN_OSS_ACCESS_KEY_SECRET;
    delete process.env.ALIYUN_OSS_BUCKET;
    delete process.env.ALIYUN_OSS_ENDPOINT;
  });

  afterEach(() => {
    process.env = { ...previous };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('未配置 OSS 时把 PNG 落到本地，并返回受控地址', async () => {
    const stored = await storeMaterialFile(PNG);
    expect(stored.storage).toBe('local');
    expect(stored.url).toMatch(/^\/api\/v1\/materials\/file\/[a-f0-9]{32}\.png$/);
    const read = await readLocalMaterial(stored.file);
    expect(read?.mimeType).toBe('image/png');
    expect(read?.buffer.equals(PNG)).toBe(true);
  });

  it('拒绝非图片视频和空文件', () => {
    expect(() => inspectMaterialBuffer(Buffer.from('<svg></svg>'))).toThrow('只支持');
    expect(() => inspectMaterialBuffer(Buffer.alloc(0))).toThrow();
  });

  it('上传成功后写入素材表', async () => {
    const created: unknown[] = [];
    const prisma = {
      material: {
        findMany: jest.fn(async () => []),
        create: jest.fn(async ({ data }: { data: unknown }) => {
          created.push(data);
          return { id: 'm1', ...(data as object) };
        }),
      },
    };
    const service = new MaterialsService(prisma as never);
    const row = await service.upload('t1', 'u1', { buffer: PNG, name: '封面.png' });
    expect(row).toMatchObject({ material_type: 'image', name: '封面.png', file_format: 'image/png' });
    expect(String((row as { file_url: string }).file_url)).toContain('/api/v1/materials/file/');
    expect(created).toHaveLength(1);
  });
});
