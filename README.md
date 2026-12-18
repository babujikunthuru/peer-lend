# PeerLend

PeerLend is a React/Vite, Express, and MongoDB lending application with separate borrower, lender, and admin workspaces. Loan requests, approvals, funding, EMI schedules, repayments, wallet entries, investments, transactions, and notifications are persisted in MongoDB. Authenticated Socket.IO events update the workspaces without a page refresh.

> **Test-mode only:** wallet deposits, withdrawals, funding, and repayments create ledger records for development and verification. No real money or payment gateway is connected. Lender returns and EMI amounts are estimates generated from the APR approved by an administrator. This is not a lending offer or financial advice.

For a presentation-ready project overview, architecture, end-to-end role workflows, technology stack, demo plan, and known limitations, see the [PeerLend Project Presentation Guide](docs/PROJECT_PRESENTATION_GUIDE.md) and its [PDF version](docs/PROJECT_PRESENTATION_GUIDE.pdf).

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- MongoDB Community Server or Atlas; multi-document transactions require a replica set (Atlas provides one)

## Install and run

From the repository root in PowerShell:

```powershell
npm run install-all
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Set `MONGO_URI`, a private `JWT_SECRET` of at least 32 characters, and a separate `KYC_ENCRYPTION_KEY` of at least 32 characters in `server\.env`. Keep `.env` files private and do not commit them. Production requires the separate KYC key. `CLIENT_URL` defaults to `http://localhost:5173`, `PORT` to `5000`, and `LOAN_FUNDING_WINDOW_DAYS` to `30`. Set `PRIVATE_UPLOAD_DIR` to a private, non-public directory if uploads should live outside `server\private_uploads`.

For email delivery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and optionally `SMTP_FROM`. Demo OTP mode is opt-in, uses only the configured six-digit `DEMO_OTP_CODE`, displays a testing-only warning, and never sends SMS. Phone verification is only completed after a submitted OTP is validated. OTP expiry, attempt limits, and rate limits apply in both modes. Production rejects demo mode, but SMS credentials are optional at startup; phone OTP endpoints return HTTP 503 until complete MSG91 credentials are configured. Email OTP and all other application features remain available.

### Render OTP environment settings

For **temporary testing only on an isolated Render staging service**, set `NODE_ENV=development`, `DEMO_OTP_MODE=true`, and `DEMO_OTP_CODE` to a six-digit test value you choose. Leave `SMS_PROVIDER`, `SMS_API_KEY`, and `SMS_TEMPLATE_ID` empty/unset. The UI displays the code with a testing-only warning; no SMS is sent. Do not enable this on the production service. The Render service still needs `MONGO_URI`, `JWT_SECRET` (at least 32 characters), and `CLIENT_URL`; set a separate `KYC_ENCRYPTION_KEY` (at least 32 characters) when testing KYC. In development the app can derive a fallback encryption key from `JWT_SECRET`, but a separate key is preferred.

For **production**, set `NODE_ENV=production`, `DEMO_OTP_MODE=false`, `MONGO_URI`, a private `JWT_SECRET` (at least 32 characters), a separate `KYC_ENCRYPTION_KEY` (at least 32 characters), and `CLIENT_URL` to your frontend origin. MSG91 variables are optional for startup; without them phone OTP endpoints return HTTP 503 with a configuration message. To enable mobile OTP, add `SMS_PROVIDER=MSG91`, `SMS_API_KEY` from MSG91, and `SMS_TEMPLATE_ID` for your approved MSG91 Flow template. Leave `DEMO_OTP_CODE` unset. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (or `SMTP_PASSWORD`), and optionally `SMTP_FROM` if email verification/status messages are required. Do not copy real credentials into source files or commit them.

