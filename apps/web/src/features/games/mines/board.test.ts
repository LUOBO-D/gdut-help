import { describe, expect, it } from 'vitest';
import {
  chordCell,
  dailySeedKey,
  flagsLeft,
  generateBoard,
  MINES_COLS,
  MINES_COUNT,
  MINES_ROWS,
  neighborsOf,
  revealCell,
  solvableWithoutGuessing,
  startPlay,
  toggleFlag,
  type MinesBoard,
  type MinesPlay,
} from './board';

/** 手工小盘面：3×3，只有右下角一颗雷 */
function tinyBoard(): MinesBoard {
  const mines = [false, false, false, false, false, false, false, false, true];
  const counts = mines.map((_, idx) => neighborsOf(3, 3, idx).filter((k) => mines[k]).length);
  return { cols: 3, rows: 3, mineCount: 1, mines, counts, start: 0, attempt: 0, noGuess: true };
}

/** 全部未翻开、未插旗的进行中局面 */
function closedPlay(opened: number[] = []): MinesPlay {
  const cells = new Array<boolean>(9).fill(false);
  for (const idx of opened) cells[idx] = true;
  return { opened: cells, flagged: new Array<boolean>(9).fill(false), status: 'playing', exploded: -1, moves: 0 };
}

describe('daily minesweeper board', () => {
  it('is the same board for everyone on the same day', () => {
    const a = generateBoard(dailySeedKey('2026-12-18'));
    const b = generateBoard(dailySeedKey('2026-12-18'));
    expect(b.mines).toEqual(a.mines);
    expect(b.start).toBe(a.start);
    const other = generateBoard(dailySeedKey('2026-12-19'));
    expect(other.mines).not.toEqual(a.mines);
  });

  it('has the right size, mine count and a safe zero start', () => {
    for (const date of ['2026-12-18', '2027-01-01', '2027-03-15', '2027-06-30']) {
      const board = generateBoard(dailySeedKey(date));
      expect(board.mines).toHaveLength(MINES_COLS * MINES_ROWS);
      expect(board.mines.filter(Boolean)).toHaveLength(MINES_COUNT);
      expect(board.mines[board.start]).toBe(false);
      expect(board.counts[board.start]).toBe(0);
    }
  });

  it('only hands out boards that can be finished without guessing', () => {
    let checked = 0;
    for (let day = 1; day <= 28; day++) {
      const board = generateBoard(dailySeedKey(`2027-02-${String(day).padStart(2, '0')}`));
      expect(board.noGuess).toBe(true);
      expect(solvableWithoutGuessing(board)).toBe(true);
      checked += 1;
    }
    expect(checked).toBe(28);
  });

  it('opens the starting area at the beginning', () => {
    const board = generateBoard(dailySeedKey('2026-12-18'));
    const play = startPlay(board);
    expect(play.opened[board.start]).toBe(true);
    expect(play.opened.filter(Boolean).length).toBeGreaterThan(1);
    expect(play.opened.some((o, idx) => o && board.mines[idx])).toBe(false);
  });
});

describe('minesweeper play', () => {
  it('flood-opens zeros and wins when every safe cell is open', () => {
    const board = tinyBoard();
    let play = startPlay(board);
    // 左上角是 0，蔓延后除了右下角的雷，其余 8 格全部翻开，直接通关
    expect(play.opened.filter(Boolean)).toHaveLength(8);
    expect(play.status).toBe('won');
    expect(play.flagged[8]).toBe(true);
    play = revealCell(board, play, 8);
    expect(play.status).toBe('won');
  });

  it('loses when a mine is opened', () => {
    const board = tinyBoard();
    const after = revealCell(board, closedPlay(), 8);
    expect(after.status).toBe('lost');
    expect(after.exploded).toBe(8);
  });

  it('does not open flagged cells and counts flags', () => {
    const board = tinyBoard();
    const play = closedPlay();
    expect(flagsLeft(board, play)).toBe(1);
    const flagged = toggleFlag(play, 8);
    expect(flagsLeft(board, flagged)).toBe(0);
    expect(revealCell(board, flagged, 8)).toBe(flagged);
    expect(toggleFlag(flagged, 8).flagged[8]).toBe(false);
  });

  it('chords around a number when the flags match', () => {
    const board = tinyBoard();
    const play = closedPlay([4]); // 只翻开中间的 1
    // 旗数不对时不动
    expect(chordCell(board, play, 4)).toBe(play);
    const done = chordCell(board, toggleFlag(play, 8), 4);
    expect(done.status).toBe('won');
    // 插错旗会踩雷
    const wrong = chordCell(board, toggleFlag(play, 0), 4);
    expect(wrong.status).toBe('lost');
    expect(wrong.exploded).toBe(8);
  });
});
