import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { chunkBrandText, decodeBrandFile, searchBrandChunks, brandPromptBlock, type BrandCitation } from './brand-library';

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function toneOf(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function personaWrite(body: any) {
  const name = clip(body?.name, 40);
  if (!name) throw new BadRequestException('请填写人设名称');
  const address = clip(body?.addressAs ?? body?.address_as, 40);
  const audience = clip(body?.audience, 80);
  const tone = toneOf(body?.tone);
  const preferred = clip(body?.preferredTerms ?? body?.preferred_terms, 200);
  const platforms = clip(body?.platforms, 120);
  const banned = clip(body?.bannedTerms ?? body?.banned_terms, 200);
  const sample = typeof (body?.sampleParagraph ?? body?.sample_paragraph) === 'string'
    ? String(body.sampleParagraph ?? body.sample_paragraph).trim().slice(0, 800)
    : '';
  const toneLabel = tone >= 67 ? '更口语' : tone <= 33 ? '更克制' : '适中';
  return {
    name,
    description: clip(body?.description, 300),
    address_as: address || null,
    audience: audience || null,
    tone,
    preferred_terms: preferred,
    banned_terms: banned,
    sample_paragraph: sample,
    config: {
      audience,
      tone: toneLabel,
      avoid: banned,
      topics: preferred,
      platforms,
      positioning: [address ? `称呼：${address}` : '', sample ? `示例：${sample}` : ''].filter(Boolean).join('；'),
    },
  };
}

@Injectable()
export class PersonaService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(tenantId: string) {
    return this.prisma.persona.findMany({
      where: { OR: [{ tenant_id: tenantId }, { is_system: true }] },
      orderBy: { created_at: 'desc' },
    });
  }

  findOne(tenantId: string, id: string) {
    return this.prisma.persona.findFirst({
      where: { id, OR: [{ tenant_id: tenantId }, { is_system: true }] },
    });
  }

  create(tenantId: string, body: any) {
    return this.prisma.persona.create({ data: { ...personaWrite(body), tenant_id: tenantId, is_system: false } });
  }

  async update(tenantId: string, id: string, body: any) {
    const owned = await this.prisma.persona.findFirst({ where: { id, tenant_id: tenantId, is_system: false } });
    if (!owned) throw new NotFoundException('人设不存在');
    return this.prisma.persona.update({ where: { id }, data: personaWrite(body) });
  }

  async remove(tenantId: string, id: string) {
    const owned = await this.prisma.persona.findFirst({ where: { id, tenant_id: tenantId, is_system: false } });
    if (!owned) throw new NotFoundException('人设不存在');
    await this.prisma.persona.delete({ where: { id } });
    return { success: true };
  }

  async addDocument(tenantId: string, personaId: string, filename: string, payload: { text?: string; base64?: string }) {
    const persona = await this.prisma.persona.findFirst({ where: { id: personaId, tenant_id: tenantId, is_system: false } });
    if (!persona) throw new NotFoundException('人设不存在');
    const decoded = decodeBrandFile(filename, payload);
    if ('error' in decoded) throw new BadRequestException(decoded.error);
    const chunks = chunkBrandText(filename, decoded.text);
    if (!chunks.length) throw new BadRequestException('文件是空的');
    const doc = await this.prisma.brandDoc.create({
      data: {
        tenant_id: tenantId,
        persona_id: personaId,
        filename: filename.trim().slice(0, 120),
        text: decoded.text.slice(0, 200_000),
        chunks: { create: chunks.map((chunk) => ({ tenant_id: tenantId, heading: chunk.heading, content: chunk.content, position: chunk.position })) },
      },
      include: { chunks: { select: { id: true, position: true } } },
    });
    return { id: doc.id, filename: doc.filename, chunks: doc.chunks.length };
  }

  async citationsFor(tenantId: string, query: string): Promise<{ citations: BrandCitation[]; block: string }> {
    if (!this.prisma.brandChunk?.findMany) return { citations: [], block: '' };
    const rows = await this.prisma.brandChunk.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, heading: true, content: true, tenant_id: true },
      take: 200,
    });
    const citations = searchBrandChunks(query, rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      heading: row.heading,
      content: row.content,
    })), tenantId);
    return { citations, block: brandPromptBlock(citations) };
  }
}
