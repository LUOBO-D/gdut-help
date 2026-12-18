import { MOOD_META, MOODS, type MoodType } from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Section } from '../../components/ContentSheet';
import { Sheet } from '../../components/Sheet';
import { ChevronRightIcon } from '../../components/icons';
import { ApiError } from '../../lib/api';
import { useTodayMood } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { pressable, spring } from '../../motion/presets';
import { MoodOrb } from '../food/MoodOrb';
import { useSaveMood } from '../food/mutations';

/** 「今天」里的心情：一行，点开选心情；选了以后餐食推荐会跟着变 */
export function TodayMoodCard() {
  const moodQuery = useTodayMood();
  const [open, setOpen] = useState(false);
  const current = moodQuery.data?.mood ?? null;
  const meta = current ? MOOD_META[current] : null;

  return (
    <>
      <Section title="心情">
        <motion.button
          type="button"
          {...pressable}
          onClick={() => setOpen(true)}
          className="flex w-full items-center gap-3.5 rounded-[20px] bg-group px-4 py-3 text-left transition-colors hover:bg-[var(--group-bg-hover)]"
        >
          <MoodOrb mood={current} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block text-callout font-semibold">{meta ? meta.label : '今天还没记'}</span>
            <span className="block truncate text-caption text-fg-muted">
              {moodQuery.data?.note || (meta ? meta.desc : '记一下心情，餐食推荐会跟着变')}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-caption font-medium text-accent">
            {meta ? '换一个' : '记录'}
            <ChevronRightIcon size={14} strokeWidth={2.2} />
          </span>
        </motion.button>
      </Section>

      {open && (
        <QuickMoodSheet
          initialMood={current}
          initialNote={moodQuery.data?.note ?? ''}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function QuickMoodSheet({
  initialMood,
  initialNote,
  onClose,
}: {
  initialMood: MoodType | null;
  initialNote: string;
  onClose: () => void;
}) {
  const save = useSaveMood();
  const [selected, setSelected] = useState<MoodType>(initialMood ?? 'calm');
  const [note, setNote] = useState(initialNote);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    save.mutate(
      { mood: selected, note: note.trim() || null },
      {
        onSuccess: () => {
          toast.success(`今日心情：${MOOD_META[selected].label}`);
          onClose();
        },
        onError: (err) => setError(err instanceof ApiError ? err.message : '保存失败'),
      },
    );
  };

  const meta = MOOD_META[selected];

  return (
    <Sheet
      open
      onClose={onClose}
      title="记录今日心情"
      footer={
        <div className="space-y-2">
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button type="submit" form="quick-mood-form" className="w-full" loading={save.isPending}>
            保存并更新推荐
          </Button>
        </div>
      }
    >
      <form id="quick-mood-form" onSubmit={submit} className="space-y-5">
        <div className="flex items-center gap-4">
          <MoodOrb mood={selected} size="lg" />
          <div className="min-w-0">
            <p className="text-lg font-semibold">{meta.label}</p>
            <p className="mt-0.5 text-sm text-fg-muted">{meta.desc}</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {MOODS.map((m) => {
            const active = selected === m;
            return (
              <motion.button
                key={m}
                type="button"
                {...pressable}
                onClick={() => setSelected(m)}
                aria-pressed={active}
                className={`relative rounded-2xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                  active ? 'border-transparent text-accent-fg' : 'border-current/15 text-fg'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="quick-mood-pill"
                    transition={spring.snappy}
                    className="absolute inset-0 rounded-2xl"
                    style={{ background: MOOD_META[m].color }}
                  />
                )}
                <span className="relative">{MOOD_META[m].label}</span>
              </motion.button>
            );
          })}
        </div>

        <input
          className="field text-sm"
          placeholder="写一句今天的感受（选填，最多 80 字）"
          maxLength={80}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </form>
    </Sheet>
  );
}
