'use client';

import React, { useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

const ACCEPT = '.csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

export function PlatformExportUpload({ onImported }: { onImported?: (summary: any) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<any>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setSummary(null);
    const name = file.name.toLowerCase();
    if (!/\.(csv|xls|xlsx)$/.test(name)) {
      setError('请上传 csv、xls 或 xlsx 文件');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('文件超过 8MB，请拆分后再上传');
      return;
    }
    setBusy(true);
    try {
      const contentBase64 = await readFileAsBase64(file);
      const result = await apiClient.post<any>('/analytics/exports/import', { filename: file.name, contentBase64 });
      setSummary(result);
      onImported?.(result);
    } catch (err) {
      setError(safeErrorText(err, '导入失败，请检查表格后重试'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3 min-w-0" data-testid="platform-export-upload">
      <h2 className="font-black">上传平台后台导出表格</h2>
      <p className="text-sm text-zinc-600">
        请从抖音、小红书、微信公众号、B 站、视频号、知乎、微博、今日头条、快手创作后台导出原始表格后直接上传。支持 csv、xls、xlsx，系统会自动识别平台和中文表头。不会读取平台登录信息，也不会编造播放或互动。
      </p>
      <label className="block text-sm">
        选择导出文件
        <input
          aria-label="选择平台导出文件"
          className="mt-2 block w-full min-w-0 text-sm"
          type="file"
          accept={ACCEPT}
          disabled={busy}
          onChange={(event) => void upload(event.target.files?.[0])}
        />
      </label>
      {busy ? <p className="text-sm text-zinc-600">正在识别并导入真实数据…</p> : null}
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      {summary ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-900" data-testid="platform-export-summary">
          <p>{summary.notice}</p>
          {Array.isArray(summary.skipped) && summary.skipped.length ? (
            <ul className="mt-2 list-disc pl-5">
              {summary.skipped.slice(0, 8).map((item: any, index: number) => (
                <li key={`${item.line}-${index}`}>第 {item.line || '-'} 行：{item.reason}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <Button disabled={busy} onClick={() => document.querySelector<HTMLInputElement>('input[aria-label="选择平台导出文件"]')?.click()}>
        上传并自动解析
      </Button>
    </section>
  );
}
