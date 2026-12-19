import {
  DEFAULT_CAMPUS_ID,
  DINING_PACE_LABELS,
  DINING_PACE_MODES,
  DINING_PARTY_LABELS,
  DINING_PARTY_MODES,
  MEAL_LABELS,
  MEAL_TYPES,
  MERCHANT_CATEGORIES,
  MERCHANT_CATEGORY_LABELS,
  defaultMealForHour,
  type DiningContext,
  type DiningPaceMode,
  type DiningPartyMode,
  type MealRecommendation,
  type MealType,
  type Merchant,
  type MerchantCategory,
} from '@gduthelp/shared';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { useMemo, useState } from 'react';
import { Button } from '../../components/Button';
import { ContentSheet, ROW_LIST, Section } from '../../components/ContentSheet';
import { HeaderButton, PageHeader } from '../../components/PageHeader';
import { SkeletonBlock } from '../../components/Skeleton';
import { Segmented, TextTabs } from '../../components/TextTabs';
import { ChevronRightIcon, PlusIcon, SearchIcon } from '../../components/icons';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { hapticLight } from '../../lib/native-ux';
import { useMealHistory, useMealRecommendations, useMerchants, usePreferences, useTodayMood } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';
import { RankingContent } from '../ranking/RankingContent';
import { MerchantDetailSheet } from './MerchantDetailSheet';
import { MerchantEditorSheet } from './MerchantEditorSheet';
import { MoodCard } from './MoodCard';
import { PreferencesSheet } from './PreferencesSheet';
import { useSeedHemcMerchants, useSendMealFeedback } from './mutations';
import { QuietChip, RefreshIcon, SlidersIcon } from './ui';

type FoodView = 'recommend' | 'ranking' | 'directory';

/** 页头小字里的饭点时段 */
const MEAL_WINDOW: Record<MealType, string> = { lunch: '11:00–13:00', dinner: '17:00–19:00' };

const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

