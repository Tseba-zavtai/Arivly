// Only app-local routes or ordinary HTTPS pages may be opened by an announcement.
export function announcementLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const link = value.trim();
  if (!link || /[\s\\\u0000-\u001f\u007f]/.test(link)) return null;
  if (link.startsWith('/') && !link.startsWith('//')) return link;
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
