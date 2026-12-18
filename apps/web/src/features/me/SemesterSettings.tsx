import { semesterInputSchema, type Semester, type SemesterInput } from '@gduthelp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { DateTimeField } from '../../components/DateTimeField';
import { Field } from '../../components/Field';
import { Sheet } from '../../components/Sheet';
import { api, ApiError } from '../../lib/api';
import { keys, useTimetable } from '../../lib/queries';
import { SettingsRow } from './settings-ui';

/** 管理员：设置当前学期。全校统一，用户不需要自己填开学日期。一行入口，点开是表单 */
export function SemesterSettings() {
  const current = useTimetable().data?.semester;
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingsRow
        title="学期设置"
        description="每学期开学前改一次，所有人的课表周次都按这里算"
        value={current?.name ?? '未设置'}
        onClick={() => setOpen(true)}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title="学期设置">
        <SemesterForm key={`${current?.id ?? 'none'}-${open}`} current={current ?? null} />
      </Sheet>
    </>
  );
}

function SemesterForm({ current }: { current: Semester | null }) {
  const qc = useQueryClient();
  const [name, setName] = useState(current?.name ?? '');
  const [startDate, setStartDate] = useState(current?.startDate ?? '');
  const [weeks, setWeeks] = useState(String(current?.totalWeeks ?? 20));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (input: SemesterInput) => api<Semester>('/admin/semesters/current', { method: 'PUT', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.timetable }),
    onError: (e) => setError(e instanceof ApiError ? e.message : '保存失败'),
  });

  const submit = () => {
    const input = { name, startDate, totalWeeks: Number(weeks) };
    const parsed = semesterInputSchema.safeParse(input);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '请检查填写的内容');
    setError(null);
    save.mutate(parsed.data);
  };

  return (
    <div className="space-y-4 pb-2">
      <Field label="学期名称">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="2026-2027 第一学期" maxLength={30} />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <div>
          <span className="mb-1.5 block text-callout text-fg-muted">第 1 周周一</span>
          <DateTimeField type="date" value={startDate} onChange={setStartDate} placeholder="选择日期" clearable={false} aria-label="第 1 周周一" />
        </div>
        <Field label="总周数">
          <input className="field num h-12" type="number" min={1} max={30} value={weeks} onChange={(e) => setWeeks(e.target.value)} />
        </Field>
      </div>
      {error && <p className="text-caption text-danger">{error}</p>}
      {save.isSuccess && !error && <p className="text-caption text-fg-muted">已保存</p>}
      <Button className="w-full" loading={save.isPending} onClick={submit}>
        保存学期
      </Button>
    </div>
  );
}
