import { supabase } from '@/lib/supabase';

const LIMIT = 5 * 1024 * 1024;
const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

function bucket() { return supabase.storage.from('seasonal-images'); }

async function verifyStored(path: string, expectedSize?: number) {
  // Read back from Storage, not the temporary phone URI or preview cache.
  const { data, error } = await bucket().download(path);
  if (error || !data || !data.size || data.size > LIMIT || (expectedSize !== undefined && data.size !== expectedSize)) {
    throw new Error('Зургийг серверээс баталгаажуулж чадсангүй. Зургаа дахин upload хийгээд хадгална уу.');
  }
}

export async function uploadSeasonalCover(bytes: ArrayBuffer, contentType = 'image/jpeg'): Promise<string> {
  const ext = extensions[contentType];
  if (!ext || !bytes.byteLength || bytes.byteLength > LIMIT) throw new Error('JPG, PNG, WebP эсвэл GIF зураг 5 MB-аас бага байх ёстой.');
  const path = `seasonal/${Date.now()}-${Math.random().toString(36).slice(2, 12)}.${ext}`;
  const { error } = await bucket().upload(path, bytes, { contentType, upsert: false });
  if (error) throw error;
  await verifyStored(path, bytes.byteLength);
  return bucket().getPublicUrl(path).data.publicUrl;
}

export async function persistSeasonalCover(value: string): Promise<string | null> {
  if (!value.trim()) return null; // An intentionally image-free collection remains supported.
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('Зургийн холбоос буруу байна.'); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Төхөөрөмжийн түр холбоос хадгалахгүй. Зургаа upload хийнэ үү.');
  const prefix = bucket().getPublicUrl('').data.publicUrl;
  const clean = url.origin + url.pathname;
  if (clean.startsWith(prefix)) {
    const path = decodeURIComponent(clean.slice(prefix.length));
    if (!path || path.split('/').includes('..')) throw new Error('Зургийн зам буруу байна.');
    await verifyStored(path);
    return clean;
  }
  // A pasted external URL is copied into our Storage, so it never depends on
  // the source site retaining its original image or an expiring signed link.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url.toString(), { signal: controller.signal });
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!response.ok || !extensions[contentType]) throw new Error('Зургийн холбоосоос файл татагдсангүй. Галерейгаасаа зураг сонгоно уу.');
    if (Number(response.headers.get('content-length')) > LIMIT) throw new Error('Зураг 5 MB-аас том байна.');
    const bytes = await response.arrayBuffer();
    return await uploadSeasonalCover(bytes, contentType);
  } finally { clearTimeout(timer); }
}
