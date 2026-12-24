import { apiClient, FriendlyApiError } from './api-client';

/**
 * 素材库（国内版）：一律经后端 /api/v1/materials。
 *
 * 此前这里直接读写 Supabase（Postgres + Storage，境外），与「国内只接国内的数据库」相悖，
 * 而且国内版从来不在 Supabase 登录，拿不到用户，素材页永远是空的。
 * 上传把文件内容交给后端：配置了阿里云 OSS 时走对象存储，否则落到本地目录。
 * 删除走后端 DELETE /api/v1/materials/:id；收藏、改标签仍未接通，不在浏览器里假装成功。
 */
export interface Material {
    id?: string;
    user_id: string;
    name: string;
    url: string;
    type: 'image' | 'video';
    file_size?: number;
    mime_type?: string;
    tags: string[];
    is_favorite: boolean;
    storage_used?: number;
    created_at?: string;
    updated_at?: string;
}

interface ApiMaterial {
    id: string;
    created_by?: string | null;
    material_type: string;
    name?: string | null;
    file_url: string;
    file_size?: number | null;
    file_format?: string | null;
    tags?: unknown;
    created_at?: string;
    updated_at?: string;
}

const NOT_AVAILABLE = '素材存储尚未接入境内对象存储，暂不支持该操作';

function toMaterial(row: ApiMaterial): Material {
    return {
        id: row.id,
        user_id: row.created_by ?? '',
        name: row.name ?? '未命名素材',
        url: row.file_url,
        type: row.material_type === 'video' ? 'video' : 'image',
        file_size: row.file_size ?? undefined,
        mime_type: row.file_format ?? undefined,
        tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
        is_favorite: false,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

export async function getUserMaterials(_userId: string, options?: {
    type?: 'image' | 'video';
    tag?: string;
    favorite?: boolean;
    limit?: number;
    offset?: number;
}): Promise<Material[]> {
    const query = options?.type ? `?type=${encodeURIComponent(options.type)}` : '';
    const rows = await apiClient.get<ApiMaterial[]>(`/materials${query}`);
    let list = (Array.isArray(rows) ? rows : []).map(toMaterial);
    if (options?.tag) list = list.filter((m) => m.tags.includes(options.tag!));
    if (options?.favorite !== undefined) list = list.filter((m) => m.is_favorite === options.favorite);
    const start = options?.offset ?? 0;
    return options?.limit ? list.slice(start, start + options.limit) : list.slice(start);
}

async function readFileAsBase64(file: File): Promise<string> {
    if (typeof file.arrayBuffer !== 'function') throw new FriendlyApiError('文件读取失败，请重新选择后再上传');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
}

/** 上传：把文件内容交给后端。失败时把中文原因抛给页面，不假装成功。 */
export async function uploadMaterial(
    _userId: string,
    file: File,
    _options?: { tags?: string[]; onProgress?: (progress: number) => void },
): Promise<Material | null> {
    if (!file) throw new FriendlyApiError('请先选择要上传的文件');
    const allowed = /^(image\/(jpeg|png|webp)|video\/(mp4|quicktime))$/i;
    if (file.type && !allowed.test(file.type)) {
        throw new FriendlyApiError('只支持 JPG、PNG、WEBP 图片和 MP4、MOV 视频');
    }
    if (file.size > 50 * 1024 * 1024) throw new FriendlyApiError('文件太大，请压缩后再上传');
    const contentBase64 = await readFileAsBase64(file);
    const row = await apiClient.post<ApiMaterial>('/materials/upload', {
        name: file.name,
        size: file.size,
        mimeType: file.type,
        contentBase64,
    });
    return row ? toMaterial(row) : null;
}

export async function deleteMaterial(materialId: string, _userId: string): Promise<boolean> {
    const id = String(materialId ?? '').trim();
    if (!id) throw new FriendlyApiError('缺少素材编号，无法删除');
    await apiClient.delete(`/materials/${encodeURIComponent(id)}`);
    return true;
}

export async function toggleFavorite(_materialId: string, _userId: string): Promise<boolean> {
    throw new FriendlyApiError(NOT_AVAILABLE);
}

export async function updateMaterialTags(_materialId: string, _userId: string, _tags: string[]): Promise<boolean> {
    throw new FriendlyApiError(NOT_AVAILABLE);
}

export async function getMaterialStats(userId: string): Promise<{
    total: number;
    images: number;
    videos: number;
    storageUsed: number;
    favorites: number;
}> {
    const list = await getUserMaterials(userId);
    return {
        total: list.length,
        images: list.filter((m) => m.type === 'image').length,
        videos: list.filter((m) => m.type === 'video').length,
        storageUsed: list.reduce((sum, m) => sum + (m.file_size ?? 0), 0),
        favorites: list.filter((m) => m.is_favorite).length,
    };
}

export async function searchMaterials(userId: string, keyword: string): Promise<Material[]> {
    const needle = keyword.trim().toLowerCase();
    const list = await getUserMaterials(userId);
    return needle ? list.filter((m) => m.name.toLowerCase().includes(needle) || m.tags.some((t) => t.toLowerCase().includes(needle))) : list;
}

/** 存储用量：已用量按素材累加；上限取当前套餐（/billing/subscription 的 limits.max_storage_gb）。 */
export async function getStorageUsage(userId: string): Promise<{
    used: number;
    limit: number;
    percentage: number;
}> {
    const [stats, subscription] = await Promise.all([
        getMaterialStats(userId),
        apiClient.get<{ limits?: { max_storage_gb?: number } }>('/billing/subscription').catch(() => null),
    ]);
    const gb = Number(subscription?.limits?.max_storage_gb ?? 0);
    const limit = gb > 0 ? gb * 1024 * 1024 * 1024 : 0;
    const percentage = limit > 0 ? Math.min((stats.storageUsed / limit) * 100, 100) : 0;
    return { used: stats.storageUsed, limit, percentage };
}
