-- CreateTable
CREATE TABLE "TranslationDraft" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "sourceLocale" "Locale" NOT NULL DEFAULT 'ro',
    "source" JSONB NOT NULL DEFAULT '{}',
    "name" TEXT,
    "descriptionShort" TEXT,
    "descriptionLong" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "aiJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "TranslationDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TranslationDraft_status_createdAt_idx" ON "TranslationDraft"("status", "createdAt");

-- CreateIndex
CREATE INDEX "TranslationDraft_entity_entityId_locale_idx" ON "TranslationDraft"("entity", "entityId", "locale");

-- CreateIndex
CREATE INDEX "TranslationDraft_aiJobId_idx" ON "TranslationDraft"("aiJobId");

