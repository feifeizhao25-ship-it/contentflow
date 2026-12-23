'use client';

import type { ImageRecognizeResult } from '@/lib/image-recognize';

export function ImageRecognizeResultCard({ result }: { result: ImageRecognizeResult }) {
  return (
    <section
      data-testid="recognize-result-card"
      className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4"
    >
      <h3 className="text-lg font-bold text-zinc-900">识别结果</h3>
      {result.aiLabel ? (
        <p
          data-testid="recognize-ai-label"
          className="mt-3 inline-flex rounded-full bg-indigo-50 px-3 py-1 text-sm font-bold text-indigo-800"
        >
          {result.aiLabel}
        </p>
      ) : null}
      {result.summary ? <p className="mt-3 text-sm leading-6 text-zinc-800">{result.summary}</p> : null}
      {result.visibleText ? <p className="mt-2 text-sm text-zinc-700">图中文字：{result.visibleText}</p> : null}
      {result.topics.length ? (
        <div className="mt-2">
          <p className="text-sm font-semibold text-zinc-800">可写主题</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-zinc-700">
            {result.topics.map((topic) => (
              <li key={topic}>{topic}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {result.notice ? <p className="mt-3 text-xs leading-5 text-zinc-600">{result.notice}</p> : null}
    </section>
  );
}
