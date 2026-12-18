import {
  MEAL_LABELS,
  MERCHANT_CATEGORY_LABELS,
  dishInputSchema,
  type Merchant,
} from '@gduthelp/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import { PinIcon } from '../../components/icons';
import { Sheet } from '../../components/Sheet';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { useMerchantReviews } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useAddDish, useRemoveDish } from './mutations';
import { ReviewSheet } from '../ranking/ReviewSheet';
import { useToggleReviewLike } from '../ranking/mutations';

interface MerchantDetailSheetProps {
  merchant: Merchant | null;
  onClose: () => void;
  onEdit?: (merchant: Merchant) => void;
}

export function MerchantDetailSheet({ merchant, onClose, onEdit }: MerchantDetailSheetProps) {
  const user = useAuth((s) => s.user);
  const addDish = useAddDish();
  const removeDish = useRemoveDish();
  const reviewsQuery = useMerchantReviews(merchant?.id ?? null);
  const toggleLike = useToggleReviewLike(merchant?.id ?? '');

  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  const canEdit = Boolean(onEdit && merchant && user && (merchant.submittedBy === user.id || user.role === 'admin'));

  const submitDish = (e: FormEvent) => {
    e.preventDefault();
    if (!merchant) return;
    setError(null);
    const parsed = dishInputSchema.safeParse({
      name: dishName,
      price: dishPrice.trim() ? Number(dishPrice) : null,
      tags: [],
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '请填写菜名');
    addDish.mutate(
      { merchantId: merchant.id, data: parsed.data },
      {
        onSuccess: () => {
          setDishName('');
          setDishPrice('');
          toast.success('已补充招牌菜');
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : '添加菜品失败'),
      },
    );
  };

  const reviewData = reviewsQuery.data;

  return (
    <>
      <Sheet
        open={Boolean(merchant)}
        onClose={onClose}
        title={merchant?.name ?? ''}
        footer={
          merchant ? (
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setReviewOpen(true)}>
                {reviewData?.myReview ? '修改我的评价' : '写一条评价'}
              </Button>
              {canEdit && onEdit && (
                <Button
                  variant="ghost"
                  className="shrink-0"
                  onClick={() => {
                    onClose();
                    onEdit(merchant);
                  }}
                >
                  编辑商家
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {merchant && (
          <div className="space-y-7">
            <div>
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-label text-fg-muted">{MERCHANT_CATEGORY_LABELS[merchant.category]}</p>
                  <p className="mt-1 flex items-start gap-1.5 text-body">
                    <PinIcon size={16} className="mt-[3px] shrink-0 text-fg-muted" />
                    <span>{merchant.locationText}</span>
                  </p>
                </div>
                <p className="num shrink-0 text-right">
                  <span className="block text-micro text-fg-muted">人均</span>
                  <span className="text-title">¥{merchant.priceAvg}</span>
                </p>
              </div>
              <p className="num mt-2 text-caption text-fg-muted">
                {[
                  merchant.walkMinutes != null ? `步行约 ${merchant.walkMinutes} 分钟` : null,
                  merchant.openHours
                    ? `${merchant.openHours.meals?.map((m) => MEAL_LABELS[m]).join(' / ') ?? ''}${
                        merchant.openHours.text ? ` · ${merchant.openHours.text}` : ''
                      }`
                    : null,
                  merchant.ratingCount > 0 ? `★ ${merchant.ratingAvg.toFixed(1)}（${merchant.ratingCount} 评）` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {merchant.tags.length > 0 && (
                <p className="mt-1 text-caption text-fg-subtle">{merchant.tags.join(' · ')}</p>
              )}
            </div>

            {/* 四维评分概览 */}
            {reviewData?.dimensions && (
              <Section
                title="四维评分"
                action={
                  <span className="num text-caption text-fg-muted">
                    综合 {merchant.ratingAvg.toFixed(1)} · 榜单分 {merchant.bayesScore.toFixed(2)}
                  </span>
                }
              >
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 pt-1">
                  {(
                    [
                      ['口味', reviewData.dimensions.taste],
                      ['性价比', reviewData.dimensions.value],
                      ['环境', reviewData.dimensions.env],
                      ['出餐速度', reviewData.dimensions.speed],
                    ] as const
                  ).map(([label, val]) => (
                    <div key={label}>
                      <div className="flex justify-between text-caption">
                        <span className="text-fg-muted">{label}</span>
                        <span className="num font-semibold">{val.toFixed(1)}</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-hairline">
                        <div className="h-full rounded-full bg-fg-muted" style={{ width: `${(val / 5) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* 招牌菜品 */}
            <Section title="推荐菜品" meta={merchant.dishes.length}>
              {merchant.dishes.length > 0 ? (
                <ul className={ROW_LIST}>
                  {merchant.dishes.map((d) => (
                    <li key={d.id} className="flex min-h-11 items-center gap-3 py-2">
                      <span className="min-w-0 flex-1 truncate text-body">{d.name}</span>
                      {d.price != null && <span className="num shrink-0 text-callout text-fg-muted">¥{d.price}</span>}
                      {canEdit && (
                        <button
                          type="button"
                          className="shrink-0 rounded-lg px-1.5 py-1 text-caption text-fg-muted hover:text-danger"
                          onClick={() => removeDish.mutate({ merchantId: merchant.id, dishId: d.id })}
                        >
                          删除
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-caption text-fg-muted">还没有补充招牌菜，补充后推荐理由会更具体</p>
              )}

              <form onSubmit={submitDish} className="mt-3 flex gap-2">
                <input
                  className="field h-11 flex-1 py-0 text-body"
                  placeholder="补充一道推荐菜"
                  maxLength={40}
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                />
                <input
                  type="number"
                  min={1}
                  max={500}
                  className="num field h-11 w-20 py-0 text-body"
                  placeholder="¥"
                  value={dishPrice}
                  onChange={(e) => setDishPrice(e.target.value)}
                />
                <Button type="submit" variant="ghost" className="h-11 shrink-0 px-4 text-callout" loading={addDish.isPending}>
                  添加
                </Button>
              </form>
              {error && <p className="mt-1.5 text-caption text-danger">{error}</p>}
            </Section>

            {/* 同学评价流 */}
            <Section title="同学评价" meta={reviewData?.reviews.length ?? 0}>
              {reviewData && reviewData.reviews.length > 0 ? (
                <ul className={ROW_LIST}>
                  {reviewData.reviews.map((r) => (
                    <li key={r.id} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-callout font-semibold">{r.authorNickname}</span>
                          {r.isMine && <span className="shrink-0 text-micro text-fg-muted">· 我的</span>}
                        </span>
                        <span className="num shrink-0 text-callout font-semibold">★ {r.scoreOverall}.0</span>
                      </div>
                      {r.content && <p className="mt-1 whitespace-pre-wrap text-callout text-fg">{r.content}</p>}
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-caption text-fg-muted">
                        <span className="num truncate">
                          口味 {r.scoreTaste} · 性价比 {r.scoreValue} · 环境 {r.scoreEnv} · 速度 {r.scoreSpeed}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleLike.mutate(r.id)}
                          aria-pressed={r.likedByMe}
                          className={`num shrink-0 rounded-full px-2.5 py-0.5 transition-colors ${
                            r.likedByMe ? 'bg-fg font-semibold text-fg-inverse' : 'bg-group hover:text-fg'
                          }`}
                        >
                          赞 {r.likeCount > 0 ? r.likeCount : ''}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-caption text-fg-muted">还没有人评价这家店，来写第一条吧</p>
              )}
            </Section>
          </div>
        )}
      </Sheet>

      {merchant && (
        <ReviewSheet
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          merchantId={merchant.id}
          merchantName={merchant.name}
          existing={reviewData?.myReview ?? null}
        />
      )}
    </>
  );
}
