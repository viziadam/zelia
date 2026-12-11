-- S3.3: when the invoice was issued / cancelled, and the storno document number.
ALTER TABLE "Order" ADD COLUMN "invoiceIssuedAt" TIMESTAMP(3),
ADD COLUMN "invoiceCancelledAt" TIMESTAMP(3),
ADD COLUMN "invoiceCancelNumber" TEXT;
