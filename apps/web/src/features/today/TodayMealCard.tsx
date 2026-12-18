import { MEAL_LABELS, MERCHANT_CATEGORY_LABELS, defaultMealForHour } from '@gduthelp/shared';
import { Link } from 'react-router';
import { Section, SectionLink } from '../../components/ContentSheet';
import { SkeletonBlock } from '../../components/Skeleton';
import { useMealRecommendations } from '../../lib/queries';
import { useNow } from '../../lib/use-now';

/** 「今天」里的餐食推荐：一家主推 + 两家备选，整块点进「吃什么」 */
export function TodayMealCard({ mealPriority = false }: { mealPriority?: boolean }) {
  const now = useNow(60_000);
  const meal = defaultMealForHour(now.getHours());
  const rec = useMealRecommendations(meal);
  const top = rec.data?.items[0];
  const rest = rec.data?.items.slice(1, 3) ?? [];

  return (
    <Section
      title={`${MEAL_LABELS[meal]}推荐`}
      meta={mealPriority ? <span className="text-accent">饭点</span> : null}
      action={<SectionLink to="/food">换一换</SectionLink>}
    >
      {rec.isPending && !rec.data ? (
        <SkeletonBlock className="h-24 w-full rounded-[20px]" />
      ) : top ? (
        <Link
          to="/food"
          className="block rounded-[20px] bg-group px-4 py-3.5 transition-colors hover:bg-[var(--group-bg-hover)]"
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate text-headline">{top.merchant.name}</span>
            <span className="num shrink-0 text-headline">¥{top.merchant.priceAvg}</span>
          </span>
          <span className="mt-0.5 block truncate text-caption text-fg-muted">
            {MERCHANT_CATEGORY_LABELS[top.merchant.category]} · {top.merchant.locationText}
            {top.merchant.walkMinutes != null && ` · 步行 ${top.merchant.walkMinutes} 分钟`}
          </span>
          {top.reason && <span className="mt-2 line-clamp-2 block text-caption text-fg/80">{top.reason}</span>}
          {rest.length > 0 && (
            <span className="mt-3 block truncate border-t border-hairline pt-2.5 text-caption text-fg-muted">
              备选 {rest.map((r) => `${r.merchant.name} ¥${r.merchant.priceAvg}`).join(' · ')}
            </span>
          )}
        </Link>
      ) : (
        <Link to="/food" className="block py-2 text-callout text-fg-muted transition-colors hover:text-fg">
          还没有收录商家。去「吃什么」添几家常去的档口 →
        </Link>
      )}
    </Section>
  );
}
