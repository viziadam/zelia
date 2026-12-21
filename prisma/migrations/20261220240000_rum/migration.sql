-- CreateTable
CREATE TABLE "RumBucket" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "pageType" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "bucket" INTEGER NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RumBucket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RumBucket_day_idx" ON "RumBucket"("day");

-- CreateIndex
CREATE UNIQUE INDEX "RumBucket_day_metric_pageType_device_bucket_key" ON "RumBucket"("day", "metric", "pageType", "device", "bucket");
