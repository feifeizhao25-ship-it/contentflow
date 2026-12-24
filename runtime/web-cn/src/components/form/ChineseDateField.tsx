'use client';

import { DatePicker } from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import 'dayjs/locale/zh-cn';

dayjs.locale('zh-cn');

export function ChineseDateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const parsed: Dayjs | null = value ? dayjs(value) : null;
  return (
    <DatePicker
      aria-label={label}
      className="w-full"
      value={parsed && parsed.isValid() ? parsed : null}
      format="YYYY年M月D日"
      placeholder="请选择日期"
      onChange={(next) => onChange(next ? next.format('YYYY-MM-DD') : '')}
      inputReadOnly
    />
  );
}
