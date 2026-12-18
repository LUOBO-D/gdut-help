import {
  MERCHANT_CATEGORY_LABELS,
  MERCHANT_STATUSES,
  MERCHANT_STATUS_LABELS,
  type Merchant,
  type MerchantStatus,
} from '@gduthelp/shared';
import { useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { ContentSheet, ROW_LIST, Section } from '../../components/ContentSheet';
import { HeaderButton, PageHeader } from '../../components/PageHeader';
import { SkeletonBlock } from '../../components/Skeleton';
import { TextTabs } from '../../components/TextTabs';
import { PlusIcon } from '../../components/icons';
import { useAuth } from '../../lib/auth-store';
import { useAdminMerchants } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { MerchantEditorSheet } from '../food/MerchantEditorSheet';
import { useAdminMerchantAction, useSeedHemcMerchants } from '../food/mutations';

type Filter = MerchantStatus | 'all';

const STATUS_DOT: Record<MerchantStatus, string> = {
  pending: 'bg-amber-500',
  approved: 'bg-emerald-500',
  rejected: 'bg-danger',
  closed: 'bg-fg-subtle',
};

/** 管理后台：商家审核、状态管理与编辑。状态筛选写在天空上，列表是细线行，操作是右侧的文字按钮 */
export function AdminPage() {
  const user = useAuth((s) => s.user);
  const [status, setStatus] = useState<MerchantStatus | undefined>(undefined);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Merchant | null>(null);

  const list = useAdminMerchants(status);
  const act = useAdminMerchantAction();
  const seed = useSeedHemcMerchants();

  if (user && user.role !== 'admin') return <Navigate to="/" replace />;

  const openCreate = () => {
    setEditing(null);
    setEditorOpen(true);
  };

  const openEdit = (m: Merchant) => {
    setEditing(m);
    setEditorOpen(true);
  };

  const runSeed = () => {
    seed.mutate(undefined, {
      onSuccess: (r) =>
        toast.success(r.created ? `已导入 ${r.created} 家大学城默认商家（跳过 ${r.skipped} 家已有）` : '大学城默认商家均已存在'),
      onError: () => toast.error('导入默认商家失败'),
    });
  };

  const tabs: { id: Filter; label: string }[] = [
    { id: 'all', label: '全部' },
    ...MERCHANT_STATUSES.map((s) => ({ id: s as Filter, label: MERCHANT_STATUS_LABELS[s] })),
  ];
  const count = list.data?.length;

  return (
    <div>
      <PageHeader
        back={{ to: '/me', label: '我的' }}
        title="管理后台"
        subtitle="商家审核、状态管理与编辑"
        action={
          <HeaderButton label="新增商家" tone="accent" onClick={openCreate}>
            <PlusIcon size={22} />
          </HeaderButton>
        }
      />

      <TextTabs
        className="mt-5"
        items={tabs}
        value={status ?? 'all'}
        onChange={(id) => setStatus(id === 'all' ? undefined : id)}
        layoutId="admin-status-tab"
        label="商家状态"
      />

      <ContentSheet>
        <Section
          title="商家"
          meta={count != null ? count : null}
          action={
            <button
              type="button"
              disabled={seed.isPending}
              onClick={runSeed}
              className="rounded-lg px-1.5 py-1 text-caption font-medium text-accent transition-opacity hover:opacity-80 disabled:opacity-45"
            >
              {seed.isPending ? '导入中…' : '导入大学城种子店'}
            </button>
          }
        >
          {list.isLoading && (
            <div className="space-y-3 pt-2">
              <SkeletonBlock className="h-16" />
              <SkeletonBlock className="h-16" />
              <SkeletonBlock className="h-16" />
            </div>
          )}
          {!list.isLoading && (count ?? 0) === 0 && (
            <p className="py-8 text-center text-callout text-fg-muted">
              这个分类下还没有商家。
              <button type="button" className="ml-1 font-medium text-accent" onClick={openCreate}>
                新增一家
              </button>
            </p>
          )}

          {(count ?? 0) > 0 && (
            <>
              {/* 电脑上的表头 */}
              <div className="hidden grid-cols-[minmax(0,1fr)_6rem_5rem_auto] gap-4 border-b border-hairline pb-2 text-label text-fg-subtle md:grid">
                <span>商家</span>
                <span>状态</span>
                <span className="text-right">人均</span>
                <span className="w-56 text-right">操作</span>
              </div>
              <ul className={ROW_LIST}>
                {list.data?.map((m) => (
                  <li
                    key={m.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 py-3.5 md:grid-cols-[minmax(0,1fr)_6rem_5rem_auto] md:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-body font-medium">{m.name}</p>
                      <p className="mt-0.5 truncate text-caption text-fg-muted">
                        {m.locationText} · {MERCHANT_CATEGORY_LABELS[m.category]}
                        {m.walkMinutes != null && (
                          <>
                            {' · 步行 '}
                            <span className="num">{m.walkMinutes}</span> 分钟
                          </>
                        )}
                        <span className="md:hidden">
                          {' · 人均 '}
                          <span className="num">¥{m.priceAvg}</span>
                        </span>
                      </p>
                      {m.tags.length > 0 && <p className="mt-0.5 truncate text-caption text-fg-subtle">{m.tags.join(' · ')}</p>}
                    </div>
                    <span className="inline-flex items-center gap-1.5 self-start pt-0.5 text-caption text-fg-muted md:self-center md:pt-0">
                      <span className={`size-1.5 rounded-full ${STATUS_DOT[m.status]}`} aria-hidden />
                      {MERCHANT_STATUS_LABELS[m.status]}
                    </span>
                    <span className="num hidden text-right text-callout md:block">¥{m.priceAvg}</span>
                    <div className="col-span-2 -ml-1.5 flex flex-wrap items-center gap-x-3 md:col-span-1 md:ml-0 md:w-56 md:justify-end">
                      {m.status !== 'approved' && (
                        <ActionButton
                          tone="accent"
                          disabled={act.isPending}
                          onClick={() =>
                            act.mutate({ id: m.id, action: 'approve' }, { onSuccess: () => toast.success(`已上架「${m.name}」`) })
                          }
                        >
                          通过上架
                        </ActionButton>
                      )}
                      {m.status === 'pending' && (
                        <ActionButton
                          tone="danger"
                          disabled={act.isPending}
                          onClick={() => act.mutate({ id: m.id, action: 'reject' }, { onSuccess: () => toast.info(`已拒绝「${m.name}」`) })}
                        >
                          拒绝
                        </ActionButton>
                      )}
                      {m.status === 'approved' && (
                        <ActionButton
                          disabled={act.isPending}
                          onClick={() =>
                            act.mutate({ id: m.id, action: 'close' }, { onSuccess: () => toast.info(`已标记「${m.name}」关店`) })
                          }
                        >
                          标记关店
                        </ActionButton>
                      )}
                      <ActionButton onClick={() => openEdit(m)}>编辑</ActionButton>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      </ContentSheet>

      <MerchantEditorSheet open={editorOpen} onClose={() => setEditorOpen(false)} editing={editing} />
    </div>
  );
}

function ActionButton({
  children,
  onClick,
  disabled,
  tone = 'muted',
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'muted' | 'accent' | 'danger';
}) {
  const color = tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-fg-muted hover:text-fg';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-1.5 py-1.5 text-callout font-medium transition-opacity hover:opacity-80 disabled:opacity-45 ${color}`}
    >
      {children}
    </button>
  );
}
