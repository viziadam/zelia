-- CreateEnum
CREATE TYPE "AiJobStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AiJobMode" AS ENUM ('SYNC', 'BATCH');

-- AlterEnum
ALTER TYPE "IntegrationType" ADD VALUE 'ANTHROPIC';

-- CreateTable
CREATE TABLE "AiJob" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "effort" TEXT NOT NULL,
    "mode" "AiJobMode" NOT NULL,
    "batchId" TEXT,
    "status" "AiJobStatus" NOT NULL DEFAULT 'PENDING',
    "promptVersion" INTEGER NOT NULL DEFAULT 1,
    "inputHash" TEXT NOT NULL,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "reservedMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "output" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "AiJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiJob_createdAt_idx" ON "AiJob"("createdAt");

-- CreateIndex
CREATE INDEX "AiJob_kind_inputHash_idx" ON "AiJob"("kind", "inputHash");

-- CreateIndex
CREATE INDEX "AiJob_batchId_idx" ON "AiJob"("batchId");

