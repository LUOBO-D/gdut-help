import {
  computeSmartReminders,
  formatWhen,
  MAX_REMINDERS,
  PRIORITY_LABEL,
  reminderFireAt,
  TODO_REPEAT_LABELS,
  TODO_REPEATS,
  todoInputSchema,
  type ReminderInput,
  type Todo,
  type TodoInput,
  type TodoRepeat,
} from '@gduthelp/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST } from '../../components/ContentSheet';
import { DateTimeField } from '../../components/DateTimeField';
import { Field } from '../../components/Field';
import { BellIcon, XIcon } from '../../components/icons';
import { Sheet } from '../../components/Sheet';
import { Segmented } from '../../components/TextTabs';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { useTimetable } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';
import { at, fromLocalInput, toLocalInput } from './datetime';
import { QuietChip } from '../food/ui';
import { useDeleteTodo, useSaveTodo } from './mutations';

/** 与 components/Field 的标签同一级 */
const LABEL = 'mb-1.5 text-callout text-fg-muted';

const OFFSETS = [
  { minutes: 0, label: '截止时' },
  { minutes: 15, label: '提前 15 分钟' },
  { minutes: 60, label: '提前 1 小时' },
  { minutes: 24 * 60, label: '提前 1 天' },
];

const DUE_PRESETS = [
  { label: '今晚 23:59', value: () => at(0, 23, 59) },
  { label: '明天 08:00', value: () => at(1, 8) },
  { label: '明晚 23:59', value: () => at(1, 23, 59) },
];

export function TodoEditor({ todo, open, onClose }: { todo: Todo | null; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={todo ? '编辑待办' : '新建待办'}>
      {open && <TodoForm key={todo?.id ?? 'new'} todo={todo} onDone={onClose} />}
    </Sheet>
  );
}

