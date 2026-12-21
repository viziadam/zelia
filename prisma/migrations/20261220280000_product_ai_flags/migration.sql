-- Marks the product title / description of a language as written by AI (Google Merchant requires the
-- digital_source_type marking for such text). Additive: both default to false, nothing is dropped.
ALTER TABLE "ProductTranslation" ADD COLUMN "nameAi" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ProductTranslation" ADD COLUMN "descriptionAi" BOOLEAN NOT NULL DEFAULT false;