export function FoodPage() {
  const user = useAuth((s) => s.user);
  const campusId = user?.campusId ?? DEFAULT_CAMPUS_ID;
  const now = useNow(60_000);
  const initialMeal = defaultMealForHour(now.getHours());
  const [view, setView] = useState<FoodView>('recommend');
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [party, setParty] = useState<DiningPartyMode | undefined>(undefined);
  const [pace, setPace] = useState<DiningPaceMode | undefined>(undefined);
  const [excludeByMeal, setExcludeByMeal] = useState<Record<MealType, string[]>>({ lunch: [], dinner: [] });
  /** 备选里点中的那家，换上来当主推；为空时主推是第一家 */
  const [heroId, setHeroId] = useState<string | null>(null);

  const [prefOpen, setPrefOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingMerchant, setEditingMerchant] = useState<Merchant | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const [filterCat, setFilterCat] = useState<MerchantCategory | undefined>(undefined);
  const [search, setSearch] = useState('');

  const context: DiningContext | undefined = party || pace ? { party, pace } : undefined;

  const moodQuery = useTodayMood();
  const prefQuery = usePreferences();
  const recQuery = useMealRecommendations(meal, excludeByMeal[meal], context);
  const merchantsQuery = useMerchants(filterCat, search);
  const allCampusMerchants = useMerchants();
  const historyQuery = useMealHistory();
  const feedback = useSendMealFeedback();
  const seedHemc = useSeedHemcMerchants();

  const toggleParty = (next: DiningPartyMode) => {
    setParty((prev) => (prev === next ? undefined : next));
    setExcludeByMeal((prev) => ({ ...prev, [meal]: [] }));
  };

  const togglePace = (next: DiningPaceMode) => {
    setPace((prev) => (prev === next ? undefined : next));
    setExcludeByMeal((prev) => ({ ...prev, [meal]: [] }));
  };

  const handleSeedHemc = () => {
    seedHemc.mutate(undefined, {
      onSuccess: (r) =>
        toast.success(r.created ? `已导入 ${r.created} 家大学城默认商家，现在可以开挑啦` : '默认商家已全部导入'),
      onError: (err) => toast.error(err instanceof ApiError ? err.message : '导入失败'),
    });
  };

  const viewingMerchant = useMemo(() => {
    if (!viewingId) return null;
    return (
      allCampusMerchants.data?.find((m) => m.id === viewingId) ??
      recQuery.data?.items.find((r) => r.merchant.id === viewingId)?.merchant ??
      null
    );
  }, [viewingId, allCampusMerchants.data, recQuery.data]);

  const excludeCurrent = (ids: string[]) => {
    setExcludeByMeal((prev) => ({
      ...prev,
      [meal]: [...new Set([...prev[meal], ...ids])],
    }));
  };

  const resetExcluded = () => {
    setExcludeByMeal((prev) => ({ ...prev, [meal]: [] }));
  };

  const handleFeedback = (item: MealRecommendation, action: 'accepted' | 'skipped' | 'disliked') => {
    hapticLight();
    feedback.mutate(
      { merchantId: item.merchant.id, meal, action },
      {
        onSuccess: () => {
          if (action === 'accepted') {
            toast.success(`就吃「${item.merchant.name}」啦`);
          } else if (action === 'disliked') {
            excludeCurrent([item.merchant.id]);
            toast.info(`已记下，近期不再推荐「${item.merchant.name}」`);
          } else {
            excludeCurrent([item.merchant.id]);
          }
        },
        onError: () => toast.error('提交反馈失败，请稍后重试'),
      },
    );
  };

  const handleRefreshBatch = () => {
    hapticLight();
    const currentIds = recQuery.data?.items.map((i) => i.merchant.id) ?? [];
    if (currentIds.length === 0) {
      resetExcluded();
      return;
    }
    excludeCurrent(currentIds);
  };

  const onSwipeRecommend = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -70 && Math.abs(info.offset.x) > Math.abs(info.offset.y) * 1.4) {
      handleRefreshBatch();
    }
  };

  const openCreate = () => {
    setEditingMerchant(null);
    setEditorOpen(true);
  };

  const openEdit = (m: Merchant) => {
    setEditingMerchant(m);
    setEditorOpen(true);
  };

  const rec = recQuery.data;
  const items = rec?.items ?? [];
  const hero = items.find((i) => i.merchant.id === heroId) ?? items[0];
  const alternatives = items.filter((i) => i !== hero);
  const totalMerchants = rec?.totalMerchants ?? allCampusMerchants.data?.length ?? 0;
  const hasPrefs = Boolean(
    prefQuery.data &&
      (prefQuery.data.tastes.length ||
        prefQuery.data.dislikes.length ||
        prefQuery.data.budgetMin != null ||
        prefQuery.data.budgetMax != null),
  );
  const hints = [rec?.weatherSummary, rec?.scheduleHint].filter(Boolean);
  const listKey = `${meal}-${party ?? ''}-${pace ?? ''}-${excludeByMeal[meal].join(',')}`;

  // 「最近吃过」：手机上排在最后；电脑上放到左栏主推下面，两栏高度差不多
  const recentMeals =
    historyQuery.data && historyQuery.data.length > 0 ? (
      <Section title="最近吃过">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-5 sm:px-5 xl:mx-0 xl:flex-wrap xl:px-0">
          {historyQuery.data.slice(0, 8).map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => setViewingId(h.merchantId)}
              className="shrink-0 rounded-[14px] bg-group px-3 py-2 text-left transition-colors hover:bg-[var(--group-bg-hover)]"
            >
              <span className="block text-caption font-medium">{h.merchantName ?? '商家'}</span>
              <span className="num block text-micro text-fg-muted">
                {h.date.slice(5)} · {MEAL_LABELS[h.meal]}
              </span>
            </button>
          ))}
        </div>
      </Section>
    ) : null;

  return (
    <>
      <PageHeader
        eyebrow={`${MEAL_LABELS[meal]} · ${MEAL_WINDOW[meal]}`}
        title="吃什么"
        subtitle="按课表、天气和心情，每顿挑一家"
        action={
          <>
            <HeaderButton label={hasPrefs ? '偏好' : '设偏好'} onClick={() => setPrefOpen(true)}>
              <SlidersIcon size={21} />
            </HeaderButton>
            <HeaderButton label="添店" tone="accent" onClick={openCreate}>
              <PlusIcon size={22} />
            </HeaderButton>
          </>
        }
      />

      <TextTabs
        className="mt-5"
        label="吃什么"
        layoutId="food-view-tab"
        value={view}
        onChange={setView}
        items={[
          { id: 'recommend', label: '今日推荐', badge: items.length || null },
          { id: 'ranking', label: '口碑榜' },
          { id: 'directory', label: '商家库', badge: totalMerchants || null },
        ]}
      />

      <ContentSheet>
        {view === 'recommend' ? (
          <div className="grid grid-cols-1 gap-7 xl:grid-cols-12 xl:gap-x-10">
            <div className="space-y-5 xl:col-span-7">
              <div className="flex items-center justify-between gap-3">
                <Segmented
                  label="饭点"
                  layoutId="food-meal-seg"
                  value={meal}
                  onChange={(m) => {
                    setMeal(m);
                    setHeroId(null);
                  }}
                  items={MEAL_TYPES.map((m) => ({ id: m, label: MEAL_LABELS[m] }))}
                />
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRefreshBatch}
                    className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-caption font-medium text-accent transition-opacity hover:opacity-80"
                  >
                    <RefreshIcon size={15} />
                    换一批
                  </button>
                )}
              </div>

              {/* 校园就餐场景快选：按当下人数与节奏即时调整排序 */}
              <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5 xl:mx-0 xl:px-0">
                {DINING_PARTY_MODES.map((mode) => (
                  <QuietChip key={mode} active={party === mode} onClick={() => toggleParty(mode)}>
                    {DINING_PARTY_LABELS[mode]}
                  </QuietChip>
                ))}
                <span className="mx-1 h-3.5 w-px shrink-0 bg-hairline" aria-hidden />
                {DINING_PACE_MODES.map((mode) => (
                  <QuietChip key={mode} active={pace === mode} onClick={() => togglePace(mode)}>
                    {DINING_PACE_LABELS[mode]}
                  </QuietChip>
                ))}
              </div>

              {hints.length > 0 && <p className="num text-caption text-fg-muted">{hints.join(' · ')}</p>}

              {recQuery.isPending && !recQuery.data ? (
                <SkeletonBlock className="h-56 w-full rounded-[22px]" />
              ) : hero ? (
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={`${listKey}-${hero.merchant.id}`}
                    className="touch-pan-y"
                    drag="x"
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.18}
                    onDragEnd={onSwipeRecommend}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                  >
                    <HeroPick
                      item={hero}
                      busy={feedback.isPending}
                      onOpen={() => setViewingId(hero.merchant.id)}
                      onFeedback={(action) => handleFeedback(hero, action)}
                    />
                  </motion.div>
                </AnimatePresence>
              ) : totalMerchants === 0 ? (
                <div className="py-4">
                  <p className="text-headline">还没有收录商家</p>
                  <p className="mt-1 text-callout text-fg-muted">
                    {campusId === 'hemc'
                      ? '一键导入广工大学城一饭至四饭及南亭村常见店，或手动添一家你的私藏小店'
                      : '添几家常去的食堂档口或周边小店，推荐就会立即可用'}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {campusId === 'hemc' && (
                      <Button loading={seedHemc.isPending} onClick={handleSeedHemc}>
                        一键导入大学城默认商家库
                      </Button>
                    )}
                    <Button variant={campusId === 'hemc' ? 'ghost' : 'primary'} onClick={openCreate}>
                      手动录入第一家店
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="py-4">
                  <p className="text-callout text-fg-muted">
                    {excludeByMeal[meal].length > 0 ? '本轮候选都看过了' : '当前偏好、忌口或时段下暂无合适商家'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {excludeByMeal[meal].length > 0 && (
                      <Button variant="ghost" className="h-10 px-4 text-callout" onClick={resetExcluded}>
                        重新看一遍
                      </Button>
                    )}
                    <Button variant="ghost" className="h-10 px-4 text-callout" onClick={() => setPrefOpen(true)}>
                      调整偏好
                    </Button>
                    <Button className="h-10 px-4 text-callout" onClick={openCreate}>
                      补充新店
                    </Button>
                  </div>
                </div>
              )}

              {totalMerchants > 0 && totalMerchants < 10 && (
                <p className="text-caption text-fg-muted">
                  已收录 <span className="num font-semibold text-fg">{totalMerchants}</span> 家店，满 10 家推荐会更丰富 ·{' '}
                  <button type="button" className="font-medium text-accent hover:opacity-80" onClick={openCreate}>
                    补充一家
                  </button>
                </p>
              )}

              {recentMeals && <div className="hidden pt-2 xl:block">{recentMeals}</div>}
            </div>

            <div className="space-y-7 xl:col-span-5">
              {alternatives.length > 0 && (
                <Section title="备选" meta={alternatives.length}>
                  <ul className={ROW_LIST}>
                    {alternatives.map((item) => (
                      <AltRow key={item.merchant.id} item={item} onPick={() => setHeroId(item.merchant.id)} />
                    ))}
                  </ul>
                </Section>
              )}

              <MoodCard moodLog={moodQuery.data} />

              {recentMeals && <div className="xl:hidden">{recentMeals}</div>}
            </div>
          </div>
        ) : view === 'ranking' ? (
          <RankingContent onGoCreate={openCreate} />
        ) : (
          <div className="space-y-4">
            <label className="field flex h-11 items-center gap-2 py-0 xl:max-w-sm">
              <SearchIcon size={17} className="shrink-0 text-fg-muted" />
              <input
                className="h-full min-w-0 flex-1 bg-transparent text-body placeholder:text-fg-subtle focus:outline-none"
                placeholder="搜店名、地点或标签"
                aria-label="搜索商家"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>

            <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5 xl:mx-0 xl:px-0">
              <Segmented
                label="商家分类"
                layoutId="food-cat-seg"
                value={filterCat ?? 'all'}
                onChange={(c) => setFilterCat(c === 'all' ? undefined : c)}
                items={[
                  { id: 'all' as const, label: '全部' },
                  ...MERCHANT_CATEGORIES.map((c) => ({ id: c, label: MERCHANT_CATEGORY_LABELS[c] })),
                ]}
              />
            </div>

            <Section title="本校区商家" meta={merchantsQuery.data?.length}>
              {merchantsQuery.isPending && !merchantsQuery.data ? (
                <div className="space-y-2">
                  <SkeletonBlock className="h-14" />
                  <SkeletonBlock className="h-14" />
                </div>
              ) : (merchantsQuery.data?.length ?? 0) === 0 ? (
                <div className="py-6">
                  <p className="text-callout text-fg-muted">没有匹配的商家</p>
                  <Button variant="ghost" className="mt-3 h-10 px-4 text-callout" onClick={openCreate}>
                    <PlusIcon size={16} />
                    添一家新店
                  </Button>
                </div>
              ) : (
                <ul className={`${ROW_LIST} xl:max-w-3xl`}>
                  {merchantsQuery.data?.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setViewingId(m.id)}
                        className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left transition-opacity hover:opacity-80"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body font-medium">{m.name}</span>
                          <span className="block truncate text-caption text-fg-muted">
                            {MERCHANT_CATEGORY_LABELS[m.category]} · {m.locationText}
                            {m.walkMinutes != null && <span className="num"> · {m.walkMinutes} 分钟</span>}
                          </span>
                          {m.tags.length > 0 && (
                            <span className="block truncate text-caption text-fg-subtle">{m.tags.slice(0, 3).join(' · ')}</span>
                          )}
                        </span>
                        <span className="num shrink-0 text-right">
                          <span className="block text-body font-semibold">¥{m.priceAvg}</span>
                          {m.ratingCount > 0 && (
                            <span className="block text-caption text-fg-muted">★ {m.ratingAvg.toFixed(1)}</span>
                          )}
                        </span>
                        <ChevronRightIcon size={15} className="shrink-0 text-fg-subtle" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        )}
      </ContentSheet>

      <PreferencesSheet open={prefOpen} onClose={() => setPrefOpen(false)} initial={prefQuery.data} />
      <MerchantEditorSheet
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        editing={editingMerchant}
        onPickSimilar={(id) => {
          setEditorOpen(false);
          setViewingId(id);
        }}
      />
      <MerchantDetailSheet merchant={viewingMerchant} onClose={() => setViewingId(null)} onEdit={openEdit} />
    </>
  );
}

