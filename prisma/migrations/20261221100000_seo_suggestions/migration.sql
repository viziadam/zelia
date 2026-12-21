-- CreateTable
CREATE TABLE "LearningNote" (
    "id" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "insight" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LearningNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuggestionJob" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "aiJobId" TEXT,
    "context" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "detail" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SuggestionJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LearningNote_area_active_createdAt_idx" ON "LearningNote"("area", "active", "createdAt");

-- CreateIndex
CREATE INDEX "SuggestionJob_status_createdAt_idx" ON "SuggestionJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SuggestionJob_key_idx" ON "SuggestionJob"("key");

