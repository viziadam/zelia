-- CreateTable
CREATE TABLE "TopbarMessage" (
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TopbarMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TopbarMessageTranslation" (
    "messageId" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "TopbarMessageTranslation_pkey" PRIMARY KEY ("messageId","locale")
);

-- AddForeignKey
ALTER TABLE "TopbarMessageTranslation" ADD CONSTRAINT "TopbarMessageTranslation_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TopbarMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
