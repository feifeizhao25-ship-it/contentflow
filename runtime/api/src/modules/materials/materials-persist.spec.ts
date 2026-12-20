import { MaterialsService } from './materials.service';

jest.mock('../video/video-persist', () => {
  const actual = jest.requireActual('../video/video-persist');
  return {
    ...actual,
    persistGeneratedVideo: jest.fn(),
  };
});

import { persistGeneratedVideo } from '../video/video-persist';

describe('素材库历史视频持久化', () => {
  it('把仍有效的 MiniMax 临时外链改写成持久化地址，失败则保留原记录', async () => {
    const persist = persistGeneratedVideo as jest.Mock;
    persist.mockResolvedValueOnce({
      url: 'https://app.example.cn/api/v1/video/media/' + 'ef'.repeat(16) + '.mp4',
      bytes: 4096,
      mimeType: 'video/mp4',
      storage: 'local',
    });
    persist.mockResolvedValueOnce(null);

    const rows = [
      { id: 'v1', tenant_id: 't', material_type: 'video', file_url: 'https://cdn.example.com/a.mp4?auth_key=temp', file_size: null, file_format: 'mp4' },
      { id: 'v2', tenant_id: 't', material_type: 'video', file_url: 'https://cdn.example.com/b.mp4?auth_key=gone', file_size: null, file_format: 'mp4' },
    ];
    const prisma: any = {
      material: {
        findMany: jest.fn(async () => rows),
        update: jest.fn(async ({ data }: any) => data),
      },
      videoJob: { updateMany: jest.fn(async () => ({ count: 1 })) },
    };
    const list = await new MaterialsService(prisma).getList('t', 'video');
    expect(list[0].file_url).toContain('/api/v1/video/media/');
    expect(list[0].file_size).toBe(4096);
    expect(list[1].file_url).toContain('auth_key=gone');
    expect(prisma.material.update).toHaveBeenCalledTimes(1);
  });
});
