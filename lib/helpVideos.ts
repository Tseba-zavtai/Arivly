export type GuideDevice = 'ios' | 'android' | 'desktop';
export type HelpVideo = { id: string; title: string; description: string | null; video_url: string | null; category: 'pwa' | 'general'; device: GuideDevice | 'all'; sort_order: number };

export function detectGuideDevice(platform: string, browser?: { userAgent: string; platform: string; maxTouchPoints: number }): GuideDevice {
  if (platform === 'ios' || platform === 'android') return platform;
  if (browser && (/iPad|iPhone|iPod/i.test(browser.userAgent) || (browser.platform === 'MacIntel' && browser.maxTouchPoints > 1))) return 'ios';
  if (browser && /Android/i.test(browser.userAgent)) return 'android';
  return 'desktop';
}

export function visibleHelpVideos(rows: HelpVideo[], device: GuideDevice, category?: string) {
  return rows.filter(row => (row.device === 'all' || row.device === device)
    && (!category || row.category === category) && validGuideVideoUrl(row.video_url))
    .sort((a,b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title));
}

export function validGuideVideoUrl(value: unknown): value is string {
  return guideVideoSource(value) !== null;
}

export function guideVideoSource(value: unknown): { kind: 'youtube'; embedUrl: string; watchUrl: string } | { kind: 'file'; url: string } | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);
    const youtube = ['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host);
    if (host === 'youtu.be' || youtube) {
      const id = host === 'youtu.be' && parts.length === 1 ? parts[0]
        : youtube && url.pathname === '/watch' ? url.searchParams.get('v')
        : youtube && ['embed','shorts','live'].includes(parts[0]) && parts.length === 2 ? parts[1] : null;
      if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
      return { kind: 'youtube', embedUrl: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&origin=https%3A%2F%2Farivly.mn`, watchUrl: `https://www.youtube.com/watch?v=${id}` };
    }
    return /\.(mp4|webm)$/i.test(url.pathname) ? { kind: 'file', url: url.href } : null;
  } catch { return null; }
}

export function nativeYouTubeRequest(embedUrl: string, appId: string) {
  const referer = `https://${appId.toLowerCase()}/`;
  const url = new URL(embedUrl);
  url.searchParams.set('origin', referer.slice(0, -1));
  return { uri: url.href, headers: { Referer: referer } };
}
