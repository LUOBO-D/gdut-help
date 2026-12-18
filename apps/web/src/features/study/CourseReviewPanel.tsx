import {
  CAMPUSES,
  PE_SUBCATEGORIES,
  PUBLIC_ELECTIVE_SUBCATEGORIES,
  SHARED_COURSE_CATEGORY_LABELS,
  type CourseSortOption,
  type SharedCourseCategory,
} from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Button } from '../../components/Button';
import { Section } from '../../components/ContentSheet';
import { PlusIcon, SearchIcon, XIcon } from '../../components/icons';
import { CardSkeleton } from '../../components/Skeleton';
import { Segmented } from '../../components/TextTabs';
import { useSharedCourses } from '../../lib/queries';
import { stagger } from '../../motion/presets';
import { InkChip, TextAction } from '../scores/score-ui';
import { CourseReviewDetailSheet } from './CourseReviewDetailSheet';
import { CourseReviewEditorSheet, type CourseReviewDraft } from './CourseReviewEditorSheet';
import { CourseSelectionBanner } from './CourseSelectionBanner';
import { ElectiveCatalogSyncSheet } from './ElectiveCatalogSyncSheet';

const SORT_ITEMS: { id: CourseSortOption; label: string }[] = [
  { id: 'bayes', label: '口碑综合' },
  { id: 'grading', label: '给分最香' },
  { id: 'workload', label: '最轻松' },
  { id: 'reviews', label: '评价最多' },
  { id: 'latest', label: '最新更新' },
];

const QUICK_FILTER_TAGS = ['给分高', '不点名', '水课推荐', '捞人', '干货满满', '作业少'] as const;

type CategoryTab = 'all' | SharedCourseCategory;
const CATEGORY_TABS = [
  { id: 'all', label: '全部选修' },
  { id: 'general_elective', label: '公共选修' },
  { id: 'pe', label: '体育选课' },
] as const satisfies readonly { id: CategoryTab; label: string }[];

/**
 * 广工选课评价全校共享库（位于「学业 → 选课」）：
 * 只收「公共选修课」和「体育选课」两类，内置基础目录，支持教务同步和表格批量导入；分页加载。
 * 由 TimetablePage 放进它的 ContentSheet，这里只输出分区，不自带内容页或外层卡片。
 */
