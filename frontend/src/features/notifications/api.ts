import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiList, apiPatch, apiPost } from '@/lib/api/http';

export interface AppNotification {
  _id: string;
  type: string;
  title: string;
  message: string;
  level: 'INFO' | 'SUCCESS' | 'WARNING' | 'ACTION';
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export const notificationKeys = { all: ['notifications'] as const };

export function useUnreadCount(enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...notificationKeys.all, 'unread'],
    queryFn: () => apiGet<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function useNotifications(page = 1, unreadOnly = false, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...notificationKeys.all, 'list', page, unreadOnly],
    queryFn: () => apiList<AppNotification>('/notifications', { page, limit: 20, unreadOnly: unreadOnly || undefined }),
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiPatch(`/notifications/${id}/read`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
