-- AlterEnum
ALTER TYPE "IntegrationType" ADD VALUE 'BREVO';

-- CreateTable
CREATE TABLE "EmailSend" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "subjects" JSONB NOT NULL DEFAULT '[]',
    "subjectIndex" INTEGER NOT NULL DEFAULT 0,
    "preheader" TEXT NOT NULL DEFAULT '',
    "headline" TEXT NOT NULL DEFAULT '',
    "intro" TEXT NOT NULL DEFAULT '',
    "cta" TEXT NOT NULL DEFAULT '',
    "skus" JSONB NOT NULL DEFAULT '[]',
    "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "aiJobId" TEXT,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "testSentAt" TIMESTAMP(3),
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "scheduledAt" TIMESTAMP(3),
    "brevoListId" INTEGER,
    "brevoCampaignId" INTEGER,
    "stats" JSONB NOT NULL DEFAULT '{}',
    "statsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailSend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailSend_status_scheduledAt_idx" ON "EmailSend"("status", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailSend_campaignId_locale_key" ON "EmailSend"("campaignId", "locale");

-- AddForeignKey
ALTER TABLE "EmailSend" ADD CONSTRAINT "EmailSend_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

