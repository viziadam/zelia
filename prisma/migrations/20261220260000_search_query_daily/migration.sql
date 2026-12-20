-- CreateTable
CREATE TABLE "SearchQueryDaily" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "page" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "ctr" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "SearchQueryDaily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchQueryDaily_date_idx" ON "SearchQueryDaily"("date");

-- CreateIndex
CREATE INDEX "SearchQueryDaily_page_date_idx" ON "SearchQueryDaily"("page", "date");

-- CreateIndex
CREATE INDEX "SearchQueryDaily_query_date_idx" ON "SearchQueryDaily"("query", "date");

-- CreateIndex
CREATE UNIQUE INDEX "SearchQueryDaily_date_page_query_country_device_key" ON "SearchQueryDaily"("date", "page", "query", "country", "device");