function TodoForm({ todo, onDone }: { todo: Todo | null; onDone: () => void }) {
  const save = useSaveTodo();
  const remove = useDeleteTodo();
  const timetable = useTimetable().data;
  const campusId = useAuth((s) => s.user?.campusId);
  const [title, setTitle] = useState(todo?.title ?? '');
  const [note, setNote] = useState(todo?.note ?? '');
  const [due, setDue] = useState(toLocalInput(todo?.dueAt));
  const [priority, setPriority] = useState(todo?.priority ?? 3);
  const [repeat, setRepeat] = useState<TodoRepeat>(todo?.repeat ?? 'none');
  const pending = todo?.reminders.filter((r) => r.status !== 'cancelled') ?? [];
  const [offsets, setOffsets] = useState<number[]>(
    todo ? pending.filter((r) => r.offsetMinutes !== null).map((r) => r.offsetMinutes!) : [0],
  );
  const [customs, setCustoms] = useState<string[]>(pending.filter((r) => r.offsetMinutes === null).map((r) => toLocalInput(r.fireAt)));
  const [customDraft, setCustomDraft] = useState('');
  const [smartHint, setSmartHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const dueIso = fromLocalInput(due);
  const now = useNow(30_000);

  const applySmartReminders = () => {
    if (!dueIso) return;
    const plan = computeSmartReminders({ dueAt: dueIso, priority, timetable, campusId, now });
    if (!plan.reminders.length) {
      toast.info('截止时间已过，无法生成智能提醒');
      return;
    }
    setOffsets([]);
    setCustoms(plan.reminders.map((r) => toLocalInput(r.at)));
    const summary = plan.reminders.map((r) => r.reason).join('；');
    setSmartHint(plan.freeSlotHint ? `${summary} · ${plan.freeSlotHint}` : summary);
    toast.success(`已生成 ${plan.reminders.length} 条智能提醒`);
  };
  const reminders: ReminderInput[] = [
    ...(dueIso ? offsets.map((m) => ({ offsetMinutes: m })) : []),
    ...customs.map((c) => fromLocalInput(c)).filter((x): x is string => !!x).map((iso) => ({ at: iso })),
  ];
  const count = (dueIso ? offsets.length : 0) + customs.length;
  const sentTimes = new Set(todo?.reminders.filter((r) => r.status === 'sent').map((r) => r.fireAt));

  const submit = () => {
    const input: TodoInput = { title, note: note || null, dueAt: dueIso, priority, repeat, reminders };
    const parsed = todoInputSchema.safeParse(input);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '请检查填写的内容');
    setError(null);
    save.mutate({ id: todo?.id, input }, { onSuccess: onDone, onError: (e) => setError(e instanceof ApiError ? e.message : '保存失败') });
  };

  return (
    <div className="space-y-5 pb-2">
      <Field label="要做什么">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="如：交高数作业" autoFocus />
      </Field>

      <div>
        <p className={LABEL}>截止时间（可选）</p>
        <DateTimeField value={due} onChange={setDue} placeholder="不设截止" aria-label="截止时间" />
        <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
          {DUE_PRESETS.map((p) => {
            const v = toLocalInput(p.value());
            return (
              <QuietChip key={p.label} active={due === v} onClick={() => setDue(v)}>
                <span className="num">{p.label}</span>
              </QuietChip>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-3">
        <div>
          <p className={LABEL}>优先级</p>
          <Segmented
            stretch
            label="优先级"
            layoutId="todo-priority-seg"
            value={String(priority)}
            onChange={(v) => setPriority(Number(v))}
            items={[1, 2, 3, 4].map((p) => ({ id: String(p), label: PRIORITY_LABEL[p] }))}
          />
        </div>
        <div>
          <p className={LABEL}>重复</p>
          <Segmented
            stretch
            label="重复周期"
            layoutId="todo-repeat-seg"
            value={repeat}
            onChange={setRepeat}
            items={TODO_REPEATS.map((r) => ({ id: r, label: TODO_REPEAT_LABELS[r] }))}
          />
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-callout text-fg-muted">
            提醒 <span className="num text-fg-subtle">（最多 {MAX_REMINDERS} 个）</span>
          </p>
          {dueIso && (
            <button
              type="button"
              onClick={applySmartReminders}
              className="-mr-1.5 rounded-lg px-1.5 py-1 text-caption font-medium text-accent hover:opacity-80"
            >
              智能安排（避开上课和深夜）
            </button>
          )}
        </div>
        {!dueIso && <p className="mb-2 text-caption text-fg-subtle">设置截止时间后可选「提前提醒」</p>}
        {dueIso && (
          <div className="mb-2.5 space-y-2">
            {smartHint && <p className="text-caption text-fg-muted">{smartHint}</p>}
            <div className="flex flex-wrap gap-1.5">
              {OFFSETS.map((o) => {
                const active = offsets.includes(o.minutes);
                const fire = reminderFireAt({ offsetMinutes: o.minutes }, dueIso)!;
                const past = fire < now && !sentTimes.has(fire.toISOString());
                return (
                  <QuietChip
                    key={o.minutes}
                    active={active}
                    onClick={() => setOffsets(active ? offsets.filter((m) => m !== o.minutes) : count < MAX_REMINDERS ? [...offsets, o.minutes] : offsets)}
                    className={past ? 'opacity-50' : ''}
                  >
                    {o.label}
                    {past && active ? '（已过）' : ''}
                  </QuietChip>
                );
              })}
            </div>
          </div>
        )}
        {customs.length > 0 && (
          <ul className={`${ROW_LIST} mb-2`}>
            {customs.map((c, i) => (
              <li key={i} className="flex min-h-10 items-center gap-2">
                <BellIcon size={14} className="shrink-0 text-fg-muted" />
                <span className="num flex-1 text-callout">{formatWhen(new Date(c), now)}</span>
                <button
                  type="button"
                  aria-label="删除这个提醒"
                  className="grid size-8 place-items-center rounded-full text-fg-muted hover:bg-group hover:text-fg"
                  onClick={() => setCustoms(customs.filter((_, j) => j !== i))}
                >
                  <XIcon size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {count < MAX_REMINDERS && (
          <div className="flex gap-2">
            <DateTimeField
              className="min-w-0 flex-1"
              value={customDraft}
              onChange={setCustomDraft}
              placeholder="自定义提醒时间"
              aria-label="自定义提醒时间"
            />
            <Button
              variant="ghost"
              className="shrink-0 px-4 text-callout"
              disabled={!customDraft}
              onClick={() => {
                setCustoms([...customs, customDraft]);
                setCustomDraft('');
              }}
            >
              添加
            </Button>
          </div>
        )}
        <p className="mt-2 text-caption text-fg-subtle">到点会发站内通知，并按「我的 → 提醒与通知」发送浏览器推送和邮件。已经过去的时间不会再提醒。</p>
      </div>

      <Field label="备注（可选）">
        <textarea className="field min-h-20 resize-y" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>

      {/* 操作区贴在弹层底部：表单再长，「保存」也一直看得见 */}
      <div className="sticky bottom-0 -mx-5 -mb-5 border-t border-hairline bg-[var(--sheet-solid)] px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
        {error && <p className="mb-2 text-caption text-danger">{error}</p>}
        <div className="flex gap-3">
          {todo && (
            <Button
              variant="ghost"
              className="text-danger!"
              loading={remove.isPending}
              onClick={() => (confirmDelete ? remove.mutate(todo.id, { onSuccess: onDone }) : setConfirmDelete(true))}
            >
              {confirmDelete ? '确认删除' : '删除'}
            </Button>
          )}
          <Button className="flex-1" loading={save.isPending} onClick={submit}>
            保存
          </Button>
        </div>
      </div>
    </div>
  );
}