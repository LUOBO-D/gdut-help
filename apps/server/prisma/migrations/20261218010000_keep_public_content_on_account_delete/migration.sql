-- 提交人注销时，已上架的商家和公共菜品作为公共内容保留，只把提交人置空。
-- 以前是级联删除：A 注销会连带删掉 A 提交的商家，以及 B、C 在这家店的评价、菜品和用餐反馈。
-- 只放宽约束（列改为可空、外键改为 SET NULL），不改任何现有数据，回退应用版本时也无需回退本迁移。

-- DropForeignKey
ALTER TABLE "dishes" DROP CONSTRAINT "dishes_submitted_by_fkey";

-- DropForeignKey
ALTER TABLE "merchants" DROP CONSTRAINT "merchants_submitted_by_fkey";

-- AlterTable
ALTER TABLE "dishes" ALTER COLUMN "submitted_by" DROP NOT NULL;

-- AlterTable
ALTER TABLE "merchants" ALTER COLUMN "submitted_by" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
