import { addDays, CAMPUSES, findCampus, parseDate } from '@gduthelp/shared';
import {
  BOARD_GAME_IDS,
  GAME_DEFS,
  gamePeriodKey,
  type BoardGameId,
  type LeaderboardEntry,
  type LeaderboardScope,
} from '@gduthelp/shared/games';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/Sheet';
import { SkeletonBlock } from '../../components/Skeleton';
import { ApiError, NETWORK_ERROR } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { spring } from '../../motion/presets';
import { formatGameValue, periodWord, useLeaderboard } from './session';

const SHORT_TITLE: Record<BoardGameId, string> = {
  merge: '合大瓜',
  mines: '扫雷',
  '2048': '2048',
  sudoku: '数独',
  schulte: '舒尔特',
};

/** 每个榜怎么算 */
const GAME_RULES: Record<BoardGameId, string> = {
  merge: '取本周最高分 · 周一 0 点重置',
  mines: '每局新盘 · 取今天最快一局',
  '2048': '取本周最高分 · 周一 0 点重置',
  sudoku: '每局新题 · 取本周最快 · 周一重置',
  schulte: '取今天最快一局 · 每局换排列',
};

const MEDALS = ['🥇', '🥈', '🥉'];

/** 'd:2026-12-18' → 12月18日；'w:2026-12-14' → 12月14日–20日 */
function periodText(period: string): string {
  const date = period.slice(2);
  const start = parseDate(date);
  if (period.startsWith('d:')) return `${start.month}月${start.day}日`;
  const end = parseDate(addDays(date, 6));
  return end.month === start.month
    ? `${start.month}月${start.day}日–${end.day}日`
    : `${start.month}月${start.day}日–${end.month}月${end.day}日`;
}

function errorText(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) return '排行榜还没开放，敬请期待';
  if (err instanceof ApiError && err.code === NETWORK_ERROR) return '网络不太好，连不上排行榜';
  return err instanceof Error && err.message ? err.message : '排行榜加载失败';
}

function RankBadge({ rank }: { rank: number }) {
  const medal = MEDALS[rank - 1];
  if (medal) {
    return (
      <span className="grid w-7 shrink-0 place-items-center text-xl leading-none" aria-label={`第 ${rank} 名`}>
        {medal}
      </span>
    );
  }
  return (
    <span className="font-num grid w-7 shrink-0 place-items-center text-sm font-bold tabular-nums text-fg-muted" aria-label={`第 ${rank} 名`}>
      {rank}
    </span>
  );
}

