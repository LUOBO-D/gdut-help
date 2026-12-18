import {
  diffGradeSync,
  parseGradeImport,
  type CourseGrade,
  type GradeSyncResult,
} from '@gduthelp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ChangeEvent } from 'react';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/Sheet';
import { api, ApiError } from '../../lib/api';
import { keys } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { Notice } from './score-ui';

export function GradeImportSheet({
  open,
  onClose,
  existingGrades,
}: {
  open: boolean;
  onClose: () => void;
  existingGrades: CourseGrade[];
}) {
  return (
    <Sheet open={open} onClose={onClose} title="粘贴导入教务成绩">
      {open && <GradeImportForm existingGrades={existingGrades} onDone={onClose} />}
    </Sheet>
  );
}

function GradeImportForm({ existingGrades, onDone }: { existingGrades: CourseGrade[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');

  const parsed = useMemo(() => (text.trim() ? parseGradeImport(text) : null), [text]);
  const diff = useMemo(
    () => (parsed && parsed.grades.length > 0 ? diffGradeSync(existingGrades, parsed.grades) : null),
    [parsed, existingGrades],
  );

  const submit = useMutation({
    mutationFn: () =>
      api<GradeSyncResult>('/grades/sync', {
        method: 'POST',
        body: { grades: parsed!.grades, removeMissing: false },
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: keys.grades });
      toast.success(`已同步 ${res.total} 门成绩（新增 ${res.added}，更新 ${res.changed}）`);
      onDone();
    },
  });

  const readFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setText(await file.text());
    submit.reset();
  };

  const nothingToDo = diff !== null && diff.added.length === 0 && diff.changed.length === 0;

  return (
    <div className="space-y-4 pb-2">
      <p className="text-callout text-fg-muted">
        在电脑上打开教务系统「课程成绩查询」，全选复制表格粘贴到下方；也可以粘贴{' '}
        <code className="num text-caption text-fg">xskccjxx!getDataList.action</code> 返回的 JSON。安卓 App 可直连自动更新，不用粘贴。
      </p>

      <textarea
        className="field min-h-32 resize-y py-3 text-caption"
        placeholder="粘贴成绩表格（TSV / HTML）或教务 JSON…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          submit.reset();
        }}
      />

      <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-group px-4 text-caption font-medium transition-colors hover:bg-[var(--group-bg-hover)] focus-within:ring-2 focus-within:ring-accent">
        <span>选择 JSON / 表格文件</span>
        <input type="file" accept=".json,.txt,.html,.tsv" className="sr-only" onChange={readFile} />
      </label>

      {parsed && (
        <div className="space-y-2">
          {parsed.warnings.map((w) => (
            <Notice key={w}>{w}</Notice>
          ))}
          {diff && (
            <p className="border-t border-hairline pt-3 text-callout text-fg-muted">
              解析到 <strong className="num font-semibold text-fg">{parsed.grades.length}</strong> 门：新增{' '}
              <strong className="num font-semibold text-fg">{diff.added.length}</strong>，更新{' '}
              <strong className="num font-semibold text-fg">{diff.changed.length}</strong>，无变化{' '}
              <span className="num">{diff.unchanged}</span>。
            </p>
          )}
        </div>
      )}

      {submit.error && (
        <p className="text-callout text-danger">{submit.error instanceof ApiError ? submit.error.message : '导入失败'}</p>
      )}

      <Button
        className="w-full"
        disabled={!diff || nothingToDo}
        loading={submit.isPending}
        onClick={() => submit.mutate()}
      >
        {nothingToDo ? '成绩没有变化' : '确认同步成绩'}
      </Button>
    </div>
  );
}
