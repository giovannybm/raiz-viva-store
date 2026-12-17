# Raíz Viva — Database Entity-Relationship Diagram (ERD) & Data Dictionary

PostgreSQL 17 normalized relational schema managed with Prisma 7 (`apps/backend/prisma/schema.prisma`).

- **Primary Keys:** UUID v4 (`@default(uuid()) @db.Uuid`) across all 6 tables (`payment_reconciliation_cases` shares its 1:1 `transaction_id` PK/FK with `transactions.id`).
- **Monetary Precision:** All COP amounts are stored strictly as integer cents (`INT4` / `Int`) to avoid floating-point rounding drift and payment gateway signature mismatches.
- **Inventory Integrity:** Enforced at the database level via SQL `CHECK ("stock" >= 0)` (`products_stock_non_negative`).
- **Idempotency & Uniqueness:** Enforced via `UNIQUE` constraints on `transactions.reference`, `transactions.gateway_transaction_id`, and `transactions.attempt_key_digest` (paired with `transactions.request_fingerprint` via `transactions_attempt_identity_paired_check`), plus 1:1 PK/FK uniqueness on `payment_reconciliation_cases.transaction_id`.

## Entity-Relationship Diagram

```mermaid
erDiagram
    products {
        uuid id PK
        string slug UK
        string name
        string description
        string category
        string_array certifications
        string active_ingredients
        string dosage
        string batch_number
        string presentation
        string image_url
        int price_cents
        int stock "CHECK (stock >= 0)"
        timestamp created_at
        timestamp updated_at
    }

    customers {
        uuid id PK
        string full_name
        string email
        string phone
        timestamp created_at
        timestamp updated_at
    }

    deliveries {
        uuid id PK
        uuid customer_id FK
        string address
        string city
        string department
        string postal_code
        string notes
        string status
        timestamp created_at
        timestamp updated_at
    }

    transactions {
        uuid id PK
        string reference UK
        string gateway_transaction_id UK
        string attempt_key_digest UK
        string request_fingerprint
        uuid customer_id FK
        uuid delivery_id FK,UK
        TransactionStatus status
        string currency
        int subtotal_cents
        int base_fee_cents
        int shipping_fee_cents
        int total_amount_cents
        string status_message
        timestamp created_at
        timestamp updated_at
    }

    transaction_items {
        uuid id PK
        uuid transaction_id FK
        uuid product_id FK
        int quantity
        int unit_price_cents
        int line_total_cents
        timestamp created_at
    }

    payment_reconciliation_cases {
        uuid transaction_id PK,FK
        PaymentReconciliationReason reason
        PaymentReconciliationStatus status
        uuid exhausted_product_id FK
        timestamp created_at
    }

    customers ||--o{ deliveries : "receives"
    customers ||--o{ transactions : "places"
    deliveries ||--|| transactions : "fulfills"
    transactions ||--|{ transaction_items : "contains"
    products ||--o{ transaction_items : "referenced_in"
    transactions ||--o| payment_reconciliation_cases : "escalates_to"
    products ||--o{ payment_reconciliation_cases : "exhausted_by"
```

## Enumerations

### `TransactionStatus`

| Value | Meaning |
|-------|---------|
| `PENDING` | Transaction created locally or awaiting asynchronous payment gateway resolution |
| `APPROVED` | Payment authorized and captured; product stock atomically decremented |
| `DECLINED` | Payment declined by issuing bank or payment gateway |
| `VOIDED` | Transaction voided/cancelled |
| `ERROR` | Payment gateway or processing error (including paid stock exhaustion awaiting manual compensation) |

### `PaymentReconciliationReason`

| Value | Meaning |
|-------|---------|
| `PAID_STOCK_EXHAUSTED` | Payment was approved by the gateway, but final atomic inventory deduction failed due to concurrent stock exhaustion |

### `PaymentReconciliationStatus`

| Value | Meaning |
|-------|---------|
| `COMPENSATION_PENDING` | Case is open and awaits manual operator verification and compensation handoff |

## Table & Column Dictionary

### 1. `products`

Stores the Raíz Viva natural products catalog, botanical metadata, COP integer-cent price, and real-time inventory stock.

