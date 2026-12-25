import { render, screen } from '@testing-library/react';
import { TeamOpsDashboard } from './TeamOpsDashboard';
import { apiClient } from '@/lib/api-client';

jest.mock('@/lib/api-client', () => ({
  apiClient: {
    get: jest.fn(),
    download: jest.fn(),
  },
}));

describe('团队运营看板', () => {
  it('没有产出时显示中文空态', async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      available: false,
      notice: '还没有可汇总的团队产出。请先创作内容，或到数据分析页上传平台导出表格。',
      members: [],
    });
    render(<TeamOpsDashboard />);
    expect(await screen.findByTestId('team-ops-empty')).toHaveTextContent('上传平台导出表格');
    expect(screen.getByRole('button', { name: '导出团队报表' })).toBeInTheDocument();
  });

  it('有真实汇总时展示成员产出且不出现模拟字样', async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      available: true,
      notice: '以下数字全部来自本工作区已保存的内容、审核记录和已导入的平台导出，不会补造团队业绩。',
      exportNotice: '已导入 1 条平台作品，按标题匹配到成员作品后计入阅读和互动。',
      approvals: { pending: 1, averageTurnaroundHours: null, turnaroundNotice: '暂无审批记录' },
      members: [{ userId: 'u1', name: '林编辑', role: 'editor', createdContents: 1, publishedCount: 1, firstPassCount: 1, revisedPassCount: 0, compliancePassRate: 100, views: 1200, interactions: 44 }],
      platformMatrix: [{ userId: 'u1', name: '林编辑', platform: 'douyin', platformName: '抖音', posts: 1 }],
    });
    render(<TeamOpsDashboard />);
    expect((await screen.findAllByText('林编辑')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('暂无审批记录').length).toBeGreaterThan(0);
    expect(screen.getByText(/抖音/)).toBeInTheDocument();
    expect(screen.queryByText(/模拟|假数据|示例播放/)).not.toBeInTheDocument();
  });
});
