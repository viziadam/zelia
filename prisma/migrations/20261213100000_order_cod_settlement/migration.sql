-- S4.4: cash-on-delivery reconciliation: has the supplier paid the courier's money out to us yet?
CREATE TYPE "CodSettlement" AS ENUM ('WITH_SUPPLIER', 'RECEIVED');

ALTER TABLE "Order" ADD COLUMN "codSettlement" "CodSettlement" NOT NULL DEFAULT 'WITH_SUPPLIER',
ADD COLUMN "codReceivedAt" TIMESTAMP(3);

CREATE INDEX "Order_paymentMethod_deliveredAt_idx" ON "Order"("paymentMethod", "deliveredAt");
