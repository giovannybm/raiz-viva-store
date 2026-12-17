-- Additive checkout attempt identity columns for durable inbound idempotency (D-16).
-- Nullable with paired-nullability CHECK so legacy rows remain intact and readable.
ALTER TABLE "transactions"
  ADD COLUMN "attempt_key_digest" TEXT,
  ADD COLUMN "request_fingerprint" TEXT,
  ADD CONSTRAINT "transactions_attempt_identity_paired_check"
    CHECK (
      ("attempt_key_digest" IS NULL AND "request_fingerprint" IS NULL)
      OR ("attempt_key_digest" IS NOT NULL AND "request_fingerprint" IS NOT NULL)
    );

-- CreateIndex
CREATE UNIQUE INDEX "transactions_attempt_key_digest_key" ON "transactions"("attempt_key_digest");
