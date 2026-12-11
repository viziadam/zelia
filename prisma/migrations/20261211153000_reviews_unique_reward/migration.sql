-- AlterTable
ALTER TABLE "Review" ADD COLUMN "rewardedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Review_orderItemId_key" ON "Review"("orderItemId");
