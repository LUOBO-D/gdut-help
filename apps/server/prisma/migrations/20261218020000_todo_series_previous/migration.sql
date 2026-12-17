-- 重复待办记录「上一期」，并保证同一期最多一个后继。
-- 以前完成→重开→再完成、或两端同时完成，都会多生成一条后继。
-- 只新增一个可空列和唯一索引，现有数据全为 NULL，不会冲突。

-- AlterTable
ALTER TABLE "todos" ADD COLUMN     "previous_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "todos_previous_id_key" ON "todos"("previous_id");

-- AddForeignKey
ALTER TABLE "todos" ADD CONSTRAINT "todos_previous_id_fkey" FOREIGN KEY ("previous_id") REFERENCES "todos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
