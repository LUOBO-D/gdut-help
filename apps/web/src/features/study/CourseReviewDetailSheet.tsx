import {
  CAMPUSES,
  COURSE_ATTENDANCE_LABELS,
  COURSE_ATTENDANCE_LEVELS,
  COURSE_EXAM_FORMAT_LABELS,
  COURSE_EXAM_FORMATS,
  SHARED_COURSE_CATEGORY_LABELS,
  type CourseReviewItem,
  type SharedCourse,
} from '@gduthelp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/Sheet';
import { CardSkeleton } from '../../components/Skeleton';
import { api, ApiError } from '../../lib/api';
import { keys, useSharedCourseDetail } from '../../lib/queries';
import { toast } from '../../lib/toast-store';

interface CourseReviewDetailSheetProps {
  courseId: string | null;
  onClose: () => void;
  onWriteReview: (course: SharedCourse, myReview: CourseReviewItem | null) => void;
}

export function CourseReviewDetailSheet({ courseId, onClose, onWriteReview }: CourseReviewDetailSheetProps) {
  const qc = useQueryClient();
  const detailQuery = useSharedCourseDetail(courseId);
  const data = detailQuery.data;

  const likeMutation = useMutation({
    mutationFn: (reviewId: string) =>
      api<{ liked: boolean; likeCount: number }>(`/course-reviews/reviews/${reviewId}/like`, { method: 'POST' }),
    onSuccess: async () => {
      if (courseId) await qc.invalidateQueries({ queryKey: keys.sharedCourseDetail(courseId) });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : '操作失败'),
  });

  const deleteMyMutation = useMutation({
    mutationFn: () => api(`/course-reviews/courses/${courseId}/review`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.sharedCoursesPrefix });
      if (courseId) await qc.invalidateQueries({ queryKey: keys.sharedCourseDetail(courseId) });
      toast.success('已删除你的评价');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : '删除失败'),
  });

  const campusName = data?.course
    ? (CAMPUSES.find((c) => c.id === data.course.campusId)?.name ?? data.course.campusId)
    : '';

  const totalAtt = data
    ? COURSE_ATTENDANCE_LEVELS.reduce((s, k) => s + data.attendanceStats[k], 0)
    : 0;

  return (
    <Sheet
      open={Boolean(courseId)}
      onClose={onClose}
      title={data ? `${data.course.courseName} · ${data.course.teacherName}` : '课程评价详情'}
    >
      {detailQuery.isPending && !data ? (
        <CardSkeleton rows={3} />
      ) : !data ? (
        <p className="py-6 text-center text-callout text-fg-muted">没找到这门课的评价信息</p>
      ) : (
        <div className="space-y-6 pb-2">
          {/* 课程概览与四维均分 */}
          <section>
            <p className="text-caption text-fg-muted">
              {SHARED_COURSE_CATEGORY_LABELS[data.course.category]} · {campusName}
              {data.course.credits ? <span className="num"> · {data.course.credits} 学分</span> : ''}
              {data.course.department ? ` · ${data.course.department}` : ''}
            </p>
            <div className="mt-2 flex items-end justify-between gap-3">
              <p className="flex items-end gap-3">
                <span className="num text-[52px] font-[250] leading-[52px] tracking-[-0.05em]">
                  {data.course.reviewCount > 0 ? data.course.ratingOverall.toFixed(1) : '—'}
                </span>
                <span className="pb-1 text-caption text-fg-muted">
                  综合推荐
                  <br />
                  <span className="num">{data.course.reviewCount}</span> 条同学评价
                </span>
              </p>
              <div className="flex shrink-0 gap-1.5 pb-0.5">
                {data.myReview && (
                  <Button
                    variant="ghost"
                    className="h-10 px-3.5 text-callout text-danger"
                    loading={deleteMyMutation.isPending}
                    onClick={() => deleteMyMutation.mutate()}
                  >
                    删评
                  </Button>
                )}
                <Button className="h-10 px-4 text-callout" onClick={() => onWriteReview(data.course, data.myReview)}>
                  {data.myReview ? '修改我的评价' : '我也要评'}
                </Button>
              </div>
            </div>

            {data.course.reviewCount > 0 && (
              <dl className="mt-4 grid grid-cols-3 border-y border-hairline py-3">
                <RatingStat label="给分友好" value={data.course.ratingGrading} />
                <RatingStat label="任务轻松" value={data.course.ratingWorkload} />
                <RatingStat label="授课质量" value={data.course.ratingQuality} />
              </dl>
            )}

            {/* 点名与考核方式共识 */}
            {totalAtt > 0 && (
              <div className="mt-3 space-y-1.5 text-caption text-fg-muted">
                <p>
                  <span className="mr-2 font-medium text-fg">点名</span>
                  {COURSE_ATTENDANCE_LEVELS.filter((k) => data.attendanceStats[k] > 0)
                    .map((k) => `${COURSE_ATTENDANCE_LABELS[k]} ${Math.round((data.attendanceStats[k] / totalAtt) * 100)}%`)
                    .join(' · ')}
                </p>
                <p>
                  <span className="mr-2 font-medium text-fg">考核</span>
                  {COURSE_EXAM_FORMATS.filter((k) => data.examFormatStats[k] > 0)
                    .map((k) => `${COURSE_EXAM_FORMAT_LABELS[k]} ${data.examFormatStats[k]}`)
                    .join(' · ')}
                </p>
              </div>
            )}
          </section>

          {/* 同学评价列表 */}
          <section>
            <h3 className="mb-1 flex items-center gap-2 text-label text-fg-muted">
              全部评价 <span className="num font-medium text-fg-subtle">{data.reviews.length}</span>
            </h3>
            {data.reviews.length === 0 ? (
              <p className="py-4 text-callout text-fg-muted">还没有评价，写第一条给大家参考吧。</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {data.reviews.map((rev) => (
                  <li key={rev.id} className="space-y-1.5 py-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="flex min-w-0 items-baseline gap-1.5 text-caption">
                        <span className="truncate font-semibold text-fg">{rev.authorNickname}</span>
                        {rev.isMine && <span className="shrink-0 font-semibold text-fg">· 我的</span>}
                        {rev.semesterTaken && <span className="truncate text-fg-muted">· {rev.semesterTaken}</span>}
                      </p>
                      <span className="num shrink-0 text-callout font-semibold">
                        {rev.scoreOverall}.0
                      </span>
                    </div>

                    <p className="num text-caption text-fg-muted">
                      给分 {rev.scoreGrading} · 轻松 {rev.scoreWorkload} · 讲课 {rev.scoreQuality} ·{' '}
                      <span className="text-fg">{COURSE_ATTENDANCE_LABELS[rev.attendance]}</span> ·{' '}
                      <span className="text-fg">{COURSE_EXAM_FORMAT_LABELS[rev.examFormat]}</span>
                    </p>

                    <p className="whitespace-pre-wrap text-body">{rev.content}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <p className="min-w-0 text-caption text-fg-subtle">{rev.tags.map((t) => `#${t}`).join(' ')}</p>
                      <button
                        type="button"
                        onClick={() => likeMutation.mutate(rev.id)}
                        aria-pressed={rev.likedByMe}
                        className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-caption transition-colors ${
                          rev.likedByMe ? 'bg-fg font-semibold text-fg-inverse' : 'bg-group text-fg-muted hover:text-fg'
                        }`}
                      >
                        <span>有用</span>
                        <span className="num">{rev.likeCount}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}

function RatingStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-micro text-fg-muted">{label}</dt>
      <dd className="num mt-0.5 text-headline">{value.toFixed(1)}</dd>
    </div>
  );
}
