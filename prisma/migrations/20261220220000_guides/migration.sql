-- Additive: guides (blog) and the airline "last updated" date (S5.5).
CREATE TABLE "Guide" (
    "id" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "author" TEXT,
    "coverImageUrl" TEXT,
    "relatedProductIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "relatedCategoryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Guide_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuideTranslation" (
    "id" TEXT NOT NULL,
    "guideId" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "body" TEXT NOT NULL,
    "seoTitle" TEXT,
    "seoDescription" TEXT,

    CONSTRAINT "GuideTranslation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Guide_published_publishedAt_idx" ON "Guide"("published", "publishedAt");
CREATE UNIQUE INDEX "GuideTranslation_guideId_locale_key" ON "GuideTranslation"("guideId", "locale");
CREATE UNIQUE INDEX "GuideTranslation_locale_slug_key" ON "GuideTranslation"("locale", "slug");

ALTER TABLE "GuideTranslation" ADD CONSTRAINT "GuideTranslation_guideId_fkey" FOREIGN KEY ("guideId") REFERENCES "Guide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AirlineCabinSize" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
