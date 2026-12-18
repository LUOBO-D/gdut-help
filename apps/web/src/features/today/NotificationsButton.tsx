import { formatWhen } from '@gduthelp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { HeaderButton } from '../../components/PageHeader';
import { BellIcon } from '../../components/icons';
import { Sheet } from '../../components/Sheet';
import { api } from '../../lib/api';
import { keys, useNotifications } from '../../lib/queries';
import { useNow } from '../../lib/use-now';

/** 铃铛 + 未读数，点开显示站内通知列表，打开即全部标为已读 */
export function NotificationsButton() {
  const [open, setOpen] = useState(false);
  const { data } = useNotifications();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const markRead = useMutation({
    mutationFn: () => api<null>('/notifications/read', { method: 'POST', body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.notifications }),
  });
  const unread = data?.unread ?? 0;
  const now = useNow();

  return (
    <>
      <HeaderButton
        label={unread ? `通知，${unread} 条未读` : '通知'}
        badge={unread}
        onClick={() => {
          setOpen(true);
          if (unread) markRead.mutate();
        }}
      >
        <BellIcon size={21} />
      </HeaderButton>
      <Sheet open={open} onClose={() => setOpen(false)} title="通知">
        {!data?.items.length ? (
          <p className="py-10 text-center text-sm text-fg-muted">还没有通知</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {data.items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="w-full py-3.5 text-left"
                  onClick={() => {
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={`truncate text-body ${n.readAt ? '' : 'font-semibold'}`}>{n.title}</span>
                    <span className="num shrink-0 text-caption text-fg-subtle">{formatWhen(new Date(n.createdAt), now)}</span>
                  </span>
                  <span className="mt-0.5 block text-caption text-fg-muted">{n.body}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}
