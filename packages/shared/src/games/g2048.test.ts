import { describe, expect, it } from 'vitest';
import {
  boardValues,
  create2048,
  fromValues,
  isG2048State,
  move2048,
  replay2048,
  type Dir,
  type G2048State,
  type MoveResult,
} from './g2048.js';

/** 去掉这一步新生成的砖块，只看移动和合并本身 */
function withoutSpawn(result: MoveResult): number[] {
  return result.state.board.map((t) => (t && t.id !== result.spawned ? t.value : 0));
}

/** 第一行摆 row，其他格子留空，向 dir 走一步，返回第一行 */
function moveRow(row: number[], dir: Dir): { row: number[]; gained: number } {
  const result = move2048(fromValues([...row, ...Array(12).fill(0)]), dir);
  return { row: withoutSpawn(result).slice(0, 4), gained: result.gained };
}

/** 固定一个打法一直走：依次试 L D R U，第一个有效的就走 */
function autoplay(seed: string, maxSteps: number): { state: G2048State; log: string } {
  let state = create2048(seed);
  let log = '';
  const order: Dir[] = ['L', 'D', 'R', 'U'];
  for (let i = 0; i < maxSteps && !state.over; i++) {
    for (const d of order) {
      const r = move2048(state, d);
      log += d;
      if (r.moved) {
        state = r.state;
        break;
      }
    }
  }
  return { state, log };
}

