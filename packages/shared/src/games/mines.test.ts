import { describe, expect, it } from 'vitest';
import {
  boardClicks,
  chordCell,
  flagsLeft,
  generateBoard,
  MINES_CLICK_BAND,
  MINES_COLS,
  MINES_COUNT,
  MINES_ROWS,
  minesBoardFor,
  minesSeedKey,
  neighborsOf,
  revealCell,
  solvableWithoutGuessing,
  startPlay,
  toggleFlag,
  type MinesBoard,
  type MinesPlay,
} from './mines.js';

/** 手工小盘面：3×3，只有右下角一颗雷 */
function tinyBoard(): MinesBoard {
  const mines = [false, false, false, false, false, false, false, false, true];
  const counts = mines.map((_, idx) => neighborsOf(3, 3, idx).filter((k) => mines[k]).length);
  return { cols: 3, rows: 3, mineCount: 1, mines, counts, start: 0, clicks: 0, attempt: 0, noGuess: true };
}

/** 全部未翻开、未插旗的进行中局面 */
function closedPlay(opened: number[] = []): MinesPlay {
  const cells = new Array<boolean>(9).fill(false);
  for (const idx of opened) cells[idx] = true;
  return {
    opened: cells,
    flagged: new Array<boolean>(9).fill(false),
    blasted: new Array<boolean>(9).fill(false),
    hits: 0,
    status: 'playing',
    exploded: -1,
    moves: 0,
  };
}

describe('minesweeper boards', () => {
  it('gives the same board for the same seed', () => {
    const a = minesBoardFor('2f9c41d07ab3e655');
    const b = minesBoardFor('2f9c41d07ab3e655');
    expect(b.mines).toEqual(a.mines);
    expect(b.start).toBe(a.start);
    expect(minesBoardFor('07ab3e6552f9c41d').mines).not.toEqual(a.mines);
    expect(minesSeedKey('abc')).toBe('youhelp:mines:abc');
  });

  it('has the right size, mine count and a safe zero start', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const board = minesBoardFor(seed);
      expect(board.mines).toHaveLength(MINES_COLS * MINES_ROWS);
      expect(board.mines.filter(Boolean)).toHaveLength(MINES_COUNT);
      expect(board.mines[board.start]).toBe(false);
      expect(board.counts[board.start]).toBe(0);
    }
  });

  it('only hands out boards of the same difficulty that need no guessing', () => {
    const [lo, hi] = MINES_CLICK_BAND;
    let slowest = 0;
    let total = 0;
    for (let k = 0; k < 60; k++) {
      const t = performance.now();
      const board = minesBoardFor(`seed-${k}`);
      const ms = performance.now() - t;
      slowest = Math.max(slowest, ms);
      total += ms;
      expect(board.noGuess).toBe(true);
      expect(solvableWithoutGuessing(board)).toBe(true);
      expect(board.clicks).toBe(boardClicks(board));
      expect(board.clicks).toBeGreaterThanOrEqual(lo);
      expect(board.clicks).toBeLessThanOrEqual(hi);
    }
    console.info(`扫雷 60 盘：单盘平均 ${(total / 60).toFixed(2)}ms，最慢 ${slowest.toFixed(2)}ms`);
    expect(slowest).toBeLessThan(200);
  });

  it('varies a lot in difficulty without the band', () => {
    const clicks = Array.from({ length: 60 }, (_, k) => generateBoard(minesSeedKey(`seed-${k}`)).clicks);
    expect(Math.max(...clicks) - Math.min(...clicks)).toBeGreaterThan(MINES_CLICK_BAND[1] - MINES_CLICK_BAND[0]);
  });

  it('counts the clicks still needed after the start area', () => {
    // 整盘只有一片空白区：开局全部翻开，不用再点
    expect(boardClicks(tinyBoard())).toBe(0);
    // 中间是雷：四个角各自只能单独点开，四条边上的格子也一样
    const mines = [false, false, false, false, true, false, false, false, false];
    const counts = mines.map((_, idx) => neighborsOf(3, 3, idx).filter((k) => mines[k]).length);
    expect(boardClicks({ cols: 3, rows: 3, mines, counts, start: -1 })).toBe(8);
  });

  it('opens the starting area at the beginning', () => {
    const board = minesBoardFor('2f9c41d07ab3e655');
    const play = startPlay(board);
    expect(play.opened[board.start]).toBe(true);
    expect(play.opened.filter(Boolean).length).toBeGreaterThan(1);
    expect(play.opened.some((o, idx) => o && board.mines[idx])).toBe(false);
    expect(play.hits).toBe(0);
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

describe('daily challenge rules (forgiving)', () => {
  it('keeps playing after a mine and counts the hit', () => {
    const board = tinyBoard();
    const hit = revealCell(board, closedPlay([4]), 8, true);
    expect(hit.status).toBe('playing');
    expect(hit.hits).toBe(1);
    expect(hit.blasted[8]).toBe(true);
    // 踩过的雷算已知的雷：剩余雷数减一，不能再点、不能插旗
    expect(flagsLeft(board, hit)).toBe(0);
    expect(revealCell(board, hit, 8, true)).toBe(hit);
    expect(toggleFlag(hit, 8)).toBe(hit);
    // 踩过的雷也算作数字周围的旗，可以快速翻开
    const won = chordCell(board, hit, 4, true);
    expect(won.status).toBe('won');
    expect(won.hits).toBe(1);
    expect(won.flagged[8]).toBe(false);
  });

  it('opens the safe cells of a wrong chord and counts every mine hit', () => {
    const board = tinyBoard();
    const after = chordCell(board, toggleFlag(closedPlay([4]), 0), 4, true);
    expect(after.hits).toBe(1);
    expect(after.blasted[8]).toBe(true);
    expect(after.status).toBe('won');
  });
});
