import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { announcementLink } from '@/lib/announcementLink';
import { recordPromotionMetric } from '@/lib/promotionMetrics';
import { supabase } from '@/lib/supabase';
import { safeHomeImage } from '@/lib/homePageContent';

type Announcement = { id: string; title: string; message: string; image_url: string | null; link_url: string | null; link_label: string | null };
const dismissalKey = (id: string) => `tureesly-web-announcement:${id}`;

function wasDismissed(id: string) {
  try { return localStorage.getItem(dismissalKey(id)) === '1'; }
  catch { return false; }
}

export default function WebHomeAnnouncement() {
  const router = useRouter();
  const viewed = useRef(new Set<string>());
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [dismiss, setDismiss] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const now = new Date().toISOString();
    async function load() {
      const { data, error } = await supabase.from('system_announcements')
        .select('id,title,message,image_url,link_url,link_label')
        .eq('is_active', true)
        .or(`start_at.is.null,start_at.lte.${now}`)
        .or(`end_at.is.null,end_at.gte.${now}`)
        .order('created_at', { ascending: false })
        .abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) {
        console.warn('Unable to load home announcements', error.message);
        return;
      }
      setAnnouncement((data ?? []).find(item => !wasDismissed(item.id)) ?? null);
    }
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (element && announcement && !element.open) {
      element.showModal();
      if (!viewed.current.has(announcement.id)) {
        viewed.current.add(announcement.id);
        void recordPromotionMetric('announcement', announcement.id, 'impression');
      }
    }
  }, [announcement]);

  if (!announcement) return null;
  const image = safeHomeImage(announcement.image_url);
  const target = announcementLink(announcement.link_url);
  const rememberDismissal = () => {
    if (dismiss) { try { localStorage.setItem(dismissalKey(announcement.id), '1'); } catch { /* Keep close/navigation usable. */ } }
  };
  const openLink = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!target) { event.preventDefault(); return; }
    void recordPromotionMetric('announcement', announcement.id, 'click');
    rememberDismissal();
    if (target.startsWith('/')) { event.preventDefault(); router.push(target as any); }
    setAnnouncement(null);
  };
  const linkProps = { href: target || undefined, target: target?.startsWith('https:') ? '_blank' : undefined, rel: 'noopener noreferrer', onClick: openLink };
  return (
    <dialog className="tw-system-announcement" ref={dialog} aria-labelledby="tw-system-announcement-title"
      onClose={() => setAnnouncement(null)}>
      <h2 id="tw-system-announcement-title">{announcement.title}</h2>
      {image && (target ? <a {...linkProps} aria-label={announcement.link_label || 'Дэлгэрэнгүй'}><img src={image} alt="" /></a> : <img src={image} alt="" />)}
      <p>{announcement.message}</p>
      {target && <a {...linkProps} className="tw-button tw-button-small">{announcement.link_label || 'Дэлгэрэнгүй'}</a>}
      <form method="dialog" onSubmit={rememberDismissal}>
        <label><input type="checkbox" checked={dismiss} onChange={event => setDismiss(event.target.checked)} /> Дахиж харуулахгүй</label>
        <button className="tw-button tw-button-small" type="submit">Баярлалаа</button>
      </form>
    </dialog>
  );
}
