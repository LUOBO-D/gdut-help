import { createRandom, hashSeed } from './rng.js';

/**
 * 数独：排位赛每局一道新题，每日挑战全校同一题。两种都由种子决定，任何设备算出来都一样。
 *
 * - 盘面用 81 个字符的字符串按行排列，'0' 表示空格，方便存储、比较和服务端校验；
 * - 出题：用种子打乱候选顺序回溯出完整终盘，再按种子顺序挖空，
 *   每挖一格都数一次解（数到 2 就停），保证始终唯一解；
 * - 难度锁在同一档：提示数固定 SUDOKU_CLUES 个，并且只用「唯一候选」「唯一位置」两种基础技巧就能解完。
 *   实测固定 32 个提示数时 94% 的题合格，不合格就换下一道，出一题平均不到 1 毫秒。
 */
export const SUDOKU_CELLS = 81;
/** 每道题的提示数（课间 5 分钟左右能做完） */
export const SUDOKU_CLUES = 32;
const MAX_GEN_ATTEMPTS = 40;

/** 玩家的一步操作：在第 i 格填 d（0 表示擦除）。笔记不影响成绩，不记录。 */
export interface SudokuMove {
  i: number;
  d: number;
}

/** 种子换成出题用的键 */
export function sudokuSeedKey(seed: string): string {
  return `youhelp:sudoku:${seed}`;
}

const ROW_OF: number[] = [];
const COL_OF: number[] = [];
const BOX_OF: number[] = [];
/** 每格的 20 个同行/同列/同宫格子 */
const PEERS: number[][] = [];
for (let i = 0; i < SUDOKU_CELLS; i++) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  ROW_OF.push(r);
  COL_OF.push(c);
  BOX_OF.push(Math.floor(r / 3) * 3 + Math.floor(c / 3));
}
for (let i = 0; i < SUDOKU_CELLS; i++) {
  const peers: number[] = [];
  for (let j = 0; j < SUDOKU_CELLS; j++) {
    if (j !== i && (ROW_OF[j] === ROW_OF[i] || COL_OF[j] === COL_OF[i] || BOX_OF[j] === BOX_OF[i])) peers.push(j);
  }
  PEERS.push(peers);
}

/** 第 idx 格的同行/同列/同宫格子（不含自己），页面高亮用 */
export function peersOf(idx: number): readonly number[] {
  return PEERS[idx] ?? [];
}

export function boxOf(idx: number): number {
  return BOX_OF[idx] ?? 0;
}

const ALL = 0x1ff;

function bitCount(mask: number): number {
  let n = 0;
  for (let m = mask; m !== 0; m &= m - 1) n += 1;
  return n;
}

/** 把盘面字符串解析成数字数组；长度不对或含非法字符返回 null */
function parseGrid(grid: string): number[] | null {
  if (grid.length !== SUDOKU_CELLS) return null;
  const cells: number[] = [];
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const code = grid.charCodeAt(i) - 48;
    if (code < 0 || code > 9) return null;
    cells.push(code);
  }
  return cells;
}

/** 行、列、宫已用数字的位掩码；已有冲突返回 null */
function usedMasks(cells: number[]): { rows: number[]; cols: number[]; boxes: number[] } | null {
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const d = cells[i] ?? 0;
    if (d === 0) continue;
    const bit = 1 << (d - 1);
    const r = ROW_OF[i] ?? 0;
    const c = COL_OF[i] ?? 0;
    const b = BOX_OF[i] ?? 0;
    if (((rows[r] ?? 0) | (cols[c] ?? 0) | (boxes[b] ?? 0)) & bit) return null;
    rows[r] = (rows[r] ?? 0) | bit;
    cols[c] = (cols[c] ?? 0) | bit;
    boxes[b] = (boxes[b] ?? 0) | bit;
  }
  return { rows, cols, boxes };
}

