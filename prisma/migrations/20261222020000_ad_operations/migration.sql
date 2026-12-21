-- AlterEnum
ALTER TYPE "IntegrationType" ADD VALUE 'ADS';

-- CreateTable
CREATE TABLE "AdOperation" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "externalCampaignId" TEXT NOT NULL,
    "campaignName" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "params" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "note" TEXT NOT NULL DEFAULT '',
    "error" TEXT,
    "createdBy" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdOperation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdOperation_status_createdAt_idx" ON "AdOperation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AdOperation_platform_externalCampaignId_appliedAt_idx" ON "AdOperation"("platform", "externalCampaignId", "appliedAt");

