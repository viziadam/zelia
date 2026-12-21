-- CreateTable
CREATE TABLE "AdProposal" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "platform" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "name" TEXT NOT NULL,
    "structure" JSONB NOT NULL,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "aiGenerated" BOOLEAN NOT NULL DEFAULT true,
    "aiJobId" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "exportedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdProposal_status_createdAt_idx" ON "AdProposal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AdProposal_campaignId_idx" ON "AdProposal"("campaignId");

-- AddForeignKey
ALTER TABLE "AdProposal" ADD CONSTRAINT "AdProposal_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

