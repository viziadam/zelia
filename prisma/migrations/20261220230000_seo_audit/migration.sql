-- Additive: SEO audit runs (S5.6).
CREATE TABLE "SeoAuditRun" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "trigger" TEXT NOT NULL DEFAULT 'manual',
    "pagesChecked" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER,
    "report" JSONB,
    "error" TEXT,

    CONSTRAINT "SeoAuditRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SeoAuditRun_startedAt_idx" ON "SeoAuditRun"("startedAt");