| Column | Type | Nullable | Constraints / Default | Description |
|--------|------|----------|-----------------------|-------------|
| `id` | `UUID` | No | `PK`, `uuid_generate_v4()` / Prisma `uuid()` | Unique product identifier |
| `slug` | `TEXT` | No | `UNIQUE` | URL-safe product identifier used for idempotent seeding |
| `name` | `TEXT` | No | — | Product display name |
| `description` | `TEXT` | No | — | Full botanical product description |
| `category` | `TEXT` | No | Indexed (`products_category_idx`) | Catalog category (`Adaptógenos`, `Infusiones & Té`, `Minerales`, `Aceites & Extractos`, `Despensa Viva`) |
| `certifications` | `TEXT[]` | No | — | Certifications tags (e.g., `Orgánico`, `Vegano`, `Sin Gluten`) |
| `active_ingredients` | `TEXT` | No | — | Active botanical compounds and concentration |
| `dosage` | `TEXT` | No | — | Suggested daily usage / dosage |
| `batch_number` | `TEXT` | No | — | Traceability lot number (e.g., `RV-2026-001`) |
| `presentation` | `TEXT` | No | — | Packaging format and net weight/volume |
| `image_url` | `TEXT` | No | — | Local relative image path (`/images/products/<slug>.svg`) |
| `price_cents` | `INTEGER` | No | — | Final consumer price (PVP, IVA included) in COP cents |
| `stock` | `INTEGER` | No | `CHECK ("stock" >= 0)` (`products_stock_non_negative`) | Current available inventory units |
| `created_at` | `TIMESTAMP(3)` | No | `DEFAULT CURRENT_TIMESTAMP` | Record creation timestamp |
| `updated_at` | `TIMESTAMP(3)` | No | Auto-updated | Last modification timestamp |

**Indexes & Constraints:**
- Primary Key: `products_pkey (id)`
- Unique Index: `products_slug_key (slug)`
- Index: `products_category_idx (category)`
- Check Constraint: `products_stock_non_negative CHECK ("stock" >= 0)`

---

### 2. `customers`

Stores guest shopper contact details captured during checkout (no mandatory account registration).

| Column | Type | Nullable | Constraints / Default | Description |
|--------|------|----------|-----------------------|-------------|
| `id` | `UUID` | No | `PK` | Unique customer record identifier |
| `full_name` | `TEXT` | No | — | Customer full name |
| `email` | `TEXT` | No | Indexed (`customers_email_idx`) | Contact and receipt email address |
| `phone` | `TEXT` | No | — | Contact phone number |
| `created_at` | `TIMESTAMP(3)` | No | `DEFAULT CURRENT_TIMESTAMP` | Record creation timestamp |
| `updated_at` | `TIMESTAMP(3)` | No | Auto-updated | Last modification timestamp |

**Indexes & Constraints:**
- Primary Key: `customers_pkey (id)`
- Index: `customers_email_idx (email)`

---

### 3. `deliveries`

Stores shipping address and fulfillment status for a customer's order.

| Column | Type | Nullable | Constraints / Default | Description |
|--------|------|----------|-----------------------|-------------|
| `id` | `UUID` | No | `PK` | Unique delivery identifier |
| `customer_id` | `UUID` | No | `FK -> customers.id`, Indexed (`deliveries_customer_id_idx`) | Owning customer |
| `address` | `TEXT` | No | — | Street address and apartment/unit details |
| `city` | `TEXT` | No | — | Delivery city |
| `department` | `TEXT` | No | — | Colombian department / region |
| `postal_code` | `TEXT` | Yes | — | Optional postal code |
| `notes` | `TEXT` | Yes | — | Optional courier instructions |
| `status` | `TEXT` | No | `DEFAULT 'PENDING'` | Delivery fulfillment state |
| `created_at` | `TIMESTAMP(3)` | No | `DEFAULT CURRENT_TIMESTAMP` | Record creation timestamp |
| `updated_at` | `TIMESTAMP(3)` | No | Auto-updated | Last modification timestamp |

**Indexes & Constraints:**
- Primary Key: `deliveries_pkey (id)`
- Foreign Key: `deliveries_customer_id_fkey (customer_id) REFERENCES customers(id)`
- Index: `deliveries_customer_id_idx (customer_id)`

---

### 4. `transactions`

Stores order financial breakdowns, payment gateway reconciliation identifiers, and lifecycle status.

| Column | Type | Nullable | Constraints / Default | Description |
|--------|------|----------|-----------------------|-------------|
| `id` | `UUID` | No | `PK` | Unique internal transaction identifier |
| `reference` | `TEXT` | No | `UNIQUE` (`transactions_reference_key`) | Unique merchant order reference sent to the payment gateway |
| `gateway_transaction_id` | `TEXT` | Yes | `UNIQUE` (`transactions_gateway_transaction_id_key`) | External payment gateway transaction identifier (non-rebindable once attached) |
| `attempt_key_digest` | `TEXT` | Yes | `UNIQUE` (`transactions_attempt_key_digest_key`), paired CHECK | SHA-256 digest of the canonical client `Idempotency-Key` (never stores the raw key) |
| `request_fingerprint` | `TEXT` | Yes | Paired CHECK (`transactions_attempt_identity_paired_check`) | Versioned HMAC-SHA256 fingerprint of the canonical validated checkout payload for replay verification |
| `customer_id` | `UUID` | No | `FK -> customers.id`, Indexed (`transactions_customer_id_idx`) | Purchasing customer |
| `delivery_id` | `UUID` | No | `FK -> deliveries.id`, `UNIQUE` (`transactions_delivery_id_key`) | 1:1 linked delivery record |
| `status` | `TransactionStatus` | No | `DEFAULT 'PENDING'`, Indexed (`transactions_status_idx`) | Current payment transaction state |
| `currency` | `TEXT` | No | `DEFAULT 'COP'` | ISO-4217 currency code |
| `subtotal_cents` | `INTEGER` | No | — | Sum of all `transaction_items.line_total_cents` in COP cents |
| `base_fee_cents` | `INTEGER` | No | — | Fixed processing base fee (`300_000` cents = $3.000 COP) |
| `shipping_fee_cents` | `INTEGER` | No | — | Eco-shipping fee (`1_200_000` cents, or `0` when subtotal >= `15_000_000` cents) |
| `total_amount_cents` | `INTEGER` | No | — | Total charged amount (`subtotal + base_fee + shipping_fee`) in COP cents |
| `status_message` | `TEXT` | Yes | — | Optional gateway status detail or decline reason |
| `created_at` | `TIMESTAMP(3)` | No | `DEFAULT CURRENT_TIMESTAMP` | Record creation timestamp |
| `updated_at` | `TIMESTAMP(3)` | No | Auto-updated | Last modification timestamp |

