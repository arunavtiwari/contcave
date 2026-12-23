# Testing Playbook

How the **ContCave** test suite is split and run. Nothing below runs as part of `npm run check`; run each layer on purpose.

---

## 1. Test pyramid

| Layer | Command | Where | Needs | Covers |
|---|---|---|---|---|
| Unit | `npm run test:unit` | `tests/unit/` | nothing | Pure logic: pricing, availability, permissions, search, schemas, preview links |
| Integration | `npm run test:integration` | `tests/integration/` | a throwaway MongoDB on this computer | Services that move money or bookings: reservation lifecycle and refunds, invoices, listing rules and moderation, studio feed queries |
| Sandbox | `npm run test:sandbox` | `tests/sandbox/` | `CASHFREE_ENV=SANDBOX`, Cashfree test keys and `FIXIE_URL` in `.env` | Real test-mode orders, payments and refunds through our Cashfree client |
| Smoke | `npm run test:e2e` | `tests/e2e/` | a running app plus the E2E test database | Critical browser flows: paid booking, listing create and edit, admin staff and finance access |

A test that needs neither a database nor a browser belongs in unit. A test that needs the database but no browser belongs in integration. Keep the smoke layer to the few flows that guard money or access.

`npm run eval:search` scores the AI search query parser against the labelled queries in `tests/eval/queries.fixture.ts` (city, date, crew and budget target 90%+). The rule-based reader is always scored; Claude is scored too when `ANTHROPIC_API_KEY` is set.

---

## 2. Database safety

Integration and smoke tests share the support code in `tests/support/`:

- `env.ts` refuses to run unless `E2E_ALLOW_STAGING_WRITES=true`, the database name in `E2E_DATABASE_URL` equals `E2E_EXPECTED_DATABASE_NAME`, and `E2E_BASE_URL` is not production. It also refuses when `NODE_ENV` or `VERCEL_ENV` is `production`, or when the database host equals `PRODUCTION_DATABASE_HOST`. `npm run db:seed` (staff test logins) goes through the same guard.
- `run-state.ts` records every created record under a `qa-e2e-...` run id; `run.ts` cleans the run up afterwards and recovers runs abandoned more than six hours ago. Cleanup refuses any id outside that namespace.
- `db.ts` builds fixtures (`createUserFixture`, `createActiveListingFixture`, ...) that track themselves.

Sandbox runs refuse to start unless Cashfree is in sandbox mode with a `TEST` key. They pay with Cashfree's published test UPI ID, touch no database and message nobody.

WhatsApp and email have no sandbox, so unit tests check the exact message handed to each provider without sending it. Storage has no separate test bucket, so `tests/unit/storage/objectStore.test.ts` runs the real S3 client against a local stand-in.

Integration runs force every external effect off (email, WhatsApp, R2 uploads, Cashfree refunds, QStash). They start their own MongoDB replica set with `mongodb-memory-server` (`tests/support/localDatabase.ts`), give each parallel worker its own database, and stop it at the end. They only ever connect to `127.0.0.1`, whatever the `.env` files say. The first run downloads MongoDB into `~/.cache/mongodb-binaries`.

---

## 3. Environment variables

Set in `.env.e2e.local` (see `.env.e2e.example`) or CI secrets:

| Parameter | Purpose | Example |
|---|---|---|
| `E2E_ALLOW_STAGING_WRITES` | Must be exactly `true`. | `true` |
| `E2E_BASE_URL` | App under test (smoke only). Production hosts are blocked. | `http://localhost:3000` |
| `E2E_DATABASE_URL` | Dedicated test database URI. | `mongodb+srv://.../contcave_e2e` |
| `E2E_EXPECTED_DATABASE_NAME` | Must match the database name in the URI. | `contcave_e2e` |
| `PRODUCTION_DATABASE_HOST` | Production MongoDB host; runs and the seed refuse a test URI on it. | `cluster0.xxxxx.mongodb.net` |
| `E2E_EMAIL_DOMAIN` | Domain for generated QA users. | `example.test` |
| `E2E_CASHFREE_PAYMENT_METHOD` | Payment method for real Cashfree sandbox checkout (smoke only). | `{"type":"upi","vpa":"success@upi"}` |

Against localhost the smoke run uses the built-in Cashfree simulator and disables email, WhatsApp, refunds and R2 uploads unless `E2E_USE_REAL_CASHFREE=true`. `E2E_START_LOCAL_SERVER=true` lets Playwright start `npm run dev` itself.

---

## 4. Third-Party Integrations Setup

### Cashfree Smart OCR setup (Aadhaar KYC)
Owner onboarding Aadhaar verification is OCR-only. The application invokes the Cashfree Secure ID Smart OCR API at `POST /verification/bharat-ocr` with `document_type=AADHAAR`.

To enable this verification inside the E2E staging environment:
1. Log in to the Cashfree Merchant Dashboard.
2. Navigate to **Secure ID** or **KYC Studio**.
3. Enable **Smart OCR for Aadhaar** on the sandbox account first, then production after validation.
4. Confirm the app uses the Secure ID credentials in `CASHFREE_CLIENT_ID` and `CASHFREE_CLIENT_SECRET`.
5. Keep `CASHFREE_ENV=SANDBOX` for staging.

> [!NOTE]
> The application does not persist raw Aadhaar file uploads. It streams the file to Cashfree from the server action and stores only the Cashfree reference ID and the last four digits of the Aadhaar number when OCR returns a successful verification.

---

## 5. Commands

```bash
npm run test:unit
npm run test:integration
npm run test:sandbox
npm run test:e2e
npx playwright test tests/e2e/booking.e2e.spec.ts
npx playwright test --ui
```
