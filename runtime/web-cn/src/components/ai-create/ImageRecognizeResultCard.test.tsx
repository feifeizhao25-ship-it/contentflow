import { render, screen } from '@testing-library/react';
import { ImageRecognizeResultCard } from '@/components/ai-create/ImageRecognizeResultCard';
import { parseImageRecognizeResult } from '@/lib/image-recognize';

describe('拍照识别结果标识', () => {
  it('解析 aiLabel，并在结果卡片上展示标识、摘要、图中文字、主题和核对提示', () => {
    const result = parseImageRecognizeResult({
      summary: '桌上台灯',
      visibleText: '暖光',
      topics: ['台灯', '书桌'],
      notice: '识别结果只根据这张图片整理，发布前请人工核对。',
      aiGenerated: true,
      aiLabel: '【本内容由 AI 生成】',
    });
    render(<ImageRecognizeResultCard result={result} />);
    expect(screen.getByTestId('recognize-ai-label')).toHaveTextContent('【本内容由 AI 生成】');
    expect(screen.getByText('桌上台灯')).toBeInTheDocument();
    expect(screen.getByText('图中文字：暖光')).toBeInTheDocument();
    expect(screen.getByText('可写主题')).toBeInTheDocument();
    expect(screen.getByText('台灯')).toBeInTheDocument();
    expect(screen.getByText('识别结果只根据这张图片整理，发布前请人工核对。')).toBeInTheDocument();
  });

  it('只有 ai_label 或仅有 aiGenerated 时也能得到国内显式标识', () => {
    expect(parseImageRecognizeResult({ summary: '窗边绿植', ai_generated: true, ai_label: '【本内容由 AI 生成】' }).aiLabel)
      .toBe('【本内容由 AI 生成】');
    expect(parseImageRecognizeResult({ summary: '一杯咖啡', aiGenerated: true }).aiLabel)
      .toBe('【本内容由 AI 生成】');
  });
});
