import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import type { AuthUser } from '../src/auth/auth.decorators.js';
import { MailService } from '../src/mail/mail.service.js';
import { MerchantService } from '../src/merchant/merchant.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ReviewService } from '../src/review/review.service.js';
import { UsersService } from '../src/users/users.service.js';

/**
 * 针对 2026-12 架构评审提出的问题的真实数据库回归测试。
 * 每个用例自建数据（邮箱带 RUN_ID），结束后按邮箱清理，不依赖其他测试的数据。
 */
const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAMPUS = `e2e-campus-${RUN_ID}`;
const emails: string[] = [];

function emailOf(tag: string): string {
  const email = `rf-${tag}-${RUN_ID}@gduthelp.test`;
  emails.push(email);
  return email;
}

const stars = { scoreOverall: 4, scoreTaste: 4, scoreValue: 4, scoreEnv: 4, scoreSpeed: 4 };

describe('Review fixes (real DB)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let users: UsersService;
  let reviews: ReviewService;
  let merchants: MerchantService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendLoginCode: async () => {}, sendReminder: async () => true })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    await app.init();
    prisma = app.get(PrismaService);
    users = app.get(UsersService);
    reviews = app.get(ReviewService);
    merchants = app.get(MerchantService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.merchant.deleteMany({ where: { campusId: CAMPUS } });
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
    }
    if (app) await app.close();
  });

  async function makeUser(tag: string) {
    const email = emailOf(tag);
    const row = await prisma.user.create({ data: { email, nickname: tag } });
    const auth: AuthUser = { id: row.id, email, role: 'user' } as AuthUser;
    return { ...row, auth };
  }

  async function makeMerchant(submittedBy: string, name: string, status: 'approved' | 'pending' = 'approved') {
    return prisma.merchant.create({
      data: { name, category: 'restaurant', campusId: CAMPUS, locationText: '测试楼', priceAvg: 15, submittedBy, status },
    });
  }

  describe('01 注销账号时保护他人的贡献', () => {
    it('keeps public merchants, other users’ reviews and dishes, and fixes counts', async () => {
      const a = await makeUser('a01');
      const b = await makeUser('b01');
      const merchantA = await makeMerchant(a.id, `A 的店 ${RUN_ID}`);
      const merchantB = await makeMerchant(b.id, `B 的店 ${RUN_ID}`);
      const pendingA = await makeMerchant(a.id, `A 待审核 ${RUN_ID}`, 'pending');

      await reviews.upsertReview(b.id, merchantA.id, { ...stars, content: 'B 评 A 的店' });
      const reviewByA = await reviews.upsertReview(a.id, merchantB.id, { ...stars, scoreOverall: 2, content: 'A 评 B 的店' });
      const reviewByB2 = await prisma.review.findUniqueOrThrow({ where: { userId_merchantId: { userId: b.id, merchantId: merchantA.id } } });
      await reviews.toggleLike(a.id, reviewByB2.id);
      const dishByB = await prisma.dish.create({ data: { merchantId: merchantA.id, name: 'B 补的菜', submittedBy: b.id } });
      const dishByA = await prisma.dish.create({ data: { merchantId: merchantB.id, name: 'A 补的菜', submittedBy: a.id } });
      expect(reviewByA.id).toBeTruthy();

      await users.deleteAccount(a.id, a.email);

      // A 提交的已上架商家保留，提交人置空；B 的评价和菜品都还在
      const keptA = await prisma.merchant.findUnique({ where: { id: merchantA.id } });
      expect(keptA).not.toBeNull();
      expect(keptA!.submittedBy).toBeNull();
      expect(await prisma.review.count({ where: { merchantId: merchantA.id, userId: b.id } })).toBe(1);
      expect(await prisma.dish.count({ where: { id: dishByB.id } })).toBe(1);

      // A 在 B 的店补的菜作为公共内容保留
      const keptDish = await prisma.dish.findUnique({ where: { id: dishByA.id } });
      expect(keptDish?.submittedBy).toBeNull();

      // A 的待审核草稿随账号删除
      expect(await prisma.merchant.count({ where: { id: pendingA.id } })).toBe(0);

      // A 对 B 的店的评价删除后，B 的店的计数与明细一致
      const mb = await prisma.merchant.findUniqueOrThrow({ where: { id: merchantB.id } });
      const visible = await prisma.review.count({ where: { merchantId: merchantB.id, status: 'visible' } });
      expect(mb.ratingCount).toBe(visible);
      expect(mb.ratingCount).toBe(0);
      expect(mb.ratingAvg).toBe(0);

      // A 点过的赞撤掉后，点赞数与明细一致
      const liked = await prisma.review.findUniqueOrThrow({ where: { id: reviewByB2.id } });
      expect(liked.likeCount).toBe(await prisma.reviewLike.count({ where: { reviewId: reviewByB2.id } }));
      expect(liked.likeCount).toBe(0);
    });

    it('does not let a submitter delete a merchant that others have contributed to', async () => {
      const a = await makeUser('a01b');
      const b = await makeUser('b01b');
      const merchant = await makeMerchant(a.id, `A 的店2 ${RUN_ID}`);
      await reviews.upsertReview(b.id, merchant.id, { ...stars, content: 'B 的评价' });

      await expect(merchants.remove(a.auth, merchant.id)).rejects.toMatchObject({ status: 403 });
      expect(await prisma.review.count({ where: { merchantId: merchant.id } })).toBe(1);

      // 没有他人贡献的商家，提交人仍可自己删除
      const lonely = await makeMerchant(a.id, `A 的空店 ${RUN_ID}`);
      await merchants.remove(a.auth, lonely.id);
      expect(await prisma.merchant.count({ where: { id: lonely.id } })).toBe(0);
    });
  });
});
