import { describe, expect, it } from 'vitest';
import {
  applyMove,
  conflictsAt,
  countSolutions,
  generateSudoku,
  isSudokuSolved,
  replaySudoku,
  solvesWithSingles,
  SUDOKU_CLUES,
  sudokuFor,
  sudokuSeedKey,
  type SudokuMove,
} from './sudoku.js';

/** 一道经典题和它的解，手工核对用 */
const PUZZLE = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const SOLUTION = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
/** 「AI Escargot」：唯一解，但要高级技巧，基础技巧做不完 */
const ESCARGOT = '100007090030020008009600500005300900010080002600004000300000010040000007007000300';

function clueCount(puzzle: string): number {
  let n = 0;
  for (const ch of puzzle) if (ch !== '0') n += 1;
  return n;
}

function setAt(grid: string, idx: number, ch: string): string {
  return grid.slice(0, idx) + ch + grid.slice(idx + 1);
}

describe('sudoku generation', () => {
  it('gives the same puzzle for the same seed', () => {
    expect(sudokuSeedKey('abc')).toBe('youhelp:sudoku:abc');
    const a = sudokuFor('2f9c41d07ab3e655');
    expect(sudokuFor('2f9c41d07ab3e655')).toEqual(a);
    expect(sudokuFor('07ab3e6552f9c41d').puzzle).not.toBe(a.puzzle);
  });

  it('always has a unique solution, the same clue count and only needs basic techniques', () => {
    let slowest = 0;
    let total = 0;
    for (let k = 0; k < 60; k++) {
      const t = performance.now();
      const { puzzle, solution } = sudokuFor(`seed-${k}`);
      const ms = performance.now() - t;
      slowest = Math.max(slowest, ms);
      total += ms;

      expect(puzzle).toHaveLength(81);
      expect(solution).not.toContain('0');
      expect(isSudokuSolved(puzzle, solution)).toBe(true);
      expect(countSolutions(puzzle, 2)).toBe(1);
      expect(clueCount(puzzle)).toBe(SUDOKU_CLUES);
      expect(solvesWithSingles(puzzle)).toBe(true);
    }
    console.info(`数独 60 题：单题平均 ${(total / 60).toFixed(2)}ms，最慢 ${slowest.toFixed(2)}ms`);
    expect(slowest).toBeLessThan(300);
  });
});

describe('solvesWithSingles', () => {
  it('solves an easy puzzle with basic techniques only', () => {
    expect(solvesWithSingles(PUZZLE)).toBe(true);
    expect(solvesWithSingles(SOLUTION)).toBe(true);
  });

  it('gives up on puzzles that need guessing or advanced techniques', () => {
    expect(countSolutions(ESCARGOT, 2)).toBe(1);
    expect(solvesWithSingles(ESCARGOT)).toBe(false);
    expect(solvesWithSingles('0'.repeat(81))).toBe(false);
    expect(solvesWithSingles(setAt(PUZZLE, 2, '5'))).toBe(false);
    expect(solvesWithSingles('123')).toBe(false);
  });

  it('lets the generator use another clue count', () => {
    const { puzzle } = generateSudoku(sudokuSeedKey('more-clues'), 40);
    expect(clueCount(puzzle)).toBe(40);
    expect(countSolutions(puzzle, 2)).toBe(1);
  });
});

describe('sudoku rules', () => {
  it('counts solutions with a limit', () => {
    expect(countSolutions(PUZZLE, 2)).toBe(1);
    expect(countSolutions(SOLUTION, 2)).toBe(1);
    // 空盘有很多解，数到上限就停
    expect(countSolutions('0'.repeat(81), 2)).toBe(2);
    expect(countSolutions('0'.repeat(81), 5)).toBe(5);
    // 已有冲突或格式不对
    expect(countSolutions(setAt(PUZZLE, 2, '5'), 2)).toBe(0);
    expect(countSolutions('123', 2)).toBe(0);
    expect(countSolutions(PUZZLE, 0)).toBe(0);
  });

  it('accepts a correct full grid', () => {
    expect(isSudokuSolved(PUZZLE, SOLUTION)).toBe(true);
  });

  it('rejects unfinished, wrong or tampered grids', () => {
    expect(isSudokuSolved(PUZZLE, PUZZLE)).toBe(false);
    expect(isSudokuSolved(PUZZLE, setAt(SOLUTION, 80, '0'))).toBe(false);
    // 改一个数字：同行出现重复
    expect(isSudokuSolved(PUZZLE, setAt(SOLUTION, 2, '3'))).toBe(false);
    // 另一个合法终盘，但改掉了提示数
    const other = sudokuFor('2026-12-18').solution;
    expect(isSudokuSolved(PUZZLE, other)).toBe(false);
    expect(isSudokuSolved(PUZZLE, `${SOLUTION}1`)).toBe(false);
    expect(isSudokuSolved(PUZZLE, setAt(SOLUTION, 0, 'x'))).toBe(false);
  });

  it('flags conflicts in the same row, column and box', () => {
    expect(conflictsAt(PUZZLE, 0)).toBe(false);
    expect(conflictsAt(PUZZLE, 2)).toBe(false); // 空格
    // 第 0 行第 2 格填 5：和同行的 5 冲突
    const row = setAt(PUZZLE, 2, '5');
    expect(conflictsAt(row, 2)).toBe(true);
    expect(conflictsAt(row, 0)).toBe(true);
    // 第 2 格填 6：只和同宫（第 1 行第 0 格）的 6 冲突
    expect(conflictsAt(setAt(PUZZLE, 2, '6'), 2)).toBe(true);
    // 第 10 格（第 1 行第 1 格）填 8：只和同宫（第 2 行第 2 格）的 8 冲突
    const box = setAt(PUZZLE, 10, '8');
    expect(conflictsAt(box, 10)).toBe(true);
    // 填 4 不冲突
    expect(conflictsAt(setAt(PUZZLE, 2, '4'), 2)).toBe(false);
    for (let i = 0; i < 81; i++) expect(conflictsAt(SOLUTION, i)).toBe(false);
  });

  it('replays the same moves to the same grid and ignores moves on clues', () => {
    const moves: SudokuMove[] = [];
    for (let i = 0; i < 81; i++) if (PUZZLE[i] === '0') moves.push({ i, d: Number(SOLUTION[i]) });
    // 夹杂擦除、改错和非法操作
    const noisy: SudokuMove[] = [{ i: 2, d: 9 }, { i: 2, d: 0 }, { i: 0, d: 9 }, { i: 99, d: 1 }, { i: 3, d: 12 }, ...moves];
    const a = replaySudoku(PUZZLE, noisy);
    const b = replaySudoku(PUZZLE, JSON.parse(JSON.stringify(noisy)) as SudokuMove[]);
    expect(a).toBe(SOLUTION);
    expect(b).toBe(a);
    expect(isSudokuSolved(PUZZLE, a)).toBe(true);
    expect(applyMove(PUZZLE, PUZZLE, { i: 0, d: 9 })).toBe(PUZZLE);
  });
});
