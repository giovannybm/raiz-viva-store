-- CreateEnum
CREATE TYPE "PaymentReconciliationReason" AS ENUM ('PAID_STOCK_EXHAUSTED');

-- CreateEnum
CREATE TYPE "PaymentReconciliationStatus" AS ENUM ('COMPENSATION_PENDING');

-- CreateTable
CREATE TABLE "payment_reconciliation_cases" (
    "transaction_id" UUID NOT NULL,
    "reason" "PaymentReconciliationReason" NOT NULL DEFAULT 'PAID_STOCK_EXHAUSTED',
    "status" "PaymentReconciliationStatus" NOT NULL DEFAULT 'COMPENSATION_PENDING',
    "exhausted_product_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_reconciliation_cases_pkey" PRIMARY KEY ("transaction_id")
);

-- CreateIndex
CREATE INDEX "payment_reconciliation_cases_status_created_at_idx" ON "payment_reconciliation_cases"("status", "created_at");

-- AddForeignKey
ALTER TABLE "payment_reconciliation_cases" ADD CONSTRAINT "payment_reconciliation_cases_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliation_cases" ADD CONSTRAINT "payment_reconciliation_cases_exhausted_product_id_fkey" FOREIGN KEY ("exhausted_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
