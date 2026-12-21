-- CreateTable
CREATE TABLE "BrandVoice" (
    "id" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "tone" TEXT NOT NULL DEFAULT '',
    "addressForm" TEXT NOT NULL DEFAULT '',
    "doList" JSONB NOT NULL DEFAULT '[]',
    "dontList" JSONB NOT NULL DEFAULT '[]',
    "bannedPhrases" JSONB NOT NULL DEFAULT '[]',
    "aiCliches" JSONB NOT NULL DEFAULT '[]',
    "examples" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandVoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditFeedback" (
    "id" TEXT NOT NULL,
    "entityRef" TEXT,
    "channel" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "before" TEXT NOT NULL,
    "after" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrandVoice_locale_key" ON "BrandVoice"("locale");

-- CreateIndex
CREATE INDEX "EditFeedback_channel_locale_createdAt_idx" ON "EditFeedback"("channel", "locale", "createdAt");

