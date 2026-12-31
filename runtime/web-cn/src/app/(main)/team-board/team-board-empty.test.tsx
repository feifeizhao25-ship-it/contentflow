import { render, screen } from '@testing-library/react';
import TeamBoardPage from './page';
import { apiClient } from '@/lib/api-client';

jest.mock('@/lib/api-client', () => ({
  apiClient: {
    get: jest.fn(),
  },
}));

describe('团队产出看板空状态', () => {
  it('没有产出时显示零值和中文空状态', async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      available: false,
      days: 30,
      windowLabel: '近 30 天',
      notice: '近 30 天还没有可汇总的产出。请先创作内容、登记发布，或导入平台数据和互动记录。',
      totals: { drafts: 0, published: 0, views: 0, likes: 0, comments: 0, saves: 0, highIntentConverted: 0, complianceBlocked: 0, pendingReview: 0 },
      platforms: [],
      members: [{ userId: 'u1', name: '林编辑', drafts: 0, published: 0, pendingReview: 0, complianceBlocked: 0 }],
    });
    render(<TeamBoardPage />);
    expect(await screen.findByTestId('team-board-empty')).toHaveTextContent('还没有可汇总的产出');
    expect(screen.getByRole('heading', { name: '团队产出看板' })).toBeInTheDocument();
    expect(screen.getAllByText('0').length).toBeGreaterThan(3);
    expect(screen.queryByText(/模拟|假数据/)).not.toBeInTheDocument();
  });
});
