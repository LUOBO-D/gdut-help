import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CourseSelectionService } from './course-selection.service.js';

function makePrisma(existing: { title: string; startAt: Date }[]) {
  const findMany = vi.fn().mockResolvedValue(existing);
  const createMany = vi.fn().mockResolvedValue({ count: 0 });
  const executeRaw = vi.fn().mockResolvedValue(1);
  const tx = { $executeRaw: executeRaw, courseSelectionReminder: { findMany, createMany } };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  } as unknown as PrismaService;
  return { prisma, findMany, createMany, executeRaw };
}

const item = (title: string, startAt: string) => ({
  title,
  kind: 'elective' as const,
  startAt,
  endAt: null,
  enabled: true,
  leadMinutes: [30, 5],
  note: null,
  source: 'jw' as const,
});

describe('CourseSelectionService', () => {
  it('deduplicates synced selection windows by title and startAt', async () => {
    const startIso = '2026-12-21T04:30:00.000Z';
    const { prisma, createMany, executeRaw } = makePrisma([{ title: '公选正选', startAt: new Date(startIso) }]);

    const service = new CourseSelectionService(prisma);
    const res = await service.sync('u1', {
      items: [item('公选正选', startIso), item('体育选课', '2026-12-22T12:30:00+08:00')],
    });

    expect(res).toEqual({ added: 1, total: 2 });
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany.mock.calls[0]![0].data).toHaveLength(1);
  });

  it('rejects the whole batch when it would pass the 30 limit', async () => {
    const existing = Array.from({ length: 29 }, (_, i) => ({ title: `轮次${i}`, startAt: new Date(Date.UTC(2027, 0, 1, 0, i)) }));
    const { prisma, createMany } = makePrisma(existing);

    const service = new CourseSelectionService(prisma);
    await expect(
      service.sync('u1', { items: [item('新1', '2027-02-01T00:01:00.000Z'), item('新2', '2027-02-01T00:02:00.000Z')] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(createMany).not.toHaveBeenCalled();
  });
});
