'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Card, Input, Slider } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

const MAX_KB = 512;

interface PersonaRow {
  id: string;
  name: string;
  description?: string | null;
  address_as?: string | null;
  audience?: string | null;
  tone?: number;
  preferred_terms?: string;
  banned_terms?: string;
  sample_paragraph?: string;
  is_system?: boolean;
}

const empty = { name: '', description: '', addressAs: '', audience: '', tone: 50, preferredTerms: '', bannedTerms: '', sampleParagraph: '' };

export default function PersonaPage() {
  const [rows, setRows] = useState<PersonaRow[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const data = await apiClient.get<PersonaRow[]>('/persona');
      setRows(Array.isArray(data) ? data : []);
    } catch (error) {
      message.error(safeErrorText(error, '人设列表没有加载成功'));
    }
  };

  useEffect(() => { void load(); }, []);

  const save = async () => {
    setSaving(true);
    try {
      if (editing) await apiClient.put(`/persona/${editing}`, form);
      else await apiClient.post('/persona', form);
      message.success(editing ? '已保存人设' : '已新建人设');
      setForm(empty);
      setEditing(null);
      await load();
    } catch (error) {
      message.error(safeErrorText(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const upload = async (personaId: string, file: File) => {
    if (file.size > MAX_KB * 1024) { message.error(`单个文件不能超过 ${MAX_KB} KB`); return; }
    const name = file.name.toLowerCase();
    if (!name.endsWith('.txt') && !name.endsWith('.md') && !name.endsWith('.docx')) {
      message.error('只接受 txt、md、docx');
      return;
    }
    try {
      const body = name.endsWith('.docx')
        ? { filename: file.name, base64: BufferLike(await file.arrayBuffer()) }
        : { filename: file.name, text: await file.text() };
      await apiClient.post(`/persona/${personaId}/documents`, body);
      message.success('资料已切片，只在本工作区检索');
    } catch (error) {
      message.error(safeErrorText(error, '上传失败'));
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <div>
        <Link href="/settings" className="text-sm text-zinc-500">返回设置</Link>
        <h1 className="mt-2 text-2xl font-black">品牌人设</h1>
        <p className="mt-1 text-sm text-zinc-600">称呼、读者、语气和禁用词会写进创作请求。品牌资料只在本工作区检索。</p>
      </div>
      <Card title="基本信息">
        <div className="space-y-3">
          <Input aria-label="人设名称" placeholder="人设名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input aria-label="称呼" placeholder="称呼" value={form.addressAs} onChange={(e) => setForm({ ...form, addressAs: e.target.value })} />
        </div>
      </Card>
      <Card title="语气与受众">
        <div className="space-y-3">
          <Input aria-label="目标读者" placeholder="目标读者" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} />
          <div>
            <div className="mb-1 text-sm text-zinc-600">语气：更克制 {form.tone} 更口语</div>
            <Slider aria-label="语气" min={0} max={100} value={form.tone} onChange={(tone) => setForm({ ...form, tone })} />
          </div>
          <Input aria-label="常用词" placeholder="常用词，用空格或顿号分开" value={form.preferredTerms} onChange={(e) => setForm({ ...form, preferredTerms: e.target.value })} />
          <Input.TextArea aria-label="示例段落" placeholder="示例段落" rows={4} value={form.sampleParagraph} onChange={(e) => setForm({ ...form, sampleParagraph: e.target.value })} />
        </div>
      </Card>
      <Card title="禁用词">
        <div className="space-y-3">
          <Input aria-label="禁用词" placeholder="禁用词，用空格或顿号分开" value={form.bannedTerms} onChange={(e) => setForm({ ...form, bannedTerms: e.target.value })} />
          <Button type="primary" loading={saving} onClick={() => void save()}>{editing ? '保存修改' : '新建人设'}</Button>
        </div>
      </Card>
      {rows.length === 0 ? <p className="text-sm text-zinc-500">还没有人设。</p> : rows.map((row) => (
        <Card key={row.id} title={row.name}>
          <p className="text-sm text-zinc-600">{row.audience || '还没有填写目标读者'}</p>
          {!row.is_system && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => { setEditing(row.id); setForm({ name: row.name, description: row.description || '', addressAs: row.address_as || '', audience: row.audience || '', tone: row.tone ?? 50, preferredTerms: row.preferred_terms || '', bannedTerms: row.banned_terms || '', sampleParagraph: row.sample_paragraph || '' }); }}>编辑</Button>
              <Button danger onClick={async () => { await apiClient.delete(`/persona/${row.id}`); await load(); }}>删除</Button>
              <label className="inline-flex cursor-pointer items-center rounded-md border border-zinc-300 px-3 py-1 text-sm">
                上传资料
                <input className="sr-only" type="file" accept=".txt,.md,.docx" onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(row.id, file); e.target.value = ''; }} />
              </label>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function BufferLike(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
