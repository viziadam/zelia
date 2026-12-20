-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('new', 'approved', 'applied', 'measured', 'rejected', 'reverted', 'expired');

-- CreateEnum
CREATE TYPE "RecommendationRisk" AS ENUM ('low', 'medium', 'high');

-- CreateTable
CREATE TABLE "Recommendation" (
    "id" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" "RecommendationStatus" NOT NULL DEFAULT 'new',
    "risk" "RecommendationRisk" NOT NULL DEFAULT 'low',
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL DEFAULT '',
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "proposed" JSONB NOT NULL DEFAULT '{}',
    "before" JSONB,
    "applied" JSONB,
    "expectedImpact" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'rule',
    "aiJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "measureAt" TIMESTAMP(3),
    "outcome" JSONB,
    "rejectReason" TEXT,

    CONSTRAINT "Recommendation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Recommendation_status_createdAt_idx" ON "Recommendation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Recommendation_area_status_idx" ON "Recommendation"("area", "status");

-- CreateIndex
CREATE INDEX "Recommendation_appliedAt_idx" ON "Recommendation"("appliedAt");