**Indexes & Constraints:**
- Primary Key: `transactions_pkey (id)`
- Unique Indexes: `transactions_reference_key (reference)`, `transactions_gateway_transaction_id_key (gateway_transaction_id)`, `transactions_attempt_key_digest_key (attempt_key_digest)`, `transactions_delivery_id_key (delivery_id)`
- Check Constraint: `transactions_attempt_identity_paired_check CHECK (("attempt_key_digest" IS NULL) = ("request_fingerprint" IS NULL))`
- Foreign Keys: `customer_id -> customers(id)`, `delivery_id -> deliveries(id)`
- Indexes: `transactions_customer_id_idx (customer_id)`, `transactions_status_idx (status)`

---

### 5. `transaction_items`

Line-item snapshot capturing quantity and unit/line pricing at purchase time.

| Column | Type | Nullable | Constraints / Default | Description |
|--------|------|----------|-----------------------|-------------|
| `id` | `UUID` | No | `PK` | Unique line-item identifier |
| `transaction_id` | `UUID` | No | `FK -> transactions.id ON DELETE CASCADE`, Indexed | Parent transaction |
| `product_id` | `UUID` | No | `FK -> products.id`, Indexed | Purchased product |
| `quantity` | `INTEGER` | No | — | Quantity ordered |
| `unit_price_cents` | `INTEGER` | No | — | Snapshot of product `price_cents` at checkout |
| `line_total_cents` | `INTEGER` | No | — | `quantity * unit_price_cents` in COP cents |
| `created_at` | `TIMESTAMP(3)` | No | `DEFAULT CURRENT_TIMESTAMP` | Record creation timestamp |

**Indexes & Constraints:**
- Primary Key: `transaction_items_pkey (id)`
- Foreign Keys: `transaction_id -> transactions(id) ON DELETE CASCADE`, `product_id -> products(id)`
- Indexes: `transaction_items_transaction_id_idx (transaction_id)`, `transaction_items_product_id_idx (product_id)`

---

### 6. `payment_reconciliation_cases`

Durable one-to-one operator queue capturing approved payments that could not be fulfilled due to concurrent inventory exhaustion. Created atomically inside the same PostgreSQL transaction that rolls back stock decrements, marks `transactions.status = 'ERROR'`, and cancels delivery.

| Column | Type | Nullable | Constraints / Default | Description |
|--------|------|----------|-----------------------|-------------|
| `transaction_id` | `UUID` | No | `PK`, `FK -> transactions.id ON DELETE RESTRICT` | 1:1 link to the affected transaction (prevents duplicate cases and accidental deletion) |
| `reason` | `PaymentReconciliationReason` | No | `DEFAULT 'PAID_STOCK_EXHAUSTED'` | Machine-readable cause for manual reconciliation |
| `status` | `PaymentReconciliationStatus` | No | `DEFAULT 'COMPENSATION_PENDING'` | Manual compensation lifecycle state |
| `exhausted_product_id` | `UUID` | No | `FK -> products.id ON DELETE RESTRICT` | Product whose stock check failed during atomic settlement |
| `created_at` | `TIMESTAMP(3)` | No | `DEFAULT CURRENT_TIMESTAMP` | Case creation timestamp |

**Indexes & Constraints:**
- Primary Key: `payment_reconciliation_cases_pkey (transaction_id)`
- Foreign Keys: `payment_reconciliation_cases_transaction_id_fkey (transaction_id) REFERENCES transactions(id) ON DELETE RESTRICT ON UPDATE CASCADE`, `payment_reconciliation_cases_exhausted_product_id_fkey (exhausted_product_id) REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE`
- Queue Index: `payment_reconciliation_cases_status_created_at_idx (status, created_at)`
- **Evidence & Data Minimization:** Operator evidence (`reference`, `gateway_transaction_id`, `total_amount_cents`, `currency`) is read via join on `transactions`. No customer PII, payment tokens, idempotency keys, or request fingerprints are duplicated into this table.