/** 主推：一家店做主角。点店名看详情；「就吃这个」是这一屏唯一的主按钮；左滑换一批 */
function HeroPick({
  item,
  busy,
  onOpen,
  onFeedback,
}: {
  item: MealRecommendation;
  busy: boolean;
  onOpen: () => void;
  onFeedback: (action: 'accepted' | 'skipped' | 'disliked') => void;
}) {
  const { merchant } = item;
  const hits = merchant.tags.filter((t) => item.matchedTags.includes(t));
  const others = merchant.tags.filter((t) => !item.matchedTags.includes(t));
  const tags = [...hits, ...others].slice(0, 4);
  return (
    <div className="rounded-[22px] bg-group p-5">
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label={`查看 ${merchant.name}`}>
        <span className="block text-label text-fg-muted">
          {MERCHANT_CATEGORY_LABELS[merchant.category]} · {merchant.locationText}
          {merchant.walkMinutes != null && <span className="num"> · 步行 {merchant.walkMinutes} 分钟</span>}
        </span>
        <span className="mt-2 flex items-start justify-between gap-4">
          <span className="line-clamp-2 text-title">{merchant.name}</span>
          <span className="num shrink-0 text-[28px] font-[300] leading-[30px] tracking-[-0.03em]">
            <span className="text-headline">¥</span>
            {merchant.priceAvg}
          </span>
        </span>
        {item.reason && <span className="mt-2 line-clamp-2 block text-callout text-fg/80">{item.reason}</span>}
        {tags.length > 0 && (
          <span className="mt-2.5 block truncate text-caption text-fg-muted">
            {tags.map((t, i) => (
              <span key={t}>
                {i > 0 && ' · '}
                <span className={hits.includes(t) ? 'font-semibold text-fg' : ''}>{t}</span>
              </span>
            ))}
          </span>
        )}
      </button>

      <div className="mt-5 flex gap-2">
        <Button className="flex-1" disabled={busy} onClick={() => onFeedback('accepted')}>
          就吃这个
        </Button>
        <Button variant="ghost" className="px-4" disabled={busy} onClick={() => onFeedback('skipped')}>
          换一个
        </Button>
        <Button variant="ghost" className="px-4 text-fg-muted" disabled={busy} onClick={() => onFeedback('disliked')}>
          不想吃
        </Button>
      </div>
    </div>
  );
}

/** 备选的一行：点一下换上去当主推 */
function AltRow({ item, onPick }: { item: MealRecommendation; onPick: () => void }) {
  const { merchant } = item;
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-label={`换成 ${merchant.name}`}
        className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left transition-opacity hover:opacity-80"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium">{merchant.name}</span>
          <span className="block truncate text-caption text-fg-muted">{item.reason || merchant.locationText}</span>
        </span>
        <span className="num shrink-0 text-body font-semibold">¥{merchant.priceAvg}</span>
        <ChevronRightIcon size={15} className="shrink-0 text-fg-subtle" />
      </button>
    </li>
  );
}
