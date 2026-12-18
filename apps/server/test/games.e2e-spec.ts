import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createSchulteLayout, minesBoardFor, type GameSessionStarted } from '@gduthelp/shared/games';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ENV, type Env } from '../src/config/env.js';
import { GamesService } from '../src/games/games.service.js';
import { MailService } from '../src/mail/mail.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** 排行榜的真实数据库测试：开局 → 交卷（服务端回放校验）→ 榜单、校区榜、名次 */
const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const emails: string[] = [];
const codes = new Map<string, string>();

describe('Games leaderboard (real DB)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let games: GamesService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({
        sendLoginCode: async (email: string, code: string) => {
          codes.set(email.toLowerCase(), code);
        },
        sendReminder: async () => true,
      })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app, app.get<Env>(ENV));
    await app.init();
    prisma = app.get(PrismaService);
    games = app.get(GamesService);
  });

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { email: { in: emails } } });
    if (app) await app.close();
  });

  async function makeUser(tag: string, campusId: string | null) {
    const email = `games-${tag}-${RUN_ID}@gduthelp.test`;
    emails.push(email);
    return prisma.user.create({ data: { email, nickname: `玩家${tag}`, campusId } });
  }

  /** 按服务端发的种子，用正确顺序点完舒尔特方格 */
  function schulteTaps(started: GameSessionStarted) {
    const layout = createSchulteLayout(started.seed);
    return Array.from({ length: 25 }, (_, n) => layout.indexOf(n + 1));
  }

  /** 把开局时间往前拨，模拟玩了 seconds 秒 */
  async function backdate(sessionId: string, seconds: number) {
    await prisma.gameSession.update({ where: { id: sessionId }, data: { startedAt: new Date(Date.now() - seconds * 1000) } });
  }

  /** 排行局的局号（练习局没有局号） */
  function idOf(s: GameSessionStarted): string {
    expect(s.sessionId).toEqual(expect.any(String));
    return s.sessionId!;
  }

  /** 按这局种子的扫雷盘把所有安全格依次翻开，每步间隔 step 毫秒；hitFirst 时先踩一颗雷 */
  function minesWin(seed: string, step = 200, hitFirst = false) {
    const board = minesBoardFor(seed);
    const safe = board.mines.flatMap((mine, i) => (mine ? [] : [{ k: 'r' as const, i }]));
    const all = hitFirst ? [{ k: 'r' as const, i: board.mines.indexOf(true) }, ...safe] : safe;
    const moves = all.map((m, n) => ({ ...m, t: n * step }));
    return { moves, ms: moves[moves.length - 1]!.t };
  }

  it('ranks verified times, keeps the best per person and scopes to a campus', async () => {
    const a = await makeUser('a', 'hemc');
    const b = await makeUser('b', 'hemc');
    const c = await makeUser('c', 'longdong');

    const play = async (userId: string, ms: number) => {
      const s = await games.start(userId, 'schulte');
      await backdate(idOf(s), ms / 1000 + 2);
      return games.finish(userId, idOf(s), { taps: schulteTaps(s), mistakes: 0, ms });
    };

    const a1 = await play(a.id, 15_000);
    expect(a1).toMatchObject({ value: 15_000, best: 15_000, isNewBest: true });
    const b1 = await play(b.id, 12_000);
    expect(b1.isNewBest).toBe(true);
    const c1 = await play(c.id, 9_000);
    expect(c1.rank).toBeLessThanOrEqual(b1.rank);
    // 更慢的一局不覆盖最好成绩
    const a2 = await play(a.id, 20_000);
    expect(a2).toMatchObject({ value: 20_000, best: 15_000, isNewBest: false });

    const school = await games.leaderboard(a.id, 'schulte', 'school');
    const values = school.items.map((i) => i.value);
    expect(values).toEqual([...values].sort((x, y) => x - y));
    expect(school.me).toMatchObject({ value: 15_000 });

    const campus = await games.leaderboard(a.id, 'schulte', 'campus');
    expect(campus.scope).toBe('campus');
    expect(campus.items.some((i) => i.nickname === '玩家c')).toBe(false);
    expect(campus.items.find((i) => i.isMe)?.value).toBe(15_000);

    const stats = await games.myStats(a.id);
    expect(stats.find((s) => s.game === 'schulte')).toMatchObject({ value: 15_000 });
  });

  it('rejects a forged result and a second submit of the same session', async () => {
    const u = await makeUser('d', null);
    const s = await games.start(u.id, 'schulte');
    await backdate(idOf(s), 30);
    const swapped = schulteTaps(s);
    [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
    await expect(games.finish(u.id, idOf(s), { taps: swapped, mistakes: 0, ms: 10_000 })).rejects.toMatchObject({ status: 400 });
    expect((await prisma.gameSession.findUniqueOrThrow({ where: { id: idOf(s) } })).status).toBe('rejected');

    const ok = await games.start(u.id, 'schulte');
    await backdate(idOf(ok), 30);
    await games.finish(u.id, idOf(ok), { taps: schulteTaps(ok), mistakes: 0, ms: 10_000 });
    await expect(games.finish(u.id, idOf(ok), { taps: schulteTaps(ok), mistakes: 0, ms: 9_000 })).rejects.toMatchObject({
      status: 409,
    });
  });

  it('gives the whole school one secret seed for a daily challenge and a fresh seed per ranked round', async () => {
    const u = await makeUser('e', null);
    const v = await makeUser('e2', null);
    const daily = await games.start(u.id, 'mines-daily');
    // 不是日期：外人没法自己算出今天这盘
    expect(daily.seed).toMatch(/^[0-9a-f]{16}$/);
    expect(daily.period).toMatch(/^d:\d{4}-\d{2}-\d{2}$/);
    expect((await games.start(v.id, 'mines-daily')).seed).toBe(daily.seed);
    expect((await games.start(u.id, 'sudoku-daily')).seed).not.toBe(daily.seed);

    const m1 = await games.start(u.id, 'mines');
    const m2 = await games.start(u.id, 'mines');
    expect(m1.seed).not.toBe(m2.seed);
    expect([m1.sessionId, m2.sessionId].every(Boolean)).toBe(true);
    const sudoku = await games.start(u.id, 'sudoku');
    expect(sudoku.period).toMatch(/^w:\d{4}-\d{2}-\d{2}$/);
    const g1 = await games.start(u.id, '2048');
    const g2 = await games.start(u.id, '2048');
    expect(g1.seed).not.toBe(g2.seed);
    expect(g1.period).toMatch(/^w:\d{4}-\d{2}-\d{2}$/);
  });

  it('counts every ranked mines round and keeps the fastest', async () => {
    const u = await makeUser('m', null);
    const play = async (step: number) => {
      const s = await games.start(u.id, 'mines');
      const win = minesWin(s.seed, step);
      await backdate(idOf(s), win.ms / 1000 + 2);
      return { win, result: await games.finish(u.id, idOf(s), win) };
    };
    const slow = await play(400);
    const fast = await play(250);
    expect(fast.result).toMatchObject({ value: fast.win.ms, best: fast.win.ms, isNewBest: true });
    expect(fast.win.ms).toBeLessThan(slow.win.ms);
  });

  it('counts only the first daily challenge of the day, with a 10 s penalty per mine', async () => {
    const u = await makeUser('h', null);
    const [first, second] = await Promise.all([games.start(u.id, 'mines-daily'), games.start(u.id, 'mines-daily')]);
    // 同时开两局也只有一局算数
    expect([first.sessionId, second.sessionId].filter(Boolean)).toHaveLength(1);
    const ranked = first.sessionId ? first : second;

    const win = minesWin(ranked.seed, 200, true);
    await backdate(idOf(ranked), win.ms / 1000 + 2);
    const result = await games.finish(u.id, idOf(ranked), win);
    expect(result).toMatchObject({ value: win.ms + 10_000, isNewBest: true, rank: expect.any(Number) });

    const again = await games.start(u.id, 'mines-daily');
    expect(again).toMatchObject({ sessionId: null, seed: ranked.seed, period: ranked.period });
    const stats = await games.myStats(u.id);
    expect(stats.find((s) => s.game === 'mines-daily')).toMatchObject({ value: win.ms + 10_000 });
    // 别的游戏不受影响
    expect((await games.start(u.id, 'sudoku-daily')).sessionId).toEqual(expect.any(String));
    expect((await games.start(u.id, 'mines')).sessionId).toEqual(expect.any(String));
    expect((await games.start(u.id, 'mines')).sessionId).toEqual(expect.any(String));
  });

  it('shows a default nickname (the email prefix) as an anonymous tag', async () => {
    const email = `games-anon-${RUN_ID}@gduthelp.test`;
    emails.push(email);
    const u = await prisma.user.create({ data: { email, nickname: email.split('@')[0]!.slice(0, 20) } });
    const s = await games.start(u.id, 'schulte');
    await backdate(idOf(s), 30);
    await games.finish(u.id, idOf(s), { taps: schulteTaps(s), mistakes: 0, ms: 4_321 });

    const board = await games.leaderboard(u.id, 'schulte', 'school');
    const mine = board.items.find((i) => i.isMe);
    expect(mine?.nickname).toMatch(/^广工同学 #\d{4}$/);
    expect(board.myName).toBe(mine?.nickname);
    expect(board.items.some((i) => i.nickname.includes('games-anon'))).toBe(false);
  });

  it('serves the whole flow over HTTP with a logged-in user', async () => {
    const email = `games-http-${RUN_ID}@gduthelp.test`;
    emails.push(email);
    await request(app.getHttpServer()).post('/api/v1/auth/email-code').send({ email }).expect(200);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('X-Client', 'native')
      .send({ email, code: codes.get(email) })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.data.accessToken as string}` };

    await request(app.getHttpServer()).post('/api/v1/games/schulte/sessions').expect(401);
    await request(app.getHttpServer()).post('/api/v1/games/tetris/sessions').set(auth).expect(400);

    const started = await request(app.getHttpServer()).post('/api/v1/games/schulte/sessions').set(auth).expect(201);
    const s = started.body.data as GameSessionStarted;
    await backdate(idOf(s), 20);
    const finished = await request(app.getHttpServer())
      .post(`/api/v1/games/sessions/${idOf(s)}/finish`)
      .set(auth)
      .send({ taps: schulteTaps(s), mistakes: 0, ms: 11_000 })
      .expect(200);
    expect(finished.body.data).toMatchObject({ value: 11_000, isNewBest: true });

    const board = await request(app.getHttpServer()).get('/api/v1/games/schulte/leaderboard?scope=school').set(auth).expect(200);
    expect(board.body.data.me).toMatchObject({ value: 11_000 });
    // 邮箱登录注册的新用户昵称是邮箱前缀，榜上显示成匿名编号
    expect(board.body.data.myName).toMatch(/^广工同学 #\d{4}$/);
    await request(app.getHttpServer()).get('/api/v1/games/schulte/leaderboard?scope=everyone').set(auth).expect(400);
    // 每日挑战不列名字，没有榜单
    await request(app.getHttpServer()).get('/api/v1/games/mines-daily/leaderboard').set(auth).expect(400);
    const me = await request(app.getHttpServer()).get('/api/v1/games/me').set(auth).expect(200);
    expect(me.body.data.some((x: { game: string }) => x.game === 'schulte')).toBe(true);
  });

  it('does not let one user finish another user\u2019s session', async () => {
    const owner = await makeUser('f', null);
    const other = await makeUser('g', null);
    const s = await games.start(owner.id, 'schulte');
    await expect(games.finish(other.id, idOf(s), { taps: [], mistakes: 0, ms: 1 })).rejects.toMatchObject({ status: 404 });
  });
});
