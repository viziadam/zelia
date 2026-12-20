-- AlterTable
ALTER TABLE "Order" ADD COLUMN "utmSource" TEXT,
ADD COLUMN "utmMedium" TEXT,
ADD COLUMN "utmCampaign" TEXT,
ADD COLUMN "channel" TEXT;

-- CreateTable
CREATE TABLE "MetricDaily" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "dims" JSONB NOT NULL DEFAULT '{}',
    "dimsKey" TEXT NOT NULL DEFAULT '',
    "locale" TEXT,
    "value" BIGINT NOT NULL,

    CONSTRAINT "MetricDaily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MetricDaily_date_idx" ON "MetricDaily"("date");

-- CreateIndex
CREATE INDEX "MetricDaily_source_date_idx" ON "MetricDaily"("source", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MetricDaily_source_metric_dimsKey_date_key" ON "MetricDaily"("source", "metric", "dimsKey", "date");
