-- AlterTable
ALTER TABLE "ContentDraft" ADD COLUMN     "aiJobId" TEXT,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "body" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "comments" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "entityRef" TEXT,
ADD COLUMN     "issues" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "locale" "Locale" NOT NULL DEFAULT 'ro',
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "versions" JSONB NOT NULL DEFAULT '[]';

