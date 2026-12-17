import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DEFAULT_CAMPUS_ID,
  DEFAULT_GLOBAL_AVG,
  ErrorCode,
  addDays,
  computeBayesScore,
  computeWeeklyHeat,
  today,
  type DimensionAverages,
  type MerchantCategory,
  type MerchantReviewsResponse,
  type RankedMerchant,
  type RankingResponse,
  type RankingType,
  type Review,
  type ReviewInput,
} from '@gduthelp/shared';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { toMerchant } from '../merchant/merchant.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Tx = Prisma.TransactionClient;

/** 每个榜单展示的商家数 */
const RANKING_SIZE = 50;

const INCLUDE_DISHES = {
  dishes: {
    where: { status: 'visible' as const },
    orderBy: { createdAt: 'asc' as const },
  },
};

@Injectable()
export class ReviewService {
  constructor(private readonly prisma: PrismaService) {}

  /** 榜单：综合榜 / 分类榜（按贝叶斯分） / 本周热门（按 7 天互动热度） */
  async getRankings(opts: {
    type: RankingType;
    campusId?: string;
    category?: MerchantCategory;
    now?: Date;
  }): Promise<RankingResponse> {
    const campusId = opts.campusId || DEFAULT_CAMPUS_ID;
    const category = opts.type === 'category' ? opts.category : undefined;

    // 先在全部符合条件的商家里排名（只取排序要用的字段），再只为前 50 名加载完整资料。
    // 以前先任取 100 家再排序，商家超过 100 家时榜单会漏掉真正的高分店
    const candidates = await this.prisma.merchant.findMany({
      where: { campusId, status: 'approved', ...(category ? { category } : {}) },
      select: { id: true, name: true, bayesScore: true, ratingCount: true, ratingAvg: true },
    });

    if (opts.type === 'weekly') {
      const now = opts.now ?? new Date();
      const sinceDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const sinceDayStr = addDays(today(now), -7);
      const ids = candidates.map((m) => m.id);

      // 评价和采纳分别按商家汇总，再合并计算热度
      const [reviewStats, feedbackStats] = ids.length
        ? await Promise.all([
            this.prisma.review.groupBy({
              by: ['merchantId'],
              where: { merchantId: { in: ids }, status: 'visible', createdAt: { gte: sinceDate } },
              _count: { _all: true },
              _sum: { likeCount: true },
            }),
            this.prisma.mealFeedback.groupBy({
              by: ['merchantId'],
              where: { merchantId: { in: ids }, action: 'accepted', date: { gte: sinceDayStr } },
              _count: { _all: true },
            }),
          ])
        : [[], []];

      const stats = new Map<string, { reviews: number; likes: number; accepted: number }>();
      for (const r of reviewStats) {
        stats.set(r.merchantId, { reviews: r._count._all, likes: r._sum.likeCount ?? 0, accepted: 0 });
      }
      for (const f of feedbackStats) {
        const s = stats.get(f.merchantId) ?? { reviews: 0, likes: 0, accepted: 0 };
        s.accepted = f._count._all;
        stats.set(f.merchantId, s);
      }

      const ranked = candidates
        .map((m) => ({ m, weeklyHeat: computeWeeklyHeat(stats.get(m.id) ?? { reviews: 0, likes: 0, accepted: 0 }) }))
        .sort(
          (a, b) =>
            (b.weeklyHeat ?? 0) - (a.weeklyHeat ?? 0) ||
            b.m.bayesScore - a.m.bayesScore ||
            b.m.ratingCount - a.m.ratingCount,
        )
        .slice(0, RANKING_SIZE);
      const full = await this.loadMerchants(ranked.map((x) => x.m.id));
      const items: RankedMerchant[] = ranked
        .filter((x) => full.has(x.m.id))
        .map((x, idx) => ({ rank: idx + 1, merchant: toMerchant(full.get(x.m.id)!), weeklyHeat: x.weeklyHeat }));

      return { type: opts.type, items };
    }

    const top = [...candidates]
      .sort(
        (a, b) =>
          b.bayesScore - a.bayesScore ||
          b.ratingCount - a.ratingCount ||
          b.ratingAvg - a.ratingAvg ||
          a.name.localeCompare(b.name, 'zh-CN'),
      )
      .slice(0, RANKING_SIZE);
    const full = await this.loadMerchants(top.map((m) => m.id));
    const items: RankedMerchant[] = top
      .filter((m) => full.has(m.id))
      .map((m, idx) => ({ rank: idx + 1, merchant: toMerchant(full.get(m.id)!) }));

    return { type: opts.type, items };
  }

