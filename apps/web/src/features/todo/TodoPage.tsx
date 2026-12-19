import {
  dayOffset,
  formatWhen,
  parseQuickTodo,
  PRIORITY_LABEL,
  TODO_REPEAT_LABELS,
  type ReminderInput,
  type Todo,
} from '@gduthelp/shared';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../components/Button';
import { ContentSheet, ROW_LIST, Section } from '../../components/ContentSheet';
import { BellIcon, PlusIcon } from '../../components/icons';
import { HeaderButton, PageHeader } from '../../components/PageHeader';
import { SkeletonBlock } from '../../components/Skeleton';
import { ApiError } from '../../lib/api';
import { useTodos } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';
import { spring } from '../../motion/presets';
import { useSaveTodo, useToggleTodo } from './mutations';
import { TodoCheck } from './TodoCheck';
import { TodoEditor } from './TodoEditor';

/** 优先级小圆点：紧急用危险色，重要用琥珀色，其余不画 */
const PRIORITY_DOT: Record<number, string> = { 1: 'bg-danger', 2: 'bg-amber-500' };

type GroupKey = 'overdue' | 'today' | 'tomorrow' | 'later' | 'none' | 'done';
const GROUPS: { key: GroupKey; label: string }[] = [
  { key: 'overdue', label: '已逾期' },
  { key: 'today', label: '今天' },
  { key: 'tomorrow', label: '明天' },
  { key: 'later', label: '以后' },
  { key: 'none', label: '没有截止时间' },
  { key: 'done', label: '最近完成' },
];

function groupOf(t: Todo, now: Date): GroupKey {
  if (t.completedAt) return 'done';
  if (!t.dueAt) return 'none';
  const due = new Date(t.dueAt);
  if (due < now) return 'overdue';
  const d = dayOffset(due, now);
  return d === 0 ? 'today' : d === 1 ? 'tomorrow' : 'later';
}

const WEEKDAY_ZH = '日一二三四五六';

/**
 * 快捷录入识别出「周五 18:00」这类说法时，补上是哪一天（「· 12月18日」），一眼确认是不是本周五。
 * 识别结果里已经有日期（「12/18」「12月18日」）就不再补。
 */
function quickDueDate(label: string | null, dueAt: string | null): string {
  if (!dueAt || !label || /\d+\s*[/月]\s*\d+/.test(label)) return '';
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return '';
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return /周|星期|礼拜/.test(label) ? `（${md}）` : `（${md} 周${WEEKDAY_ZH[d.getDay()]}）`;
}

