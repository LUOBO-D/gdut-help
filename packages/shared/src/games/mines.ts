import { createRandom, hashSeed } from './rng.js';

/**
 * 扫雷：排位赛每局一盘新的，每日挑战全校同一盘。两种都由种子决定，任何设备算出来都一样。
 *
 * - 开局已经替大家翻开靠近中间的一片空白区，不存在第一下就踩雷的运气成分；
 * - 只接受「从开局那片空白出发，靠逻辑就能扫完、不用猜」的盘面，比的是纯手速和脑子；
 * - 难度锁在同一档：开局之后「最少要点几下」（3BV）落在 MINES_CLICK_BAND 里才用，
 *   不然随机盘有的 10 下就扫完、有的要 50 多下，比的就成了运气。
 */
export const MINES_COLS = 9;
export const MINES_ROWS = 12;
export const MINES_COUNT = 18;
const MAX_ATTEMPTS = 400;
/** 开局替玩家翻开的面积目标（格数） */
const START_TARGET = 16;
/** 开局翻开超过这么多格的盘面太简单，换下一盘 */
const START_MAX = 32;
/**
 * 开局之后最少要点几下的范围。实测 400 个随机盘：最少 10、中位 29、最多 57；
 * 只收 27-31 的盘，大约 27% 的盘合格，生成一盘平均不到 1 毫秒。
 */
export const MINES_CLICK_BAND: readonly [number, number] = [27, 31];
/** 每日挑战里踩到一颗雷的罚时（毫秒）：不结束，加时间接着扫 */
export const MINES_HIT_PENALTY_MS = 10_000;

export interface MinesBoard {
  cols: number;
  rows: number;
  mineCount: number;
  mines: boolean[];
  /** 每格周围的雷数 */
  counts: number[];
  /** 开局替玩家翻开的格子（一定是 0） */
  start: number;
  /** 开局之后最少要点几下（3BV） */
  clicks: number;
  /** 生成到第几次尝试才得到合格的盘面 */
  attempt: number;
  /** 是否确认过不用猜（极少数情况下尝试用完会退回普通盘面） */
  noGuess: boolean;
}

export type MinesStatus = 'playing' | 'won' | 'lost';

export interface MinesPlay {
  opened: boolean[];
  flagged: boolean[];
  /** 每日挑战里踩到过的雷：显示出来、不能再点，也算作已知的雷 */
  blasted: boolean[];
  /** 踩雷次数（每日挑战按这个罚时） */
  hits: number;
  status: MinesStatus;
  /** 踩到的那颗雷，没有为 -1 */
  exploded: number;
  /** 玩家操作次数（翻开、插旗、快速翻开都算） */
  moves: number;
}

/** 种子换成出盘用的键 */
export function minesSeedKey(seed: string): string {
  return `youhelp:mines:${seed}`;
}

/** 排位赛和每日挑战的盘面：同一个种子永远是同一盘，难度锁在 MINES_CLICK_BAND */
export function minesBoardFor(seed: string): MinesBoard {
  return generateBoard(minesSeedKey(seed), { clicks: MINES_CLICK_BAND });
}

export function neighborsOf(cols: number, rows: number, idx: number): number[] {
  const x = idx % cols;
  const y = (idx - x) / cols;
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) out.push(ny * cols + nx);
    }
  }
  return out;
}

function placeMines(random: () => number, total: number, count: number): boolean[] {
  const cells = Array.from({ length: total }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (total - i));
    const tmp = cells[i]!;
    cells[i] = cells[j]!;
    cells[j] = tmp;
  }
  const mines = new Array<boolean>(total).fill(false);
  for (let i = 0; i < count; i++) mines[cells[i]!] = true;
  return mines;
}

function countMines(cols: number, rows: number, mines: boolean[]): number[] {
  return mines.map((_, idx) => neighborsOf(cols, rows, idx).reduce((n, k) => n + (mines[k] ? 1 : 0), 0));
}

/**
 * 选开局翻开点：在所有空白区里，挑翻开面积最接近 START_TARGET 的那片，
 * 同样大时挑更靠中间的。这样每天的起手难度差不多。没有 0 格时 start 为 -1。
 */
function pickStart(cols: number, rows: number, mines: boolean[], counts: number[]): { start: number; size: number } {
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  const board = { cols, rows, mines, counts };
  const seen = new Array<boolean>(mines.length).fill(false);
  let best = -1;
  let bestSize = 0;
  let bestGap = Infinity;
  let bestDist = Infinity;
  for (let idx = 0; idx < mines.length; idx++) {
    if (seen[idx] || mines[idx] || counts[idx] !== 0) continue;
    const opened = new Array<boolean>(mines.length).fill(false);
    floodOpen(board, opened, idx);
    let size = 0;
    let center = idx;
    let centerDist = Infinity;
    for (let k = 0; k < opened.length; k++) {
      if (!opened[k]) continue;
      size += 1;
      if (counts[k] !== 0) continue;
      seen[k] = true;
      const x = k % cols;
      const y = (k - x) / cols;
      const dist = Math.abs(x - cx) + Math.abs(y - cy);
      if (dist < centerDist) {
        center = k;
        centerDist = dist;
      }
    }
    const gap = Math.abs(size - START_TARGET);
    if (gap < bestGap || (gap === bestGap && centerDist < bestDist)) {
      best = center;
      bestSize = size;
      bestGap = gap;
      bestDist = centerDist;
    }
  }
  return { start: best, size: bestSize };
}

