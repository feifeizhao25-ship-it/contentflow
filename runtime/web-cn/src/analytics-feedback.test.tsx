import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlatformExportUpload } from '@/components/analytics/PlatformExportUpload';
import { ReviewLoopBoard } from '@/components/analytics/ReviewLoopBoard';
import { apiClient } from '@/lib/api-client';

jest.mock('@/lib/api-client', () => ({
  apiClient: {
    post: jest.fn(),
    get: jest.fn(),
  },
}));

describe('平台导出上传与复盘带入', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('上传原始表格后展示中文导入摘要', async () => {
    (apiClient.post as jest.Mock).mockResolvedValue({
      notice: '识别平台：抖音。新增 1 条，更新或去重 0 条，跳过 0 行。',
      skipped: [],
    });
    render(<PlatformExportUpload />);
    expect(screen.getByText(/不会读取平台登录信息/)).toBeInTheDocument();
    const file = new File(['作品标题,播放量\n冬季热饮,12\n'], '抖音作品.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText('选择平台导出文件'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByTestId('platform-export-summary')).toHaveTextContent('识别平台：抖音'));
    expect(apiClient.post).toHaveBeenCalledWith('/analytics/exports/import', expect.objectContaining({ filename: '抖音作品.csv' }));
  });

  it('没有数据时复盘显示中文空态，有推荐时可带入创作页', async () => {
    (apiClient.get as jest.Mock).mockResolvedValueOnce({
      available: false,
      notice: '还没有导入平台导出数据。请先上传抖音、小红书、公众号等后台导出的表格，系统只根据真实数字复盘。',
      topics: [],
    });
    const { rerender } = render(<ReviewLoopBoard />);
    expect(await screen.findByText(/还没有导入平台导出数据/)).toBeInTheDocument();

    const importedViews = 1200;
    const importedInteractions = 44;
    (apiClient.get as jest.Mock).mockResolvedValueOnce({
      available: true,
      notice: '以下复盘和选题只根据你导入的真实平台数据整理。',
      topTopics: [{ title: '冬季热饮怎么选', platform: 'douyin', platformName: '抖音', views: importedViews, interactions: importedInteractions }],
      weakPatterns: [],
      bestHours: { available: false, notice: '带发布时间的记录不足 5 条，暂不给出时段建议。', hours: [] },
      topics: [{ title: '冬季热饮怎么选：接着讲读者还在问的问题', reason: '根据已导入数据继续写。', studioPath: '/studio?topic=hot&platform=douyin&fromAnalytics=1' }],
    });
    rerender(<ReviewLoopBoard refreshKey={1} />);
    const link = await screen.findByRole('link', { name: '一键带入创作页' });
    expect(link).toHaveAttribute('href', '/studio?topic=hot&platform=douyin&fromAnalytics=1');
  });
});
