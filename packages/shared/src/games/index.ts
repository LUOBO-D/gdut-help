/**
 * 课间小游戏的纯逻辑：确定性的引擎、出题和校验。
 * 前端用它来玩，服务端用同一份代码回放校验成绩（排行榜防作弊），所以这里不能有 DOM、Date、Math.random。
 * 通过子路径 `@gduthelp/shared/games` 引用，避免和主入口的名字混在一起。
 */
export * from './rng.js';
export * from './merge-fruits.js';
export * from './merge.js';
export * from './mines.js';
export * from './g2048.js';
export * from './sudoku.js';
export * from './schulte.js';
export * from './leaderboard.js';