function Row({ game, entry, showCampus }: { game: BoardGameId; entry: LeaderboardEntry; showCampus: boolean }) {
  const campus = showCampus ? findCampus(entry.campusId)?.name : undefined;
  return (
    <li
      className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${
        entry.isMe ? 'bg-accent/15 ring-1 ring-accent/45' : 'surface-subtle'
      }`}
    >
      <RankBadge rank={entry.rank} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{entry.nickname}</span>
          {entry.isMe && <span className="shrink-0 rounded-full bg-accent px-1.5 py-px text-[10px] font-semibold text-accent-fg">我</span>}
        </div>
        {campus && <div className="truncate text-[11px] text-fg-muted">{campus}</div>}
      </div>
      <span className="font-num shrink-0 text-sm font-bold tabular-nums">{formatGameValue(game, entry.value)}</span>
    </li>
  );
}

interface LeaderboardSheetProps {
  open: boolean;
  onClose: () => void;
  /** 打开时先看哪个游戏的榜 */
  initialGame: BoardGameId;
}

/** 排行榜弹层：上面切游戏，下面是本期前 50 名和我的名次 */
export function LeaderboardSheet({ open, onClose, initialGame }: LeaderboardSheetProps) {
  const [picked, setPicked] = useState<BoardGameId | null>(null);
  const [scope, setScope] = useState<LeaderboardScope>('school');
  const [wasOpen, setWasOpen] = useState(open);
  // 每次打开都从当前游戏开始看
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPicked(null);
  }
  const game = picked ?? initialGame;

  const user = useAuth((s) => s.user);
  const offline = useAuth((s) => s.offline);
  const campusName = findCampus(user?.campusId)?.name;
  // 只有一个校区时，校区榜和全校榜一样，就不显示切换
  const canScope = CAMPUSES.length > 1 && Boolean(campusName);
  const effectiveScope: LeaderboardScope = canScope ? scope : 'school';

  const query = useLeaderboard(game, effectiveScope, open);
  const period = gamePeriodKey(game);
  // 隔天打开时缓存里可能还是昨天的榜，周期对不上就当没有，等新数据
  const data = query.data?.period === period ? query.data : undefined;
  const meInList = data?.items.some((i) => i.isMe) ?? false;

  let body;
  if (offline) {
    body = <p className="py-10 text-center text-sm text-fg-muted">没连上网，联网后再来看排行榜</p>;
  } else if (data) {
    body =
      data.items.length === 0 ? (
        <p className="py-10 text-center text-sm text-fg-muted">还没有人上榜，快去抢第一 🏁</p>
      ) : (
        <ol className="space-y-1.5" aria-label={`${GAME_DEFS[game].title}${periodWord(game)}排行`}>
          {data.items.map((entry) => (
            <Row key={entry.rank} game={game} entry={entry} showCampus={canScope && effectiveScope === 'school'} />
          ))}
          {data.me && !meInList && (
            <>
              <li className="py-1 text-center text-xs text-fg-muted" aria-hidden="true">
                ⋯
              </li>
              <Row
                game={game}
                entry={{ rank: data.me.rank, nickname: data.myName, campusId: user?.campusId ?? null, value: data.me.value, isMe: true }}
                showCampus={false}
              />
            </>
          )}
        </ol>
      );
  } else if (query.isError) {
    body = (
      <div className="space-y-3 py-8 text-center">
        <p className="text-sm text-fg-muted">{errorText(query.error)}</p>
        <Button variant="ghost" className="h-10 px-4 text-sm" onClick={() => void query.refetch()}>
          再试一次
        </Button>
      </div>
    );
  } else {
    body = (
      <div className="space-y-1.5" aria-busy="true" aria-label="加载中">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonBlock key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  const nameHidden = data && user && data.myName && data.myName !== user.nickname;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="排行榜"
      footer={
        data ? (
          <div className="space-y-1 text-center text-xs text-fg-muted">
            <p>
              {data.total > 0 ? `共 ${data.total} 人上榜` : '还没有人上榜'}
              {data.me ? ` · 我第 ${data.me.rank} 名` : ` · 我${periodWord(game) === '今日' ? '今天' : '本周'}还没上榜`}
            </p>
            {nameHidden && (
              <p>
                没改过昵称，榜上显示为「{data.myName}」 ·{' '}
                <Link to="/me" className="font-medium text-accent underline-offset-2 hover:underline" onClick={onClose}>
                  去改昵称
                </Link>
              </p>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-5 gap-1" role="tablist" aria-label="选择游戏">
          {BOARD_GAME_IDS.map((id) => {
            const active = id === game;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={GAME_DEFS[id].title}
                onClick={() => setPicked(id)}
                className={`relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-xs ${active ? 'font-semibold' : 'text-fg-muted'}`}
              >
                {active && (
                  <motion.span layoutId="leaderboard-game-pill" className="absolute inset-0 rounded-2xl bg-accent/20" transition={spring.snappy} />
                )}
                <span className="relative text-lg leading-none" aria-hidden="true">
                  {GAME_DEFS[id].emoji}
                </span>
                <span className="relative">{SHORT_TITLE[id]}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold">
              {GAME_DEFS[game].title} · {periodWord(game)}榜
            </h3>
            <p className="truncate text-xs text-fg-muted">
              {periodText(data?.period ?? period)} · {GAME_RULES[game]}
            </p>
          </div>
          {canScope && (
            <div className="glass-thin grid shrink-0 grid-cols-2 rounded-full p-1 text-xs" role="radiogroup" aria-label="范围">
              {(
                [
                  { id: 'school', label: '全校' },
                  { id: 'campus', label: campusName ?? '本校区' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={effectiveScope === item.id}
                  onClick={() => setScope(item.id)}
                  className={`rounded-full px-2.5 py-1 ${effectiveScope === item.id ? 'bg-accent/25 font-semibold' : 'text-fg-muted'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {body}
      </div>
    </Sheet>
  );
}