/** 从 idx 开始翻开，遇到 0 就向四周蔓延。直接改 opened。 */
function floodOpen(board: Pick<MinesBoard, 'cols' | 'rows' | 'mines' | 'counts'>, opened: boolean[], idx: number): void {
  const stack = [idx];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (opened[cur] || board.mines[cur]) continue;
    opened[cur] = true;
    if (board.counts[cur] === 0) {
      for (const k of neighborsOf(board.cols, board.rows, cur)) if (!opened[k]) stack.push(k);
    }
  }
}

/**
 * 只用确定性推理（单格规则、两格包含关系、剩余雷数）能否从开局扫完整盘。
 * 规则都是「必然成立」的推论，所以返回 true 就意味着人也一定能不靠猜扫完。
 */
export function solvableWithoutGuessing(board: Pick<MinesBoard, 'cols' | 'rows' | 'mines' | 'counts' | 'mineCount' | 'start'>): boolean {
  const { cols, rows, mines, counts } = board;
  const total = cols * rows;
  const opened = new Array<boolean>(total).fill(false);
  const known = new Array<boolean>(total).fill(false);
  floodOpen(board, opened, board.start);

  const openSafe = (idx: number): boolean => {
    if (mines[idx]) return false;
    floodOpen(board, opened, idx);
    return true;
  };

  for (;;) {
    let progress = false;
    const constraints: { cells: number[]; need: number }[] = [];

    for (let idx = 0; idx < total; idx++) {
      if (!opened[idx] || counts[idx] === 0) continue;
      const unknown: number[] = [];
      let flagged = 0;
      for (const k of neighborsOf(cols, rows, idx)) {
        if (known[k]) flagged += 1;
        else if (!opened[k]) unknown.push(k);
      }
      if (unknown.length === 0) continue;
      const need = counts[idx]! - flagged;
      if (need === 0) {
        for (const k of unknown) if (!openSafe(k)) return false;
        progress = true;
      } else if (need === unknown.length) {
        for (const k of unknown) known[k] = true;
        progress = true;
      } else {
        constraints.push({ cells: unknown, need });
      }
    }
    if (progress) continue;

    outer: for (let i = 0; i < constraints.length; i++) {
      for (let j = 0; j < constraints.length; j++) {
        if (i === j) continue;
        const a = constraints[i]!;
        const b = constraints[j]!;
        if (a.cells.length >= b.cells.length) continue;
        if (!a.cells.every((c) => b.cells.includes(c))) continue;
        const diff = b.cells.filter((c) => !a.cells.includes(c));
        const need = b.need - a.need;
        if (need === 0) {
          for (const k of diff) if (!openSafe(k)) return false;
          progress = true;
          break outer;
        }
        if (need === diff.length) {
          for (const k of diff) known[k] = true;
          progress = true;
          break outer;
        }
      }
    }
    if (progress) continue;

    let unknownCells = 0;
    let knownMines = 0;
    for (let idx = 0; idx < total; idx++) {
      if (known[idx]) knownMines += 1;
      else if (!opened[idx]) unknownCells += 1;
    }
    const remaining = board.mineCount - knownMines;
    if (unknownCells > 0 && remaining === 0) {
      for (let idx = 0; idx < total; idx++) if (!opened[idx] && !known[idx] && !openSafe(idx)) return false;
      continue;
    }
    if (unknownCells > 0 && remaining === unknownCells) {
      for (let idx = 0; idx < total; idx++) if (!opened[idx]) known[idx] = true;
      continue;
    }
    break;
  }

  for (let idx = 0; idx < total; idx++) if (!mines[idx] && !opened[idx]) return false;
  return true;
}

/**
 * 开局那片翻开之后，最少还要点几下才能扫完（3BV）：
 * 每片还没翻开的空白区点一下就全开，剩下不挨着空白区的数字格要一格一格点。
 */
export function boardClicks(board: Pick<MinesBoard, 'cols' | 'rows' | 'mines' | 'counts' | 'start'>): number {
  const { cols, rows, mines, counts } = board;
  const total = cols * rows;
  const covered = new Array<boolean>(total).fill(false);
  if (board.start >= 0) floodOpen(board, covered, board.start);
  let clicks = 0;
  for (let idx = 0; idx < total; idx++) {
    if (covered[idx] || mines[idx] || counts[idx] !== 0) continue;
    clicks += 1;
    floodOpen(board, covered, idx);
  }
  for (let idx = 0; idx < total; idx++) if (!covered[idx] && !mines[idx]) clicks += 1;
  return clicks;
}

export interface GenerateBoardOptions {
  cols?: number;
  rows?: number;
  mineCount?: number;
  /** 只要「最少点击数」落在这个范围里的盘面，用来把难度锁在同一档 */
  clicks?: readonly [number, number];
}