Configure the admin identity and password in `server\.env` (`ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, `ADMIN_PASSWORD`) and seed development accounts and real sample records from the repository root:

```powershell
npm run seed
```

`npm run seed:admin` creates only the administrator using the same `ADMIN_*` values. The full seed command creates one admin, three lenders, five borrowers, KYC profiles (one verified, submitted cases, and a rejected case) with private sample documents, eight approved marketplace requests, two active funded loans, two submitted loans for review, persisted EMI schedules, repayment and transaction records, wallet ledger entries, platform settings, and an open dispute. The verified borrower can apply immediately and has a $2,000 test-wallet deposit recorded in the transaction ledger for EMI testing. Seed-owned KYC fixtures and document decisions, un-funded loan-review fixtures, and the sample dispute are restored to queue-ready states on each seed run; existing account passwords, non-seed profiles, platform settings, and funded loan fixtures are preserved. To intentionally reset existing seed account credentials to the configured seed passwords, set `SEED_RESET_PASSWORDS=true` before seeding.

Start both backend and frontend with one command:

```powershell
npm run dev
```

The same command works from the `client` folder. `npm start` in `client` also starts both processes. Vite proxies `/api` and Socket.IO to the backend; set `VITE_API_PROXY_TARGET` in `client\.env` if the backend port changes. Backend uses nodemon. A port conflict or MongoDB startup error is reported in the terminal.

Open [http://localhost:5173](http://localhost:5173). Health check: [http://localhost:5173/api/health](http://localhost:5173/api/health). Admin workspace: `/admin` (the legacy `/admin/dashboard` path redirects here). OpenAPI JSON: [http://localhost:5173/api/docs/openapi.json](http://localhost:5173/api/docs/openapi.json).

## Development credentials

These are defaults for a **clean development database**. Values configured in `.env` take precedence. Existing accounts are not silently reset by `npm run seed`.

| Role | Login | Sign-in | Notes |
|---|---|---|---|
| Admin | `admin@peerlend.local` | Password | Clean-database example from `server\.env.example`; change/configure via `ADMIN_*` variables |
| Lender | `LND-0001` or `lender@peerlend.local` | Password | Seed lender is forced to change password on first login |
| Borrower (verified KYC sample) | Registered mobile number | OTP | Can create a loan application immediately |
| Borrower (KYC review sample) | Registered mobile number | OTP | Submitted KYC; use admin review |
| Borrower (resubmission sample) | Registered mobile number | OTP | Rejected sample KYC with a review reason |

Seed also creates `lender2@peerlend.local`, `lender3@peerlend.local`, and `borrower2@peerlend.local` through `borrower5@peerlend.local`. These sample lenders require a first-login password change. The lender ID is shown in the seed output; admin-created lenders receive an ID and one-time initial password in the admin console.

## Role workflows

- **Admin:** review KYC submissions and each private document; verify, reject, or request corrections; review loan applications and set the final annual interest rate; manage lender accounts and borrower status; set loan/interest/affordability limits; review test-wallet withdrawals; view persisted transactions, overview data, and audit history.
- **Lender:** only admin-provisioned lender accounts can sign in; complete the one-time password change, then review approved loans in the searchable/filterable marketplace. Borrower details are restricted to initials, a verified-KYC indicator, risk grade, income band, and prior loan outcomes; documents and contact/address/identity details are never returned to lender APIs. Add test wallet funds, invest at least $1 per contribution (never above available balance or remaining principal), and track investments, pro-rata EMI schedules, returns, wallet activity, transactions, and notifications. Funding and repayments are simulated test-mode ledger entries.
- **Borrower:** self-register, sign in using a mobile OTP (no borrower password sign-in), verify email/mobile with OTP, save a seven-step KYC draft, upload private identity/income/bank documents, submit KYC, and track admin review in real time. Only verified KYC can create a multi-step loan application. Loan submission includes an affordability check, EMI/interest estimate, supporting documents for medical/business purposes, and typed e-sign consent. Review uploaded KYC files from the Documents section; the dashboard includes the live KYC checklist, application funding progress, and transaction history. Test-mode EMI payments debit the borrower's wallet and atomically update the repayment schedule, lender balances, and ledger.
- **Lender KYC:** lenders can open KYC from their workspace, complete the same secure identity-verification flow, and track admin review. The admin queue identifies each applicant's role and uses lender-appropriate verification notices.

Funding uses a MongoDB transaction and conditional wallet/remaining-balance updates to prevent overfunding. A fully funded loan becomes `ACTIVE` and receives a persisted installment schedule. Repayments update the schedule, loan, lender investments, lender wallets, and transaction ledger atomically.

On full funding, the borrower, admin, and every lender invested in that loan receive a persisted notification; live funding and repayment socket payloads sent to lenders use the same masked borrower summary as the lender APIs.

The daily scheduler marks overdue installments, updates loan status, and persists reminders/overdue notifications. Admin withdrawals remain pending until approved or rejected; rejection returns the amount to the lender wallet.

## API overview

All paths below are prefixed with `/api`. Private endpoints require `Authorization: Bearer <access-token>`.

| Path | Access | Purpose |
|---|---|---|
| `GET /health` | Public | API health check |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/login/otp/send`, `POST /auth/login/otp/verify`, `POST /auth/refresh`, `GET /auth/me`, `POST /auth/change-password` | Public/signed in | Borrowers sign in with mobile OTP; lenders/admins use passwords |
| `GET/PATCH /kyc/me`, `POST /kyc/otp/:channel/send`, `POST /kyc/otp/:channel/verify`, `POST /kyc/documents/:type`, `GET /kyc/documents/:id`, `POST /kyc/submit` | BORROWER or LENDER (document reads: owner or ADMIN) | KYC drafts, contact OTP, private documents, and submission |
| `/admin/kyc/*`, `/admin/settings`, `/admin/disputes`, `/admin/*` | ADMIN | Document and KYC review, platform settings, lender/borrower management, loan review, filtered transactions, withdrawal and dispute review, audit log |
| `POST /loans/draft`, `PATCH /loans/:id/draft`, `PATCH /loans/:id/submit`, `GET /loans`, `GET /loans/:id/repayments`, `POST /loans/:id/repay`, `GET /loans/wallet`, `POST /loans/wallet/deposit` | BORROWER | Verified-profile loan applications, drafts, test-wallet funds, and EMI repayment |
| `GET /lender/summary`, `GET /lender/marketplace`, `GET /lender/loans/:id`, `POST /lender/loans/:id/fund` | LENDER | Summary, filtered marketplace, details, and funding |
| `GET /lender/investments`, `GET /lender/investments/:id`, `GET /lender/repayments`, `GET /lender/transactions` | LENDER | Investment, installment, earnings, and transaction records |
| `GET /lender/wallet`, `POST /lender/wallet/deposit`, `POST /lender/wallet/withdrawals`, `GET/PATCH /lender/profile` | LENDER | Test-mode wallet and profile settings |
| `GET /transactions`, `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/:id/unread` | Signed in | Own transaction and notification records |

The marketplace accepts `minAmount`, `maxAmount`, `minRate`, `maxRate`, `tenure`, `riskGrade`, `sort=newest|highest-interest|lowest-risk`, `search`, `page`, and `limit`. Transaction history supports type, status, date, search, sorting, and pagination.

## Security and realtime

Passwords are hashed with bcrypt. PAN and bank account numbers are encrypted with AES-256-GCM; PAN is also stored as a keyed fingerprint to prevent duplicate PAN registrations. Aadhaar is reduced to its last four digits in memory before persistence. Uploaded documents are stored outside public static paths and are retrievable only through authenticated owner/admin routes. Access/refresh JWTs, login and OTP/upload rate limits, account lockout, role middleware, protected routes, Helmet, an explicit CORS allow-list, server validation, and centralized errors are configured. Sockets authenticate with the access token and are assigned server-controlled user/role rooms.

Events include KYC and loan status changes, loan approval/funding, repayments, admin activity, and persisted notifications. Email status notices use Nodemailer when SMTP is configured. The KYC identity adapter is explicitly a SANDBOX format-check mock; it does not contact a government identity provider or establish real identity. IFSC branch lookup sends only the IFSC code to the configured lookup service. OpenAPI JSON is served at `/api/docs/openapi.json`.

## Known limitations

Government identity verification, real SMS delivery, credit bureau scoring, a real payment gateway, and legal/financial compliance review are not integrated. KYC checks run in a clearly labeled sandbox mode and require admin review. The wallet/funding/repayment ledger remains test-mode only. Configure production-grade document encryption/storage, access controls, retention, SMTP/SMS providers, and a compliance review before handling real applicants.

## Checks

```powershell
npm run lint --prefix client
npm run build --prefix client
```

### App theme

PeerLend uses a fixed mint-and-teal palette with light surfaces and soft card shadows. Shared design tokens live at the top of `client/src/royal-purple.css`; role dashboard refinements are in `client/src/dashboard-light-theme.css`. Components should use the shared tokens rather than define separate palettes. The app has no alternate theme selector or theme preference stored in local storage.

### End-to-end smoke checklist

- **Admin:** sign in with configured seed credentials; open `/admin`; inspect submitted KYC and private sample files; review KYC and check the audit log. Approve a submitted loan after verifying the borrower's KYC, set final APR/funding deadline, then review the seeded dispute and transactions.
- **Lender:** sign in with an admin-created or seeded account; complete first-login password change if required; add test funds; find an approved request (new approvals arrive live); fund part or all of it with two lenders if desired; confirm atomic progress, investment, wallet debit/repayment credit, transaction, and notifications. Confirm the marketplace and loan detail JSON contains only borrower initials, KYC verification state, income band, risk grade, and repayment-history counts—never private KYC or contact data.
- **Borrower:** sign in with the mobile number registered to the account and enter the OTP (shown by the UI in demo mode, delivered by the configured SMS provider otherwise); open `/borrower/onboarding`; request email and phone OTPs; complete personal, identity/document, employment, bank, references, and declaration steps; submit. Admin reviews/verifies it, and the borrower receives a live status update. The borrower then creates a loan draft, previews EMI/eligibility, uploads support for medical/business, e-signs, and submits. Admin approves it; a lender sees it in Marketplace. For the quicker seeded path, use the registered mobile number on the verified borrower sample, which has a persisted $2,000 test-wallet balance and an active loan with an EMI schedule.
- **Lender KYC:** sign in as a lender, open the KYC item in lender navigation, submit the required identity details/documents, and confirm the application appears in the admin KYC queue as a lender applicant.
- **Single command:** run `npm run dev` from the root (or `client`) and verify both the site and `/api/health` respond.
