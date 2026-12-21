-- Additive: category content blocks and internal links (S5.4).
ALTER TABLE "CategoryTranslation" ADD COLUMN "categoryBottomText" TEXT;
ALTER TABLE "CategoryTranslation" ADD COLUMN "popularSearches" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Category" ADD COLUMN "relatedCategoryIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
