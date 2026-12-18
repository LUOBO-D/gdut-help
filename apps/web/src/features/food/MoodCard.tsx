import { MOOD_META, MOODS, type MoodLog, type MoodType } from '@gduthelp/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Section } from '../../components/ContentSheet';
import { ApiError } from '../../lib/api';
import { toast } from '../../lib/toast-store';
import { MoodOrb } from './MoodOrb';
import { useSaveMood } from './mutations';
import { QuietChip } from './ui';

/** 「吃什么」里的今日心情：一个分区，不再单独占一张卡片 */
export function MoodCard({ moodLog }: { moodLog: MoodLog | null | undefined }) {
  const save = useSaveMood();
  const [pendingMood, setPendingMood] = useState<MoodType | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = pendingMood ?? moodLog?.mood ?? null;
  const savedNote = moodLog?.note ?? '';

  const pickMood = (mood: MoodType) => {
    setPendingMood(mood);
    setError(null);
    save.mutate(
      { mood, note: (editingNote ? noteDraft : savedNote).trim() || null },
      {
        onSuccess: () => {
          setPendingMood(null);
          toast.success(`已记录心情：${MOOD_META[mood].label}`);
        },
        onError: (err) => {
          setPendingMood(null);
          setError(err instanceof ApiError ? err.message : '保存心情失败');
        },
      },
    );
  };

  const openNoteEditor = () => {
    setNoteDraft(savedNote);
    setEditingNote(true);
    setError(null);
  };

  const saveNote = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    save.mutate(
      { mood: selected, note: noteDraft.trim() || null },
      {
        onSuccess: () => setEditingNote(false),
        onError: (err) => setError(err instanceof ApiError ? err.message : '保存失败'),
      },
    );
  };

  const activeMeta = selected ? MOOD_META[selected] : null;

  return (
    <Section
      title="今日心情"
      action={
        selected && !editingNote ? (
          <button
            type="button"
            className="rounded-lg px-1.5 py-1 text-caption font-medium text-accent transition-opacity hover:opacity-80"
            onClick={openNoteEditor}
          >
            {savedNote ? '改备注' : '写一句'}
          </button>
        ) : null
      }
    >
      <div className="flex items-center gap-3.5 py-1">
        <MoodOrb mood={selected} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-body">
            {activeMeta ? (
              <>
                <span className="font-semibold">{activeMeta.label}</span>
                <span className="text-fg-muted"> · {activeMeta.desc}</span>
              </>
            ) : (
              <span className="text-fg-muted">选一个今天的状态，推荐会跟着调整</span>
            )}
          </p>
          {savedNote && !editingNote && <p className="mt-0.5 truncate text-caption text-fg-muted">「{savedNote}」</p>}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {MOODS.map((m) => {
          const meta = MOOD_META[m];
          return (
            <QuietChip key={m} active={selected === m} onClick={() => pickMood(m)}>
              <span className="size-2 rounded-full" style={{ background: meta.color }} aria-hidden />
              {meta.label}
            </QuietChip>
          );
        })}
      </div>

      {editingNote && selected && (
        <form onSubmit={saveNote} className="mt-3 flex gap-2">
          <input
            className="field h-11 py-0 text-body"
            placeholder="记一句今天的心情（选填，最多 80 字）"
            maxLength={80}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            autoFocus
          />
          <Button type="submit" variant="ghost" className="h-11 shrink-0 px-4 text-callout" loading={save.isPending}>
            保存
          </Button>
        </form>
      )}

      {error && <p className="mt-2 text-caption text-danger">{error}</p>}
    </Section>
  );
}
