import { hashSeed, nextRandom } from './rng.js';

/**
 * 2048 引擎：4x4 标准规则，纯逻辑、可复现。
 *
 * 同一个种子 + 同一串 'UDLR' 操作记录，在任何设备上都得到同一局，
 * 以后排行榜由服务端用 replay2048 重算成绩。
 */

export type Dir = 'U' | 'D' | 'L' | 'R';

export const SIZE = 4;
export const WIN_VALUE = 2048;

export interface Tile {
  /** 稳定 id：砖块在移动中保持 id，页面按 id 做滑动动画 */
  id: number;
  value: number;
}

export interface G2048State {
  seed: number | string;
  /** mulberry32 状态 */
  rng: number;
  /** 行优先 16 格，空格为 null */
  board: (Tile | null)[];
  score: number;
  maxTile: number;
  over: boolean;
  /** 已经合出过 2048（只提示一次） */
  won: boolean;
  /** 有效移动的记录，例如 'LLUR'，回放用 */
  moves: string;
  nextId: number;
}

/** 被合并掉的砖块：页面用来做「滑过去再消失」的动画 */
export interface AbsorbedTile {
  id: number;
  value: number;
  /** 它合进去的格子下标 */
  to: number;
}

export interface MoveResult {
  state: G2048State;
  moved: boolean;
  gained: number;
  /** 这一步合成出来的砖块 id（合成后保留在前面那块的 id） */
  merged: number[];
  absorbed: AbsorbedTile[];
  /** 新生成的砖块 id，无效移动为 null */
  spawned: number | null;
}

/** 每个方向的四条线，每条线从移动方向的前端排起 */
const LINES: Record<Dir, number[][]> = (() => {
  const lines: Record<Dir, number[][]> = { U: [], D: [], L: [], R: [] };
  for (let i = 0; i < SIZE; i++) {
    const row: number[] = [];
    const col: number[] = [];
    for (let j = 0; j < SIZE; j++) {
      row.push(i * SIZE + j);
      col.push(j * SIZE + i);
    }
    lines.L.push(row);
    lines.R.push([...row].reverse());
    lines.U.push(col);
    lines.D.push([...col].reverse());
  }
  return lines;
})();

/** 在随机空格生成 2（90%）或 4（10%），会改写传入的 state */
function spawnTile(state: G2048State): number | null {
  const empty: number[] = [];
  state.board.forEach((t, i) => {
    if (t === null) empty.push(i);
  });
  if (empty.length === 0) return null;
  const [r1, s1] = nextRandom(state.rng);
  const [r2, s2] = nextRandom(s1);
  state.rng = s2;
  const idx = empty[Math.min(empty.length - 1, Math.floor(r1 * empty.length))]!;
  const value = r2 < 0.9 ? 2 : 4;
  const id = state.nextId;
  state.nextId += 1;
  state.board[idx] = { id, value };
  state.maxTile = Math.max(state.maxTile, value);
  return id;
}

/** 还有没有能动的方向：有空格，或相邻有相同数字 */
export function canMove(board: (Tile | null)[]): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const t = board[r * SIZE + c];
      if (!t) return true;
      const right = c + 1 < SIZE ? board[r * SIZE + c + 1] : null;
      const down = r + 1 < SIZE ? board[(r + 1) * SIZE + c] : null;
      if ((right && right.value === t.value) || (down && down.value === t.value)) return true;
    }
  }
  return false;
}

export function create2048(seed: number | string): G2048State {
  const state: G2048State = {
    seed,
    rng: typeof seed === 'number' ? seed >>> 0 : hashSeed(seed),
    board: Array.from({ length: SIZE * SIZE }, () => null),
    score: 0,
    maxTile: 0,
    over: false,
    won: false,
    moves: '',
    nextId: 1,
  };
  spawnTile(state);
  spawnTile(state);
  return state;
}