/** 生成某个出盘键对应的盘面（一般用 minesBoardFor(种子)）。 */
export function generateBoard(seedKey: string, options: GenerateBoardOptions = {}): MinesBoard {
  const { cols = MINES_COLS, rows = MINES_ROWS, mineCount = MINES_COUNT, clicks: band } = options;
  const total = cols * rows;
  let fallback: MinesBoard | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const random = createRandom(hashSeed(`${seedKey}#${attempt}`));
    const mines = placeMines(random, total, mineCount);
    const counts = countMines(cols, rows, mines);
    const { start, size } = pickStart(cols, rows, mines, counts);
    if (start < 0) continue;
    const clicks = boardClicks({ cols, rows, mines, counts, start });
    const board: MinesBoard = { cols, rows, mineCount, mines, counts, start, clicks, attempt, noGuess: false };
    fallback ??= board;
    if (size > START_MAX) continue;
    // 先比便宜的点击数，再跑费时的「不用猜」推理
    if (band && (clicks < band[0] || clicks > band[1])) continue;
    if (solvableWithoutGuessing(board)) return { ...board, noGuess: true };
  }
  if (fallback) return fallback;
  throw new Error('无法生成扫雷盘面');
}

export function startPlay(board: MinesBoard): MinesPlay {
  const total = board.cols * board.rows;
  const opened = new Array<boolean>(total).fill(false);
  floodOpen(board, opened, board.start);
  return finish(board, {
    opened,
    flagged: new Array<boolean>(total).fill(false),
    blasted: new Array<boolean>(total).fill(false),
    hits: 0,
    status: 'playing',
    exploded: -1,
    moves: 0,
  });
}

function finish(board: MinesBoard, play: MinesPlay): MinesPlay {
  if (play.status !== 'playing') return play;
  for (let idx = 0; idx < board.mines.length; idx++) {
    if (!board.mines[idx] && !play.opened[idx]) return play;
  }
  // 通关时把剩下的雷都自动插上旗（踩过的雷照样显示成踩过）
  return { ...play, status: 'won', flagged: board.mines.map((mine, idx) => mine && !play.blasted[idx]) };
}

/** 踩中这些雷：forgiving（每日挑战）时记一次罚时、接着玩，否则这局结束 */
function hitMines(play: MinesPlay, mines: number[], forgiving: boolean): MinesPlay {
  if (!forgiving) return { ...play, status: 'lost', exploded: mines[0]!, moves: play.moves + 1 };
  const blasted = play.blasted.slice();
  for (const k of mines) blasted[k] = true;
  return { ...play, blasted, hits: play.hits + mines.length, moves: play.moves + 1 };
}

/** 翻开一格。插了旗或踩过的格子不会被翻开。forgiving：踩雷不结束，记一次罚时 */
export function revealCell(board: MinesBoard, play: MinesPlay, idx: number, forgiving = false): MinesPlay {
  if (play.status !== 'playing' || play.opened[idx] || play.flagged[idx] || play.blasted[idx]) return play;
  if (board.mines[idx]) return hitMines(play, [idx], forgiving);
  const opened = play.opened.slice();
  floodOpen(board, opened, idx);
  return finish(board, { ...play, opened, moves: play.moves + 1 });
}

export function toggleFlag(play: MinesPlay, idx: number): MinesPlay {
  if (play.status !== 'playing' || play.opened[idx] || play.blasted[idx]) return play;
  const flagged = play.flagged.slice();
  flagged[idx] = !flagged[idx];
  return { ...play, flagged, moves: play.moves + 1 };
}

/**
 * 点已翻开的数字：周围旗数（踩过的雷也算）等于数字时，一次翻开其余格子。
 * 插错旗会踩雷：forgiving 时每颗记一次罚时，否则这局结束。
 */
export function chordCell(board: MinesBoard, play: MinesPlay, idx: number, forgiving = false): MinesPlay {
  if (play.status !== 'playing' || !play.opened[idx]) return play;
  const count = board.counts[idx] ?? 0;
  if (count === 0) return play;
  const around = neighborsOf(board.cols, board.rows, idx);
  const flags = around.reduce((n, k) => n + (play.flagged[k] || play.blasted[k] ? 1 : 0), 0);
  if (flags !== count) return play;
  const targets = around.filter((k) => !play.opened[k] && !play.flagged[k] && !play.blasted[k]);
  if (targets.length === 0) return play;
  const hit = targets.filter((k) => board.mines[k]);
  if (hit.length > 0 && !forgiving) return hitMines(play, hit, false);
  const opened = play.opened.slice();
  for (const k of targets) if (!board.mines[k]) floodOpen(board, opened, k);
  const next = hit.length > 0 ? hitMines({ ...play, opened }, hit, true) : { ...play, opened, moves: play.moves + 1 };
  return finish(board, next);
}

export function flagsLeft(board: MinesBoard, play: MinesPlay): number {
  let known = 0;
  for (let idx = 0; idx < play.flagged.length; idx++) if (play.flagged[idx] || play.blasted[idx]) known += 1;
  return board.mineCount - known;
}
