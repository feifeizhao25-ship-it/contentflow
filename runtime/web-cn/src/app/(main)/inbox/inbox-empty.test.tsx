import { render, screen } from '@testing-library/react';
import InboxPage from './page';
import { apiClient } from '@/lib/api-client';

jest.mock('@/lib/api-client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    download: jest.fn(),
  },
}));

jest.mock('@/lib/antd-app', () => ({
  message: { success: jest.fn(), error: jest.fn() },
}));

describe('互动收件箱空状态', () => {
  it('没有数据时展示真实空状态和导入引导，不出现假评论', async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      total: 0,
      unread: 0,
      pending: 0,
      highIntent: 0,
      items: [],
      emptyNotice: '还没有导入任何评论或私信。请上传表格，或由浏览器助手、桌面矩阵助手同步你主动采集的互动。这里不会展示示例评论。',
    });
    render(<InboxPage />);
    expect(await screen.findByTestId('inbox-empty')).toHaveTextContent('不会展示示例评论');
    expect(screen.getByRole('heading', { name: '跨平台互动收件箱' })).toBeInTheDocument();
    expect(screen.queryByText(/假评论|演示私信/)).not.toBeInTheDocument();
  });
});
