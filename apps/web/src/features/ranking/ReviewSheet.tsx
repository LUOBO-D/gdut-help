import { REVIEW_DIMENSIONS, reviewInputSchema, type Review } from '@gduthelp/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { Sheet } from '../../components/Sheet';
import { ApiError } from '../../lib/api';
import { toast } from '../../lib/toast-store';
import { useDeleteReview, useUpsertReview } from './mutations';

interface ReviewSheetProps {
  open: boolean;
  onClose: () => void;
  merchantId: string;
  merchantName: string;
  existing: Review | null;
}

export function ReviewSheet(props: ReviewSheetProps) {
  if (!props.open) return <Sheet open={false} onClose={props.onClose} title="写评价">{null}</Sheet>;
  return <ReviewSheetInner key={props.existing?.id ?? `new-${props.merchantId}`} {...props} />;
}

function ReviewSheetInner({ open, onClose, merchantId, merchantName, existing }: ReviewSheetProps) {
  const save = useUpsertReview(merchantId);
  const remove = useDeleteReview(merchantId);

  const [scoreOverall, setScoreOverall] = useState(existing?.scoreOverall ?? 5);
  const [scores, setScores] = useState({
    scoreTaste: existing?.scoreTaste ?? 5,
    scoreValue: existing?.scoreValue ?? 4,
    scoreEnv: existing?.scoreEnv ?? 4,
    scoreSpeed: existing?.scoreSpeed ?? 4,
  });
  const [content, setContent] = useState(existing?.content ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    const parsed = reviewInputSchema.safeParse({ scoreOverall, ...scores, content });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '请检查评分内容');
    save.mutate(parsed.data, {
      onSuccess: () => {
        toast.success(existing ? '已更新你的评价' : '感谢分享评价');
        onClose();
      },
      onError: (err) => setError(err instanceof ApiError ? err.message : '提交失败'),
    });
  };

  const handleDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    remove.mutate(undefined, {
      onSuccess: () => {
        toast.info('已删除你的评价');
        onClose();
      },
      onError: (err) => setError(err instanceof ApiError ? err.message : '删除失败'),
    });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={existing ? `修改评价 · ${merchantName}` : `评价 · ${merchantName}`}
      footer={
        <div className="space-y-2">
          {error && <p className="text-caption text-danger">{error}</p>}
          <div className="flex gap-2">
            {existing && (
              <Button variant="ghost" className="shrink-0 text-danger" loading={remove.isPending} onClick={handleDelete}>
                {confirmDelete ? '再点一次确认' : '删除评价'}
              </Button>
            )}
            <Button className="flex-1" loading={save.isPending} onClick={submit}>
              {existing ? '更新评价' : '发布评价'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <div className="flex items-baseline justify-between">
            <span className="text-callout text-fg-muted">综合评分</span>
            <span className="num text-title">
              {scoreOverall}.0<span className="ml-0.5 text-callout font-medium text-fg-muted">分</span>
            </span>
          </div>
          <ScoreScale value={scoreOverall} onChange={setScoreOverall} label="综合评分" big />
        </div>

        <div className="space-y-2.5">
          <p className="text-caption text-fg-muted">四维细项（独立统计，不影响你给的综合总分）</p>
          {REVIEW_DIMENSIONS.map(({ key, label }) => (
            <div key={key} className="flex items-center gap-3">
              <span className="w-14 shrink-0 text-callout">{label}</span>
              <ScoreScale
                value={scores[key]}
                onChange={(n) => setScores((prev) => ({ ...prev, [key]: n }))}
                label={label}
              />
            </div>
          ))}
        </div>

        <Field label="短评（选填，最多 500 字）">
          <textarea
            className="field min-h-24 resize-y text-body"
            maxLength={500}
            placeholder="推荐哪道菜？排队久吗？避雷点是什么？"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </Field>
      </div>
    </Sheet>
  );
}

/** 1–5 分的分段刻度：选中的那一格墨色，低于它的字深一级，高于它的字弱一级 */
function ScoreScale({
  value,
  onChange,
  label,
  big = false,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  big?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex flex-1 gap-1 ${big ? 'mt-2.5' : ''}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === value}
          aria-label={`${n} 分`}
          onClick={() => onChange(n)}
          className={`num flex-1 rounded-[10px] font-semibold transition-colors ${big ? 'h-11 text-body' : 'h-8 text-caption'} ${
            n === value
              ? 'bg-fg text-fg-inverse'
              : n < value
                ? 'bg-group text-fg'
                : 'bg-group text-fg-subtle hover:text-fg'
          }`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}