export function TodoPage() {
  const { data: todos = [], isPending } = useTodos();
  const toggle = useToggleTodo();
  const save = useSaveTodo();
  const now = useNow(30_000);
  const [searchParams, setSearchParams] = useSearchParams();
  const quickInputRef = useRef<HTMLInputElement>(null);

  const [quickTitle, setQuickTitle] = useState('');
  const [disableQuickParse, setDisableQuickParse] = useState(false);
  const [showAllDone, setShowAllDone] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [open, setOpen] = useState(false);

  const parsedQuick = !disableQuickParse ? parseQuickTodo(quickTitle, now) : null;
  const hasQuickMeta = Boolean(parsedQuick && parsedQuick.label);

  // 支持从「今天」的「+」或电脑端快捷键 N 直接聚焦极速输入栏
  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    quickInputRef.current?.focus();
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const grouped = GROUPS.map((g) => ({
    ...g,
    items: todos
      .filter((t) => groupOf(t, now) === g.key)
      .sort((a, b) =>
        g.key === 'done'
          ? (b.completedAt ?? '').localeCompare(a.completedAt ?? '')
          : a.priority - b.priority || (a.dueAt ?? '').localeCompare(b.dueAt ?? ''),
      ),
  })).filter((g) => g.items.length);
  const openGroups = grouped.filter((g) => g.key !== 'done');
  const doneGroup = grouped.find((g) => g.key === 'done');
  const openCount = todos.filter((t) => !t.completedAt).length;
  const overdueCount = openGroups.find((g) => g.key === 'overdue')?.items.length ?? 0;

  const edit = (t: Todo | null) => {
    setEditing(t);
    setOpen(true);
  };

  const toggleTodo = (t: Todo) => {
    const done = !!t.completedAt;
    toggle.mutate(
      { id: t.id, done: !done },
      {
        onSuccess: (res) => {
          if (res.offlineQueued) return;
          if (!done && res.nextTodo) {
            toast.success(`已完成「${t.title}」，已自动生成下一次待办`);
          } else {
            toast.info(!done ? `已完成「${t.title}」` : `已恢复「${t.title}」`);
          }
        },
      },
    );
  };

  const quickAdd = (e: FormEvent) => {
    e.preventDefault();
    const raw = quickTitle.trim();
    if (!raw || save.isPending) return;
    const useParsed = hasQuickMeta && parsedQuick;
    const title = (useParsed ? parsedQuick.title : raw).slice(0, 60);
    const dueAt = useParsed ? parsedQuick.dueAt : null;
    const repeat = useParsed ? parsedQuick.repeat : 'none';
    const reminders: ReminderInput[] = dueAt
      ? [{ offsetMinutes: new Date(dueAt).getTime() - now.getTime() > 40 * 60_000 ? 30 : 0 }]
      : [];
    save.mutate(
      { input: { title, note: null, dueAt, priority: 3, repeat, reminders } },
      {
        onSuccess: (res) => {
          setQuickTitle('');
          setDisableQuickParse(false);
          if (!res.offlineQueued) {
            toast.success(useParsed && parsedQuick.label ? `已添加待办（${parsedQuick.label}）` : '已添加待办');
          }
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : '添加失败'),
      },
    );
  };

  const renderGroup = (g: (typeof grouped)[number]) => {
    const collapsedDone = g.key === 'done' && !showAllDone && g.items.length > 3;
    const visibleItems = collapsedDone ? g.items.slice(0, 3) : g.items;
    return (
      <Section
        key={g.key}
        title={<span className={g.key === 'overdue' ? 'text-danger' : ''}>{g.label}</span>}
        meta={g.items.length}
        action={
          g.key === 'done' && g.items.length > 3 ? (
            <button
              type="button"
              onClick={() => setShowAllDone((v) => !v)}
              className="rounded-lg px-1.5 py-1 text-caption font-medium text-accent transition-opacity hover:opacity-80"
            >
              {showAllDone ? '收起' : `展开其余 ${g.items.length - 3} 项`}
            </button>
          ) : null
        }
      >
        <ul className={ROW_LIST}>
          <AnimatePresence initial={false}>
            {visibleItems.map((t) => (
              <motion.li
                key={t.id}
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={spring.snappy}
                className="overflow-hidden"
              >
                <TodoRow todo={t} now={now} overdue={g.key === 'overdue'} onEdit={() => edit(t)} onToggle={() => toggleTodo(t)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </Section>
    );
  };

  return (
    <>
      <PageHeader
        back={{ to: '/', label: '今天' }}
        title="待办"
        subtitle={
          isPending && !todos.length ? (
            '加载中…'
          ) : openCount ? (
            <span className="num">
              {openCount} 项未完成
              {overdueCount > 0 && <span className="font-semibold text-danger"> · {overdueCount} 项逾期</span>}
            </span>
          ) : (
            '全部完成'
          )
        }
        action={
          <HeaderButton label="新建待办" tone="accent" onClick={() => edit(null)}>
            <PlusIcon size={22} />
          </HeaderButton>
        }
      />

      <ContentSheet>
        <div className="grid grid-cols-1 gap-7 xl:grid-cols-12 xl:gap-x-10">
          <div className="space-y-7 xl:col-span-7">
            {/* 极速一行捕获栏：回车即可记下待办，自动识别「明晚8点」「每周五」等中文时间 */}
            <div className="rounded-[18px] bg-group">
              <form onSubmit={quickAdd} className="flex items-center gap-2 py-1 pl-1 pr-1.5">
                <PlusIcon size={18} className="ml-2.5 shrink-0 text-fg-subtle" />
                <input
                  ref={quickInputRef}
                  className="h-11 min-w-0 flex-1 bg-transparent pr-1 text-body text-fg placeholder:text-fg-subtle focus:outline-none"
                  placeholder="明晚8点交高数作业，回车即建"
                  aria-label="快速添加待办"
                  maxLength={100}
                  value={quickTitle}
                  onChange={(e) => {
                    setQuickTitle(e.target.value);
                    if (!e.target.value.trim()) setDisableQuickParse(false);
                  }}
                />
                {quickTitle.trim() && (
                  <Button type="submit" className="h-9 shrink-0 rounded-xl! px-3.5 text-callout" loading={save.isPending}>
                    添加
                  </Button>
                )}
              </form>
              {hasQuickMeta && parsedQuick && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-hairline px-3.5 py-2 text-caption">
                  <span className="text-fg-muted">
                    已识别 <span className="num font-semibold text-fg">{parsedQuick.label}</span>
                    {quickDueDate(parsedQuick.label, parsedQuick.dueAt)} · 标题「{parsedQuick.title}」
                  </span>
                  <button
                    type="button"
                    onClick={() => setDisableQuickParse(true)}
                    className="font-medium text-accent hover:opacity-80"
                  >
                    按纯文本保存
                  </button>
                </div>
              )}
            </div>

            {isPending && todos.length === 0 && (
              <div className="space-y-2">
                <SkeletonBlock className="h-12" />
                <SkeletonBlock className="h-12" />
                <SkeletonBlock className="h-12" />
              </div>
            )}

            {!isPending && openCount === 0 && (
              <div>
                <p className="text-callout text-fg-muted">
                  {todos.length === 0 ? '手头很清爽。' : '都做完了。'}在上面输入回车就能记一件，要设截止和提醒就用详细新建。
                </p>
                <button
                  type="button"
                  onClick={() => edit(null)}
                  className="mt-2 inline-flex items-center gap-1 rounded-lg py-1 text-callout font-medium text-accent hover:opacity-80"
                >
                  <PlusIcon size={16} />
                  详细新建
                </button>
              </div>
            )}

            {openGroups.map(renderGroup)}
          </div>

          <div className="space-y-7 xl:col-span-5">
            {doneGroup && renderGroup(doneGroup)}
            {todos.length > 0 && (
              <p className="text-caption text-fg-subtle">
                点一行可以改截止时间、提醒和重复；右上角「+」是带提醒的详细新建。
              </p>
            )}
          </div>
        </div>
      </ContentSheet>

      <TodoEditor todo={editing} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function TodoRow({
  todo: t,
  now,
  overdue,
  onEdit,
  onToggle,
}: {
  todo: Todo;
  now: Date;
  overdue: boolean;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const done = !!t.completedAt;
  const nextReminder = t.reminders.find((r) => r.status === 'pending');
  const dot = done ? null : PRIORITY_DOT[t.priority];
  const hasMeta = Boolean(t.dueAt || t.repeat !== 'none' || (!done && nextReminder) || t.priority <= 2);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(e) => e.key === 'Enter' && onEdit()}
      className="flex min-h-14 cursor-pointer items-center gap-3.5 py-2.5 transition-opacity hover:opacity-85"
    >
      <TodoCheck done={done} label={t.title} onToggle={onToggle} />
      <div className="min-w-0 flex-1">
        <p className={`line-clamp-2 text-body ${done ? 'text-fg-subtle line-through' : ''}`}>{t.title}</p>
        {hasMeta && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-fg-muted">
            {t.dueAt && (
              <span className={`num ${overdue ? 'font-semibold text-danger' : ''}`}>
                截止 {formatWhen(new Date(t.dueAt), now)}
              </span>
            )}
            {t.repeat !== 'none' && <span>↻ {TODO_REPEAT_LABELS[t.repeat]}</span>}
            {!done && nextReminder && (
              <span className="num inline-flex items-center gap-0.5">
                <BellIcon size={12} />
                {formatWhen(new Date(nextReminder.fireAt), now)}
              </span>
            )}
            {t.priority <= 2 && <span>{PRIORITY_LABEL[t.priority]}</span>}
          </p>
        )}
      </div>
      {dot && <span className={`size-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />}
    </div>
  );
}
