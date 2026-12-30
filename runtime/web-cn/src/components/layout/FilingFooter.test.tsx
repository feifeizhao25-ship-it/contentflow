import { render, screen } from '@testing-library/react';
import { FilingFooter } from './FilingFooter';

describe('FilingFooter 公安联网备案', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('未配置公安备案号时不展示占位文字或假备案号', () => {
    delete process.env.NEXT_PUBLIC_MPS_FILING;
    delete process.env.NEXT_PUBLIC_MPS_FILING_CODE;
    delete process.env.NEXT_PUBLIC_PSB_FILING;
    render(<FilingFooter />);
    expect(screen.queryByText(/公安联网备案/)).not.toBeInTheDocument();
    expect(screen.queryByText(/待填入/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /beian\.mps\.gov\.cn/ })).not.toBeInTheDocument();
  });

  it('配置 MPS 备案号后紧挨 ICP 展示，并链到公安备案查询页', () => {
    process.env.NEXT_PUBLIC_ICP_FILING = '京ICP备00000000号';
    process.env.NEXT_PUBLIC_MPS_FILING = '京公网安备00000000000000号';
    process.env.NEXT_PUBLIC_MPS_FILING_CODE = '00000000000000';
    render(<FilingFooter />);
    const icp = screen.getByRole('link', { name: /ICP 备案号 京ICP备00000000号/ });
    const mps = screen.getByRole('link', { name: /公安联网备案 京公网安备00000000000000号/ });
    expect(icp).toHaveAttribute('href', 'https://beian.miit.gov.cn/');
    expect(mps.getAttribute('href')).toContain('https://beian.mps.gov.cn/');
    expect(mps.getAttribute('href')).toContain('code=00000000000000');
    expect(icp.compareDocumentPosition(mps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