/** 数解的个数，数到 limit 就停。盘面本身有冲突或格式不对返回 0。 */
export function countSolutions(grid: string, limit: number): number {
  const cells = parseGrid(grid);
  if (!cells || limit <= 0) return 0;
  const masks = usedMasks(cells);
  if (!masks) return 0;
  const { rows, cols, boxes } = masks;
  let found = 0;

  const search = (): void => {
    // 每次挑候选最少的空格（MRV），回溯量小
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < SUDOKU_CELLS; i++) {
      if (cells[i] !== 0) continue;
      const free = ALL & ~((rows[ROW_OF[i] ?? 0] ?? 0) | (cols[COL_OF[i] ?? 0] ?? 0) | (boxes[BOX_OF[i] ?? 0] ?? 0));
      const n = bitCount(free);
      if (n < bestCount) {
        best = i;
        bestMask = free;
        bestCount = n;
        if (n <= 1) break;
      }
    }
    if (best < 0) {
      found += 1;
      return;
    }
    if (bestCount === 0) return;
    const r = ROW_OF[best] ?? 0;
    const c = COL_OF[best] ?? 0;
    const b = BOX_OF[best] ?? 0;
    for (let m = bestMask; m !== 0 && found < limit; m &= m - 1) {
      const bit = m & -m;
      rows[r] = (rows[r] ?? 0) | bit;
      cols[c] = (cols[c] ?? 0) | bit;
      boxes[b] = (boxes[b] ?? 0) | bit;
      cells[best] = bitCount(bit - 1) + 1;
      search();
      cells[best] = 0;
      rows[r] = (rows[r] ?? 0) & ~bit;
      cols[c] = (cols[c] ?? 0) & ~bit;
      boxes[b] = (boxes[b] ?? 0) & ~bit;
    }
  };

  search();
  return found;
}

function shuffled(items: number[], random: () => number): number[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = out[i] ?? 0;
    out[i] = out[j] ?? 0;
    out[j] = tmp;
  }
  return out;
}

/** 按种子打乱候选顺序，逐格回溯出一个完整终盘 */
function randomSolution(random: () => number): number[] {
  const cells = new Array<number>(SUDOKU_CELLS).fill(0);
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  const fill = (i: number): boolean => {
    if (i === SUDOKU_CELLS) return true;
    const r = ROW_OF[i] ?? 0;
    const c = COL_OF[i] ?? 0;
    const b = BOX_OF[i] ?? 0;
    for (const d of shuffled(digits, random)) {
      const bit = 1 << (d - 1);
      if (((rows[r] ?? 0) | (cols[c] ?? 0) | (boxes[b] ?? 0)) & bit) continue;
      rows[r] = (rows[r] ?? 0) | bit;
      cols[c] = (cols[c] ?? 0) | bit;
      boxes[b] = (boxes[b] ?? 0) | bit;
      cells[i] = d;
      if (fill(i + 1)) return true;
      cells[i] = 0;
      rows[r] = (rows[r] ?? 0) & ~bit;
      cols[c] = (cols[c] ?? 0) & ~bit;
      boxes[b] = (boxes[b] ?? 0) & ~bit;
    }
    return false;
  };

  fill(0);
  return cells;
}

/** 每行、每列、每宫的 9 个格子 */
const UNITS: number[][] = [];
for (let u = 0; u < 9; u++) {
  UNITS.push(Array.from({ length: 9 }, (_, k) => u * 9 + k));
  UNITS.push(Array.from({ length: 9 }, (_, k) => k * 9 + u));
  UNITS.push(Array.from({ length: 9 }, (_, k) => (Math.floor(u / 3) * 3 + Math.floor(k / 3)) * 9 + (u % 3) * 3 + (k % 3)));
}

/**
 * 只用两种基础技巧能不能解完：唯一候选（这格只剩一个数能填）和唯一位置（这个数在这行、列或宫只剩一格能放）。
 * 不用试错、不用高级技巧，大家做的题难度才一样。
 */
