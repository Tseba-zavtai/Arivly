import { supabase } from './supabase';

export const RENTAL_NOTIFICATION_TYPES = ['rental_request', 'rental_status'];

export async function countUnreadRentalNotifications(userId: string): Promise<number> {
  const { count, error } = await supabase.from('notifications')
    .select('id', { count: 'exact', head: true }).eq('user_id', userId)
    .in('type', RENTAL_NOTIFICATION_TYPES).eq('is_read', false);
  if (error) throw error;
  return count ?? 0;
}

// Only mark notifications already present when the visible list was loaded.
export async function markRentalNotificationsRead(userId: string, requestIds: string[], before: string) {
  if (!requestIds.length) return;
  const { error } = await supabase.from('notifications').update({ is_read: true })
    .eq('user_id', userId).in('type', RENTAL_NOTIFICATION_TYPES).eq('is_read', false)
    .in('related_id', [...new Set(requestIds)]).lte('created_at', before);
  if (error) throw error;
}

export function rentalNotificationTarget(data: Record<string, unknown> | undefined) {
  const url = data?.url;
  if (typeof url !== 'string') return null;
  const match = /^\/(?:\(tabs\)\/)?(?:rental-requests|notifications)(?:\?requestId=([0-9a-f-]{36}))?$/.exec(url);
  if (!match) return null;
  return { pathname: '/(tabs)/rental-requests' as const, params: match[1] ? { requestId: match[1] } : {} };
}

// Retain taps during cold launch/auth hydration, and consume each response once.
export function createNotificationTapQueue(open: (target: NonNullable<ReturnType<typeof rentalNotificationTarget>>) => void) {
  let pending: { id: string; data: Record<string, unknown> } | null = null;
  const handled = new Set<string>();
  return {
    receive(id: string, data: Record<string, unknown>) {
      if (!handled.has(id) && rentalNotificationTarget(data)) pending = { id, data };
    },
    flush(ready: boolean, userId?: string) {
      if (!ready || !userId || !pending) return false;
      const next = pending;
      pending = null;
      handled.add(next.id);
      if (next.data.userId && next.data.userId !== userId) return false;
      open(rentalNotificationTarget(next.data)!);
      return true;
    },
  };
}