  /** 为上榜商家加载完整资料（含菜品），按 id 索引 */
  private async loadMerchants(ids: string[]) {
    const rows = await this.prisma.merchant.findMany({ where: { id: { in: ids } }, include: INCLUDE_DISHES });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** 查看某商家的评价流、四维平均分以及当前用户的评价 */
  async listForMerchant(merchantId: string, viewerId: string): Promise<MerchantReviewsResponse> {
    const merchant = await this.prisma.merchant.findUnique({ where: { id: merchantId }, select: { id: true } });
    if (!merchant) throw new AppException(ErrorCode.NOT_FOUND, '商家不存在', HttpStatus.NOT_FOUND);

    const rows = await this.prisma.review.findMany({
      where: { merchantId, status: 'visible' },
      include: {
        user: { select: { nickname: true } },
        likes: { where: { userId: viewerId }, select: { userId: true } },
      },
      orderBy: [{ likeCount: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
    });

    const reviews: Review[] = rows.map((r) => ({
      id: r.id,
      merchantId: r.merchantId,
      // 脱敏隔离：不对其他用户暴露他人内部 userId，防止跨模块用户画像关联
      userId: r.userId === viewerId ? r.userId : '',
      authorNickname: r.user.nickname,
      scoreTaste: r.scoreTaste,
      scoreValue: r.scoreValue,
      scoreEnv: r.scoreEnv,
      scoreSpeed: r.scoreSpeed,
      scoreOverall: r.scoreOverall,
      content: r.content,
      likeCount: r.likeCount,
      likedByMe: r.likes.length > 0,
      isMine: r.userId === viewerId,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    let dimensions: DimensionAverages | null = null;
    if (rows.length > 0) {
      const round1 = (sum: number) => Math.round((sum / rows.length) * 10) / 10;
      dimensions = {
        taste: round1(rows.reduce((s, r) => s + r.scoreTaste, 0)),
        value: round1(rows.reduce((s, r) => s + r.scoreValue, 0)),
        env: round1(rows.reduce((s, r) => s + r.scoreEnv, 0)),
        speed: round1(rows.reduce((s, r) => s + r.scoreSpeed, 0)),
      };
    }

    const myReview = reviews.find((r) => r.isMine) ?? null;
    return { reviews, myReview, dimensions };
  }

  /** 写评价或覆盖更新自己的评价，并在事务中原子重算商家均分与贝叶斯排名分 */
  async upsertReview(userId: string, merchantId: string, input: ReviewInput): Promise<Review> {
    const merchant = await this.prisma.merchant.findUnique({ where: { id: merchantId }, select: { id: true, status: true } });
    if (!merchant || merchant.status === 'rejected') {
      throw new AppException(ErrorCode.NOT_FOUND, '商家不存在', HttpStatus.NOT_FOUND);
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.review.upsert({
        where: { userId_merchantId: { userId, merchantId } },
        create: {
          userId,
          merchantId,
          scoreOverall: input.scoreOverall,
          scoreTaste: input.scoreTaste,
          scoreValue: input.scoreValue,
          scoreEnv: input.scoreEnv,
          scoreSpeed: input.scoreSpeed,
          content: input.content,
        },
        update: {
          scoreOverall: input.scoreOverall,
          scoreTaste: input.scoreTaste,
          scoreValue: input.scoreValue,
          scoreEnv: input.scoreEnv,
          scoreSpeed: input.scoreSpeed,
          content: input.content,
          status: 'visible',
        },
        include: {
          user: { select: { nickname: true } },
          likes: { where: { userId }, select: { userId: true } },
        },
      });
      await this.recalculateMerchantScore(tx, merchantId);
      return saved;
    });

    return {
      id: row.id,
      merchantId: row.merchantId,
      userId: row.userId,
      authorNickname: row.user.nickname,
      scoreTaste: row.scoreTaste,
      scoreValue: row.scoreValue,
      scoreEnv: row.scoreEnv,
      scoreSpeed: row.scoreSpeed,
      scoreOverall: row.scoreOverall,
      content: row.content,
      likeCount: row.likeCount,
      likedByMe: row.likes.length > 0,
      isMine: true,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async deleteMyReview(userId: string, merchantId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.review.findUnique({ where: { userId_merchantId: { userId, merchantId } } });
      if (!existing) throw new AppException(ErrorCode.NOT_FOUND, '你还没有评价过这家店', HttpStatus.NOT_FOUND);
      await tx.review.delete({ where: { id: existing.id } });
      await this.recalculateMerchantScore(tx, merchantId);
    });
  }

  async toggleLike(userId: string, reviewId: string): Promise<{ liked: boolean; likeCount: number }> {
    return this.prisma.$transaction(async (tx) => {
      const review = await tx.review.findUnique({ where: { id: reviewId }, select: { id: true, status: true } });
      if (!review || review.status !== 'visible') {
        throw new AppException(ErrorCode.NOT_FOUND, '评价不存在', HttpStatus.NOT_FOUND);
      }
      const existing = await tx.reviewLike.findUnique({ where: { reviewId_userId: { reviewId, userId } } });
      if (existing) {
        await tx.reviewLike.delete({ where: { reviewId_userId: { reviewId, userId } } });
      } else {
        await tx.reviewLike.create({ data: { reviewId, userId } });
      }
      const likeCount = await tx.reviewLike.count({ where: { reviewId } });
      await tx.review.update({ where: { id: reviewId }, data: { likeCount } });
      return { liked: !existing, likeCount };
    });
  }

  private recalculateMerchantScore(tx: Tx, merchantId: string) {
    return recalculateMerchantScore(tx, merchantId);
  }
}

/**
 * 按当前可见评价重算一家商家的均分、评分人数和贝叶斯分。
 * 删评、改评和注销评价人时都必须在同一事务里调用，保证计数与明细一致。
 */
export async function recalculateMerchantScore(tx: Tx, merchantId: string): Promise<void> {
  const [merchantAgg, globalAgg] = await Promise.all([
    tx.review.aggregate({
      where: { merchantId, status: 'visible' },
      _count: { _all: true },
      _sum: { scoreOverall: true },
      _avg: { scoreOverall: true },
    }),
    tx.review.aggregate({
      where: { status: 'visible' },
      _avg: { scoreOverall: true },
    }),
  ]);

  const count = merchantAgg._count._all;
  const sum = merchantAgg._sum.scoreOverall ?? 0;
  const avg = count > 0 ? Math.round((merchantAgg._avg.scoreOverall ?? 0) * 100) / 100 : 0;
  const globalAvg = globalAgg._avg.scoreOverall ?? DEFAULT_GLOBAL_AVG;
  const bayes = computeBayesScore(sum, count, globalAvg);

  await tx.merchant.update({
    where: { id: merchantId },
    data: { ratingAvg: avg, ratingCount: count, bayesScore: bayes },
  });
}