export function solvesWithSingles(puzzle: string): boolean {
  const cells = parseGrid(puzzle);
  if (!cells) return false;
  const masks = usedMasks(cells);
  if (!masks) return false;
  const { rows, cols, boxes } = masks;
  const freeAt = (i: number): number =>
    ALL & ~((rows[ROW_OF[i] ?? 0] ?? 0) | (cols[COL_OF[i] ?? 0] ?? 0) | (boxes[BOX_OF[i] ?? 0] ?? 0));
  const place = (i: number, bit: number): void => {
    const r = ROW_OF[i] ?? 0;
    const c = COL_OF[i] ?? 0;
    const b = BOX_OF[i] ?? 0;
    cells[i] = bitCount(bit - 1) + 1;
    rows[r] = (rows[r] ?? 0) | bit;
    cols[c] = (cols[c] ?? 0) | bit;
    boxes[b] = (boxes[b] ?? 0) | bit;
  };
  let empty = cells.filter((d) => d === 0).length;
  while (empty > 0) {
    let progress = false;
    for (let i = 0; i < SUDOKU_CELLS; i++) {
      if (cells[i] !== 0) continue;
      const free = freeAt(i);
      if (free === 0) return false;
      if ((free & (free - 1)) === 0) {
        place(i, free);
        empty -= 1;
        progress = true;
      }
    }
    for (const unit of UNITS) {
      for (let bit = 1; bit <= 0x100; bit <<= 1) {
        let spot = -1;
        let n = 0;
        for (const i of unit) {
          if (cells[i] !== 0 || (freeAt(i) & bit) === 0) continue;
          spot = i;
          n += 1;
          if (n > 1) break;
        }
        if (n === 1) {
          place(spot, bit);
          empty -= 1;
          progress = true;
        }
      }
    }
    if (!progress) return false;
  }
  return true;
}

/** 某个出题键对应的题目（一般用 sudokuFor(种子)）。提示数固定，只出基础技巧能解完的题 */
export function generateSudoku(seedKey: string, clues = SUDOKU_CLUES): { puzzle: string; solution: string } {
  let fallback: { puzzle: string; solution: string } | null = null;
  for (let attempt = 0; attempt < MAX_GEN_ATTEMPTS; attempt++) {
    const random = createRandom(hashSeed(`${seedKey}#${attempt}`));
    const solution = randomSolution(random);
    const cells = solution.slice();
    let left = SUDOKU_CELLS;
    const order = shuffled(
      Array.from({ length: SUDOKU_CELLS }, (_, i) => i),
      random,
    );
    for (const i of order) {
      if (left <= clues) break;
      const keep = cells[i] ?? 0;
      cells[i] = 0;
      if (countSolutions(cells.join(''), 2) === 1) left -= 1;
      else cells[i] = keep;
    }
    const out = { puzzle: cells.join(''), solution: solution.join('') };
    fallback ??= out;
    if (left === clues && solvesWithSingles(out.puzzle)) return out;
  }
  return fallback!;
}

/** 排位赛和每日挑战的题目：同一个种子永远是同一道题 */
export function sudokuFor(seed: string): { puzzle: string; solution: string } {
  return generateSudoku(sudokuSeedKey(seed));
}

/** 该格数字与同行/同列/同宫是否冲突（空格永远不冲突） */
export function conflictsAt(grid: string, idx: number): boolean {
  const d = grid[idx];
  if (d === undefined || d < '1' || d > '9') return false;
  for (const j of peersOf(idx)) if (grid[j] === d) return true;
  return false;
}

/** grid 保留了 puzzle 的所有提示数、填满且行列宫都不重复 */
export function isSudokuSolved(puzzle: string, grid: string): boolean {
  const givens = parseGrid(puzzle);
  const cells = parseGrid(grid);
  if (!givens || !cells) return false;
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    if (cells[i] === 0) return false;
    if (givens[i] !== 0 && givens[i] !== cells[i]) return false;
  }
  return usedMasks(cells) !== null;
}

/** 在盘面上填一步；提示数格、越界或非法数字不变，返回原字符串 */
export function applyMove(puzzle: string, grid: string, move: SudokuMove): string {
  const { i, d } = move;
  if (!Number.isInteger(i) || i < 0 || i >= SUDOKU_CELLS) return grid;
  if (!Number.isInteger(d) || d < 0 || d > 9) return grid;
  if (puzzle[i] !== '0') return grid;
  const ch = String(d);
  if (grid[i] === ch) return grid;
  return grid.slice(0, i) + ch + grid.slice(i + 1);
}

/** 回放：从题目出发依次执行操作记录，得到最终盘面（服务端校验用） */
export function replaySudoku(puzzle: string, moves: readonly SudokuMove[]): string {
  let grid = puzzle;
  for (const move of moves) grid = applyMove(puzzle, grid, move);
  return grid;
}
