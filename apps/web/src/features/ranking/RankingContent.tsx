import {
  MERCHANT_CATEGORIES,
  MERCHANT_CATEGORY_LABELS,
  RANKING_TYPE_LABELS,
  RANKING_TYPES,
  type Merchant,
  type MerchantCategory,
  type RankedMerchant,
  type RankingType,
} from '@gduthelp/shared';
import { motion, type Variants } from 'motion/react';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST } from '../../components/ContentSheet';
import { SkeletonBlock } from '../../components/Skeleton';
import { Segmented } from '../../components/TextTabs';
import { ChevronRightIcon } from '../../components/icons';
import { useRankings } from '../../lib/queries';
import { MerchantDetailSheet } from '../food/MerchantDetailSheet';
import { MerchantEditorSheet } from '../food/MerchantEditorSheet';
import { QuietChip } from '../food/ui';

const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.28, delay: Math.min(i, 8) * 0.03, ease: EASE_OUT } }),
};

/** 校园口碑榜主体内容，可同时嵌入「吃什么 → 口碑榜」分页与独立 /ranking 路由（放在调用方的 ContentSheet 里） */
export function RankingContent({ onGoCreate }: { onGoCreate?: () => void }) {
  const [type, setType] = useState<RankingType>('overall');
  const [category, setCategory] = useState<MerchantCategory>('canteen');
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Merchant | null>(null);

  const rankingsQuery = useRankings(type, type === 'category' ? category : undefined);
  const items = rankingsQuery.data?.items ?? [];
  const viewingMerchant = items.find((i) => i.merchant.id === viewingId)?.merchant ?? null;

  return (
    <>
      <Segmented
        label="榜单类型"
        layoutId="ranking-type-seg"
        value={type}
        onChange={setType}
        items={RANKING_TYPES.map((t) => ({ id: t, label: RANKING_TYPE_LABELS[t] }))}
      />

      {type === 'category' && (
        <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5 xl:mx-0 xl:px-0">
          {MERCHANT_CATEGORIES.map((c) => (
            <QuietChip key={c} active={category === c} onClick={() => setCategory(c)}>
              {MERCHANT_CATEGORY_LABELS[c]}
            </QuietChip>
          ))}
        </div>
      )}

      <div className="mt-4">
        {rankingsQuery.isPending && !rankingsQuery.data ? (
          <div className="space-y-2">
            <SkeletonBlock className="h-14" />
            <SkeletonBlock className="h-14" />
            <SkeletonBlock className="h-14" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-6">
            <p className="text-headline">这个榜单还没有商家</p>
            <p className="mt-1 text-callout text-fg-muted">先录入几家常去的食堂档口或南亭小店并打分，榜单就会自动生成</p>
            {onGoCreate && (
              <Button className="mt-4 h-11 px-5 text-callout" onClick={onGoCreate}>
                去补充商家
              </Button>
            )}
          </div>
        ) : (
          <ul key={`${type}-${category}`} className={`${ROW_LIST} xl:max-w-3xl`}>
            {items.map((item, i) => (
              <motion.li key={item.merchant.id} variants={rise} custom={i} initial="hidden" animate="show">
                <RankRow item={item} weekly={type === 'weekly'} onOpen={() => setViewingId(item.merchant.id)} />
              </motion.li>
            ))}
          </ul>
        )}
      </div>

      <MerchantDetailSheet
        merchant={viewingMerchant}
        onClose={() => setViewingId(null)}
        onEdit={(m) => setEditing(m)}
      />
      <MerchantEditorSheet open={Boolean(editing)} onClose={() => setEditing(null)} editing={editing} />
    </>
  );
}

/** 榜单的一行：排名、店名、评分（或本周热度）、人均。前三名的名次用墨色加粗，其余弱一级 */
function RankRow({ item, weekly, onOpen }: { item: RankedMerchant; weekly: boolean; onOpen: () => void }) {
  const { merchant, rank } = item;
  const top = rank <= 3;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left transition-opacity hover:opacity-80"
    >
      <span
        className={`num w-7 shrink-0 text-center ${
          top ? 'text-[20px] font-semibold leading-6 text-fg' : 'text-body font-medium text-fg-subtle'
        }`}
      >
        {rank}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium">{merchant.name}</span>
        <span className="block truncate text-caption text-fg-muted">
          {MERCHANT_CATEGORY_LABELS[merchant.category]} · {merchant.locationText}
          <span className="num"> · ¥{merchant.priceAvg}</span>
        </span>
      </span>
      <span className="num shrink-0 text-right">
        {weekly ? (
          <>
            <span className="block text-body font-semibold">{item.weeklyHeat ?? 0}</span>
            <span className="block text-micro text-fg-muted">本周热度</span>
          </>
        ) : merchant.ratingCount > 0 ? (
          <>
            <span className="block text-body font-semibold">★ {merchant.ratingAvg.toFixed(1)}</span>
            <span className="block text-micro text-fg-muted">{merchant.ratingCount} 评</span>
          </>
        ) : (
          <span className="block text-caption text-fg-muted">{top ? '写第一条评价' : '暂无评分'}</span>
        )}
      </span>
      <ChevronRightIcon size={15} className="shrink-0 text-fg-subtle" />
    </button>
  );
}