describe('2048 merge rules', () => {
  it.each([
    [[2, 2, 2, 2], [4, 4, 0, 0], 8],
    [[2, 2, 4, 0], [4, 4, 0, 0], 4],
    [[2, 0, 0, 2], [4, 0, 0, 0], 4],
    [[4, 4, 8, 8], [8, 16, 0, 0], 24],
    [[2, 4, 8, 16], [2, 4, 8, 16], 0],
    [[0, 0, 0, 2], [2, 0, 0, 0], 0],
    [[2, 2, 2, 0], [4, 2, 0, 0], 4],
    [[8, 0, 8, 8], [16, 8, 0, 0], 16],
  ])('left %j -> %j', (row, expected, gained) => {
    const r = moveRow(row, 'L');
    expect(r.row).toEqual(expected);
    expect(r.gained).toBe(gained);
  });

  it('right merges from the right edge', () => {
    expect(moveRow([2, 2, 2, 0], 'R').row).toEqual([0, 0, 2, 4]);
    expect(moveRow([2, 2, 2, 2], 'R').row).toEqual([0, 0, 4, 4]);
  });

  it('up and down work on columns', () => {
    const col = fromValues([2, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0]);
    const up = withoutSpawn(move2048(col, 'U'));
    expect([up[0], up[4], up[8], up[12]]).toEqual([4, 8, 0, 0]);
    const down = withoutSpawn(move2048(col, 'D'));
    expect([down[0], down[4], down[8], down[12]]).toEqual([0, 0, 4, 8]);
  });

  it('keeps tile ids while sliding and reports merges', () => {
    const s = fromValues([0, 2, 0, 2, ...Array(12).fill(0)]);
    const [a, b] = [s.board[1]!.id, s.board[3]!.id];
    const r = move2048(s, 'L');
    expect(r.state.board[0]).toEqual({ id: a, value: 4 });
    expect(r.merged).toEqual([a]);
    expect(r.absorbed).toEqual([{ id: b, value: 2, to: 0 }]);
    expect(r.state.score).toBe(4);
  });

  it('invalid move changes nothing and spawns nothing', () => {
    const s = fromValues([2, 4, 0, 0, 8, 0, 0, 0, ...Array(8).fill(0)]);
    const r = move2048(s, 'L');
    expect(r.moved).toBe(false);
    expect(r.gained).toBe(0);
    expect(r.spawned).toBeNull();
    expect(r.state).toBe(s);
  });

  it('valid move spawns exactly one 2 or 4 in an empty cell', () => {
    const s = fromValues([0, 2, ...Array(14).fill(0)]);
    const r = move2048(s, 'L');
    const tiles = r.state.board.filter((t) => t !== null);
    expect(tiles).toHaveLength(2);
    const spawned = tiles.find((t) => t.id === r.spawned)!;
    expect([2, 4]).toContain(spawned.value);
    expect(r.state.moves).toBe('L');
  });

  it('does not mutate the input state', () => {
    const s = create2048('immut');
    const before = JSON.stringify(s);
    move2048(s, 'L');
    move2048(s, 'R');
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('2048 game over and win', () => {
  it('detects game over after the last move', () => {
    // 走完右移后填满且无相邻相同
    const s = fromValues([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 0, 8]);
    expect(s.over).toBe(false);
    const r = move2048(s, 'R');
    expect(r.moved).toBe(true);
    expect(r.state.board.every((t) => t !== null)).toBe(true);
    const spawned = r.state.board.findIndex((t) => t?.id === r.spawned);
    expect(spawned).toBe(12);
    // 新块是 2 时下面一格（2）可合并、是 4 时右边（4）可合并……这两种都不算结束；只验证判定与 canMove 一致
    const values = boardValues(r.state);
    const stuck = values.every((v, i) => {
      const right = i % 4 < 3 ? values[i + 1] : -1;
      const down = i < 12 ? values[i + 4] : -1;
      return v !== right && v !== down;
    });
    expect(r.state.over).toBe(stuck);
  });

  it('full board with no neighbours equal is over, and moves are ignored', () => {
    const s = fromValues([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]);
    expect(s.over).toBe(true);
    for (const d of ['U', 'D', 'L', 'R'] as Dir[]) expect(move2048(s, d).moved).toBe(false);
  });

  it('full board with an equal pair is not over', () => {
    const s = fromValues([2, 2, 4, 8, 4, 8, 16, 32, 8, 16, 32, 64, 16, 32, 64, 128]);
    expect(s.over).toBe(false);
    expect(move2048(s, 'L').moved).toBe(true);
  });

  it('marks won at 2048 and keeps playing', () => {
    const s = fromValues([1024, 1024, ...Array(14).fill(0)]);
    const r = move2048(s, 'L');
    expect(r.state.won).toBe(true);
    expect(r.state.maxTile).toBe(2048);
    expect(r.state.over).toBe(false);
  });
});

describe('2048 determinism and replay', () => {
  it('starts with two tiles, deterministic per seed', () => {
    const a = create2048('seed-a');
    expect(a.board.filter((t) => t !== null)).toHaveLength(2);
    expect(create2048('seed-a')).toEqual(a);
    expect(create2048(12345)).toEqual(create2048(12345));
  });

  it('spawns are deterministic: same seed and moves give the same board', () => {
    const seq: Dir[] = ['L', 'U', 'R', 'D', 'L', 'L', 'U'];
    const run = () => seq.reduce((s, d) => move2048(s, d).state, create2048('det'));
    expect(run()).toEqual(run());
  });

  it('different seeds give different games', () => {
    const boards = new Set<string>();
    for (let i = 0; i < 20; i++) boards.add(JSON.stringify(boardValues(autoplay(`s${i}`, 30).state)));
    expect(boards.size).toBeGreaterThan(15);
  });

  it('spawn distribution is roughly 90% twos', () => {
    let twos = 0;
    let total = 0;
    for (let i = 0; i < 2000; i++) {
      for (const t of create2048(i).board) {
        if (!t) continue;
        total += 1;
        if (t.value === 2) twos += 1;
      }
    }
    expect(twos / total).toBeGreaterThan(0.86);
    expect(twos / total).toBeLessThan(0.94);
  });

  it('replay2048 matches stepping move2048, including invalid moves', () => {
    for (const seed of ['r1', 'r2', 'r3', 777]) {
      const { state, log } = autoplay(String(seed), 2000);
      const replay = replay2048(String(seed), log);
      expect(replay).toEqual({
        score: state.score,
        maxTile: state.maxTile,
        over: state.over,
        validMoves: state.moves.length,
      });
      // 只用有效移动记录回放结果也一样
      expect(replay2048(String(seed), state.moves)).toEqual(replay);
    }
  });

  it('replay ignores junk characters and everything after game over', () => {
    const { state, log } = autoplay('end', 5000);
    expect(state.over).toBe(true);
    const base = replay2048('end', log);
    expect(replay2048('end', `${log}LLLLRRRRUUDD`)).toEqual(base);
    expect(replay2048('end', log.split('').join('x '))).toEqual(base);
  });

  it('replay on a fresh game with only invalid moves counts zero', () => {
    const r = replay2048('x', '');
    expect(r.validMoves).toBe(0);
    expect(r.over).toBe(false);
  });

  it('state survives a JSON round trip', () => {
    const { state } = autoplay('json', 50);
    const copy = JSON.parse(JSON.stringify(state)) as unknown;
    expect(isG2048State(copy)).toBe(true);
    expect(move2048(copy as G2048State, 'L')).toEqual(move2048(state, 'L'));
    expect(isG2048State({ ...state, board: [] })).toBe(false);
  });
});