export function CourseReviewPanel() {
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState<SharedCourseCategory | undefined>(undefined);
  const [subCategory, setSubCategory] = useState<string | undefined>(undefined);
  const [tag, setTag] = useState<string | undefined>(undefined);
  const [sort, setSort] = useState<CourseSortOption>('bayes');
  const [onlyReviewed, setOnlyReviewed] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 30;

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<CourseReviewDraft | null>(null);
  const [catalogSyncOpen, setCatalogSyncOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFilterCount =
    (subCategory ? 1 : 0) + (tag ? 1 : 0) + (onlyReviewed ? 1 : 0) + (sort !== 'bayes' ? 1 : 0);

  const coursesQuery = useSharedCourses({
    q: keyword.trim() || undefined,
    category,
    subCategory,
    tag,
    sort,
    onlyReviewed,
    page,
    pageSize,
  });

  const items = coursesQuery.data?.items ?? [];
  const total = coursesQuery.data?.total ?? 0;
  const hasMore = coursesQuery.data?.hasMore ?? false;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const subChips =
    category === 'general_elective'
      ? PUBLIC_ELECTIVE_SUBCATEGORIES
      : category === 'pe'
        ? PE_SUBCATEGORIES
        : null;

  const selectCategory = (next: SharedCourseCategory | undefined) => {
    setCategory(next);
    setSubCategory(undefined);
    setPage(1);
  };

  const resetFilters = () => {
    setSubCategory(undefined);
    setTag(undefined);
    setOnlyReviewed(false);
    setSort('bayes');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* 选课时间提醒 */}
      <CourseSelectionBanner />

      {/* 分类 + 搜索 + 筛选 + 写评价 */}
      <div className="space-y-3">
        <Segmented
          items={CATEGORY_TABS}
          value={category ?? 'all'}
          onChange={(v) => selectCategory(v === 'all' ? undefined : v)}
          layoutId="elective-cat-seg"
          label="选修课分类"
          stretch
          className="xl:max-w-md"
        />

        <div className="flex items-center gap-2">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-group px-3.5 focus-within:ring-2 focus-within:ring-accent/50">
            <SearchIcon size={16} className="shrink-0 text-fg-muted" />
            <input
              type="search"
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                setPage(1);
              }}
              placeholder={category === 'pe' ? '搜体育项目或老师' : '搜课名、老师或课号'}
              aria-label="搜索选修课"
              className="w-full min-w-0 bg-transparent text-callout outline-none placeholder:text-fg-subtle"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => {
                  setKeyword('');
                  setPage(1);
                }}
                aria-label="清空搜索"
                className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-fg-muted hover:text-fg"
              >
                <XIcon size={15} />
              </button>
            )}
          </label>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className={`flex h-11 shrink-0 items-center gap-1.5 rounded-2xl px-3.5 text-callout transition-colors ${
              filtersOpen ? 'bg-fg font-semibold text-fg-inverse' : 'bg-group text-fg-muted hover:text-fg'
            }`}
          >
            <span>筛选</span>
            {activeFilterCount > 0 && <span className="num text-caption font-semibold">{activeFilterCount}</span>}
          </button>

          <Button className="h-11 shrink-0 gap-1 px-4 text-callout" onClick={() => setEditorDraft({})}>
            <PlusIcon size={16} />
            写评价
          </Button>
        </div>

        {/* 展开的筛选 */}
        {filtersOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="space-y-3.5 border-y border-hairline py-4"
          >
            {subChips && (
              <FilterRow label="课程模块">
                <InkChip
                  active={!subCategory}
                  onClick={() => {
                    setSubCategory(undefined);
                    setPage(1);
                  }}
                >
                  全部模块
                </InkChip>
                {subChips.map((sub) => (
                  <InkChip
                    key={sub}
                    active={subCategory === sub}
                    onClick={() => {
                      setSubCategory(subCategory === sub ? undefined : sub);
                      setPage(1);
                    }}
                  >
                    {sub}
                  </InkChip>
                ))}
              </FilterRow>
            )}

            <FilterRow label="排序">
              {SORT_ITEMS.map((item) => (
                <InkChip
                  key={item.id}
                  active={sort === item.id}
                  onClick={() => {
                    setSort(item.id);
                    setPage(1);
                  }}
                >
                  {item.label}
                </InkChip>
              ))}
              <InkChip
                active={onlyReviewed}
                onClick={() => {
                  setOnlyReviewed((v) => !v);
                  setPage(1);
                }}
              >
                仅看有评价
              </InkChip>
            </FilterRow>

            <FilterRow label="口碑标签">
              {QUICK_FILTER_TAGS.map((t) => {
                const active = tag === t;
                return (
                  <InkChip
                    key={t}
                    active={active}
                    onClick={() => {
                      setTag(active ? undefined : t);
                      setPage(1);
                    }}
                  >
                    #{t}
                  </InkChip>
                );
              })}
            </FilterRow>
          </motion.div>
        )}
      </div>

      {/* 课程列表 */}
      <Section
        title="课程评价"
        meta={
          <>
            {total} 门
            {activeFilterCount > 0 && (
              <button type="button" onClick={resetFilters} className="ml-2 font-medium text-accent hover:opacity-80">
                清空筛选
              </button>
            )}
          </>
        }
        action={<TextAction onClick={() => setCatalogSyncOpen(true)} className="px-1.5">同步 / 导入目录</TextAction>}
      >
        {coursesQuery.isPending && items.length === 0 ? (
          <CardSkeleton rows={4} />
        ) : items.length === 0 ? (
          <div className="py-2">
            <p className="text-headline">没有找到匹配的选修课</p>
            <p className="mt-1 max-w-md text-callout text-fg-muted">
              可以直接写一条新课程评价，或者把本学期教务的全校公选课目录同步进来。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button className="h-11 px-5 text-callout" onClick={() => setEditorDraft({})}>
                写课程评价
              </Button>
              <Button variant="ghost" className="h-11 px-5 text-callout" onClick={() => setCatalogSyncOpen(true)}>
                同步 / 导入公选目录
              </Button>
            </div>
          </div>
        ) : (
          <>
            <motion.ul
              variants={stagger.container}
              initial="hidden"
              animate="show"
              className="grid grid-cols-1 xl:grid-cols-2 xl:gap-x-10"
            >
              {items.map((course) => {
                const campusLabel = CAMPUSES.find((c) => c.id === course.campusId)?.name ?? course.campusId;
                const hasReviews = course.reviewCount > 0;
                return (
                  <motion.li
                    key={course.id}
                    variants={stagger.item}
                    className="border-b border-hairline last:border-b-0 xl:[&:nth-last-child(2):nth-child(odd)]:border-b-0"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCourseId(course.id)}
                      className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-4 rounded-xl px-2 py-3.5 text-left transition-colors active:bg-group"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-headline">{course.courseName}</p>
                        <p className="mt-0.5 truncate text-caption text-fg-muted">
                          <span className="font-medium text-fg">{course.teacherName}</span>
                          {' · '}
                          {SHARED_COURSE_CATEGORY_LABELS[course.category]}
                          {course.subCategory ? ` · ${course.subCategory}` : ''}
                          {course.credits ? (
                            <>
                              {' · '}
                              <span className="num">{course.credits} 学分</span>
                            </>
                          ) : null}
                          {` · ${campusLabel}`}
                        </p>
                        {hasReviews ? (
                          <p className="num mt-1.5 text-caption text-fg-muted">
                            给分 <span className="text-fg">{course.ratingGrading.toFixed(1)}</span>
                            <span className="mx-1.5 text-fg-subtle">·</span>
                            轻松 <span className="text-fg">{course.ratingWorkload.toFixed(1)}</span>
                            <span className="mx-1.5 text-fg-subtle">·</span>
                            讲课 <span className="text-fg">{course.ratingQuality.toFixed(1)}</span>
                          </p>
                        ) : null}
                        {hasReviews && course.topTags.length > 0 ? (
                          <p className="mt-0.5 truncate text-caption text-fg-subtle">
                            {course.topTags.map((t) => `#${t}`).join(' ')}
                          </p>
                        ) : null}
                        {!hasReviews && <p className="mt-1.5 text-caption text-fg-subtle">还没有评价，点开写第一条</p>}
                      </div>

                      <div className="w-14 shrink-0 pt-0.5 text-right">
                        {hasReviews ? (
                          <>
                            <p className="num text-[28px] font-[350] leading-8 tracking-[-0.03em]">
                              {course.ratingOverall.toFixed(1)}
                            </p>
                            <p className="num text-micro text-fg-muted">{course.reviewCount} 条</p>
                          </>
                        ) : (
                          <p className="pt-1 text-caption text-fg-subtle">待首评</p>
                        )}
                      </div>
                    </button>
                  </motion.li>
                );
              })}
            </motion.ul>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-3">
                <Button
                  variant="ghost"
                  className="h-10 px-4 text-callout"
                  disabled={page <= 1 || coursesQuery.isFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </Button>
                <span className="num text-caption text-fg-muted">
                  第 {page} / {totalPages} 页 · 共 {total} 门
                </span>
                <Button
                  variant="ghost"
                  className="h-10 px-4 text-callout"
                  disabled={!hasMore || coursesQuery.isFetching}
                  onClick={() => setPage((p) => p + 1)}
                >
                  下一页
                </Button>
              </div>
            )}
          </>
        )}
      </Section>

      <CourseReviewDetailSheet
        courseId={selectedCourseId}
        onClose={() => setSelectedCourseId(null)}
        onWriteReview={(course, myReview) => {
          setSelectedCourseId(null);
          setEditorDraft({ course, myReview });
        }}
      />

      <CourseReviewEditorSheet
        draft={editorDraft}
        onClose={() => setEditorDraft(null)}
        onSaved={(courseId) => setSelectedCourseId(courseId)}
      />

      <ElectiveCatalogSyncSheet open={catalogSyncOpen} onClose={() => setCatalogSyncOpen(false)} />
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-label text-fg-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
