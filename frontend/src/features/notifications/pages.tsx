import { CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/common/page-header';
import { EmptyState, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useMarkAllRead, useMarkRead, useNotifications } from './api';

export function NotificationsPage() {
  const navigate = useNavigate();
  const { page, values, set } = useListParams();
  const unreadOnly = values.unread === 'true';
  const query = useNotifications(page, unreadOnly);
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <>
            <Button variant={unreadOnly ? 'default' : 'outline'} size="sm" onClick={() => set({ unread: unreadOnly ? null : 'true' })}>
              Unread only
            </Button>
            <Button variant="outline" size="sm" onClick={() => markAll.mutate()}>
              <CheckCheck /> Mark all read
            </Button>
          </>
        }
      />
      <QueryState query={query}>
        {(d) =>
          d.items.length ? (
            <Card className="divide-y py-0">
              {d.items.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  className={cn('flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-muted/50 sm:flex-row sm:items-center', !n.readAt && 'bg-primary/5')}
                  onClick={() => {
                    if (!n.readAt) markRead.mutate(n._id);
                    if (n.link) navigate(n.link);
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{n.title}</p>
                    <p className="text-sm text-muted-foreground">{n.message}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <StatusBadge status={n.level} />
                    {formatDateTime(n.createdAt)}
                  </div>
                </button>
              ))}
              <div className="flex justify-between px-4 py-2 text-sm">
                <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => set({ page: page - 1 }, false)}>
                  Newer
                </Button>
                <Button variant="ghost" size="sm" disabled={page >= d.meta.pages} onClick={() => set({ page: page + 1 }, false)}>
                  Older
                </Button>
              </div>
            </Card>
          ) : (
            <EmptyState title="No notifications" />
          )
        }
      </QueryState>
    </>
  );
}
