import { dayOffset, formatWhen } from '@gduthelp/shared';
import { Link } from 'react-router';
import { ROW_LIST, Section, SectionLink } from '../../components/ContentSheet';
import { HeaderButton } from '../../components/PageHeader';
import { PlusIcon } from '../../components/icons';
import { useTodos } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';
import { useToggleTodo } from '../todo/mutations';
import { TodoCheck } from '../todo/TodoCheck';

const VISIBLE = 4;

/** 「今天」里的待办：待办不再单独占底栏一格，这里就是入口（新建 / 全部） */
export function TodoSummaryCard() {
  const { data: todos = [] } = useTodos();
  const toggle = useToggleTodo();
  const now = useNow();
  const open = todos.filter((t) => !t.completedAt);
  const overdue = open.filter((t) => t.dueAt && new Date(t.dueAt) < now).length;
  const dueToday = open.filter((t) => t.dueAt && new Date(t.dueAt) >= now && dayOffset(new Date(t.dueAt), now) === 0).length;

  return (
    <Section
      title="待办"
      meta={
        open.length ? (
          <>
            {open.length}
            {overdue > 0 && <span className="ml-2 font-semibold text-danger">{overdue} 项逾期</span>}
            {overdue === 0 && dueToday > 0 && <span className="ml-2 text-fg-muted">{dueToday} 项今天截止</span>}
          </>
        ) : null
      }
      action={
        <>
          <HeaderButton label="新建待办" to="/todo?new=1" className="size-9!">
            <PlusIcon size={18} />
          </HeaderButton>
          <SectionLink to="/todo">全部</SectionLink>
        </>
      }
    >
      {open.length === 0 ? (
        <Link to="/todo?new=1" className="block py-2 text-callout text-fg-muted transition-colors hover:text-fg">
          手头很清爽。记一件待办 →
        </Link>
      ) : (
        <ul className={ROW_LIST}>
          {open.slice(0, VISIBLE).map((t) => {
            const due = t.dueAt ? new Date(t.dueAt) : null;
            const late = due !== null && due < now;
            return (
              <li key={t.id} className="flex min-h-12 items-center gap-3 py-1.5">
                <TodoCheck
                  done={false}
                  label={t.title}
                  onToggle={() =>
                    toggle.mutate({ id: t.id, done: true }, { onSuccess: () => toast.success(`已完成「${t.title}」`) })
                  }
                />
                <Link to="/todo" className="min-w-0 flex-1 truncate text-body">
                  {t.title}
                </Link>
                {due && (
                  <span className={`num shrink-0 text-caption ${late ? 'font-semibold text-danger' : 'text-fg-muted'}`}>
                    {formatWhen(due, now)}
                  </span>
                )}
              </li>
            );
          })}
          {open.length > VISIBLE && (
            <li>
              <Link to="/todo" className="block py-2.5 text-caption text-fg-muted transition-colors hover:text-fg">
                还有 {open.length - VISIBLE} 项 →
              </Link>
            </li>
          )}
        </ul>
      )}
    </Section>
  );
}