/** 走一步。无效移动（没有任何砖块移动或合并）返回原 state、moved=false，不生成新块。 */
export function move2048(state: G2048State, dir: Dir): MoveResult {
  const noop: MoveResult = { state, moved: false, gained: 0, merged: [], absorbed: [], spawned: null };
  if (state.over || !LINES[dir]) return noop;

  const board: (Tile | null)[] = Array.from({ length: SIZE * SIZE }, () => null);
  const merged: number[] = [];
  const absorbed: AbsorbedTile[] = [];
  let gained = 0;
  let maxTile = state.maxTile;
  let moved = false;

  for (const line of LINES[dir]) {
    const tiles = line.map((i) => state.board[i]).filter((t): t is Tile => t !== null);
    let slot = 0;
    for (let k = 0; k < tiles.length; k++) {
      const t = tiles[k]!;
      const n = tiles[k + 1];
      const to = line[slot]!;
      if (n && n.value === t.value) {
        // 同一次移动里每块最多合并一次：合完直接跳过下一块
        const value = t.value * 2;
        board[to] = { id: t.id, value };
        merged.push(t.id);
        absorbed.push({ id: n.id, value: n.value, to });
        gained += value;
        maxTile = Math.max(maxTile, value);
        moved = true;
        k += 1;
      } else {
        board[to] = t;
        if (state.board[to]?.id !== t.id) moved = true;
      }
      slot += 1;
    }
  }

  if (!moved) return noop;

  const next: G2048State = {
    ...state,
    board,
    score: state.score + gained,
    maxTile,
    moves: state.moves + dir,
  };
  const spawned = spawnTile(next);
  next.won = state.won || next.maxTile >= WIN_VALUE;
  next.over = !canMove(next.board);
  return { state: next, moved: true, gained, merged, absorbed, spawned };
}

/** 服务端回放：非 'UDLR' 字符和无效移动都忽略，结束之后的字符全部忽略 */
export function replay2048(
  seed: number | string,
  moves: string,
): { score: number; maxTile: number; over: boolean; validMoves: number } {
  let state = create2048(seed);
  for (const ch of moves) {
    if (state.over) break;
    if (ch !== 'U' && ch !== 'D' && ch !== 'L' && ch !== 'R') continue;
    state = move2048(state, ch).state;
  }
  return { score: state.score, maxTile: state.maxTile, over: state.over, validMoves: state.moves.length };
}

/** 把棋盘转成数字（空格为 0），测试和调试用 */
export function boardValues(state: G2048State): number[] {
  return state.board.map((t) => (t ? t.value : 0));
}

/** 用给定数字摆一盘（测试和读档校验用），id 按顺序分配 */
export function fromValues(values: number[], seed: number | string = 0): G2048State {
  let nextId = 1;
  const board = values.map((v) => (v > 0 ? { id: nextId++, value: v } : null));
  const maxTile = values.reduce((m, v) => Math.max(m, v), 0);
  return {
    seed,
    rng: typeof seed === 'number' ? seed >>> 0 : hashSeed(seed),
    board,
    score: 0,
    maxTile,
    over: !canMove(board),
    won: maxTile >= WIN_VALUE,
    moves: '',
    nextId,
  };
}

/** 读档时的形状校验：localStorage 里的东西不可信 */
export function isG2048State(x: unknown): x is G2048State {
  if (!x || typeof x !== 'object') return false;
  const s = x as Partial<G2048State>;
  return (
    (typeof s.seed === 'number' || typeof s.seed === 'string') &&
    typeof s.rng === 'number' &&
    Array.isArray(s.board) &&
    s.board.length === SIZE * SIZE &&
    s.board.every(
      (t) => t === null || (typeof t === 'object' && typeof t.id === 'number' && typeof t.value === 'number' && t.value > 0),
    ) &&
    typeof s.score === 'number' &&
    typeof s.maxTile === 'number' &&
    typeof s.over === 'boolean' &&
    typeof s.won === 'boolean' &&
    typeof s.moves === 'string' &&
    typeof s.nextId === 'number'
  );
}
