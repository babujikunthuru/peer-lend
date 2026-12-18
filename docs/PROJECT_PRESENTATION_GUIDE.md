# PeerLend - Project Documentation and Presentation Guide

## 1. Project at a glance

**PeerLend** is a role-based peer-to-peer lending application prototype. It connects borrowers who submit funding requests, lenders who review and fund approved requests, and administrators who operate identity review, loan decisions, platform settings, and oversight.

The application demonstrates an end-to-end lending workflow: account access, contact verification, KYC (know your customer), loan application, administrative review, marketplace funding, scheduled repayments, wallet ledgers, notifications, and audit history.

> **Important scope:** PeerLend is a development/demo prototype. Wallet deposits, withdrawals, funding, disbursement, and repayments are simulated database ledger entries; no real money moves. It has no payment gateway, government identity verification, credit-bureau connection, or legal/financial compliance approval. Do not present it as a live lending or investment service.

## 2. Problem and project objectives

### Problem addressed

A lending process involves several parties and many hand-offs. If borrower information, identity checks, approval decisions, funding progress, and repayments are handled in separate places, it is difficult to follow the request and its history.

### Project objective

PeerLend provides one application in which:

- Borrowers can submit identity information, documents, and loan requests.
- Administrators can review KYC and loan applications and manage platform rules.
- Lenders can review approved requests, make test-mode contributions, and track their investments.
- Each role can see its own balances, transactions, status updates, and notifications.
- Changes to important workflow steps can be persisted and sent to connected users in real time.

## 3. People and permissions

| Role | Main responsibilities |
|---|---|
| **Borrower** | Register, sign in with mobile OTP, verify contact channels, complete KYC, submit loan applications, view funding progress, and make test-mode repayments. |
| **Lender** | Sign in to an administrator-provisioned account, complete a required first-login password change when prompted, complete lender KYC, review requests, add test wallet funds, invest, and monitor repayments and returns. |
| **Administrator** | Review KYC applications and documents, approve/return/reject loan requests, set the final annual rate, manage lender and borrower accounts, configure platform limits, review withdrawals and disputes, and inspect transactions and audit history. |

Protected frontend routes and backend middleware enforce role and contact-verification requirements. Lenders do not receive borrowers' full KYC documents, identity numbers, contact details, or addresses through marketplace responses.

## 4. Technology stack

Versions below are the versions/ranges declared in the project manifests; package-lock files may resolve patch versions.

| Layer | Technologies | How the project uses them |
|---|---|---|
| Web UI | React 19, JavaScript/JSX, CSS | Role-based pages, dashboards, forms, and responsive user interface. |
| Frontend tooling | Vite 8, `@vitejs/plugin-react` | Local development server, `/api` and Socket.IO proxy, and production frontend build. |
| Navigation and API | React Router 7, Axios | Role-protected routes and HTTP requests; Axios attaches access tokens and attempts access-token refresh after an eligible 401 response. |
| Live updates | Socket.IO client 4 and Socket.IO server 4 | Authenticated events for notifications, KYC/loan status, funding, repayments, and wallet updates. |
| Backend | Node.js (ES modules), Express 5 | REST-style JSON API, controllers, middleware, startup checks, and centralized error responses. |
| Persistence | MongoDB with Mongoose 9 | Users, KYC applications/documents, loans, investments, repayments, transactions, notifications, disputes, settings, and audit records. |
| Authentication and security | JSON Web Token, bcrypt, Helmet, CORS allow-list, `express-rate-limit` | Signed access/refresh flows, password hashing, security headers, origin restrictions, and request throttling. |
| Document uploads | Multer, Node.js filesystem APIs | Accepts JPG, PNG, and PDF uploads (one file, up to 5 MB) into a private, non-public directory. |
| Email and OTP | Nodemailer; optional MSG91 SMS configuration | Email delivery can use configured SMTP. Mobile OTP can use configured MSG91; demo OTP is for non-production only. |
| Scheduled processing | `node-cron` | Daily repayment maintenance for due/overdue installments and reminders. |
| Quality and API reference | oxlint, Vite build, Node.js `node:test`, OpenAPI 3 JSON | Lint/build checks, focused unit tests, and an API schema at `/api/docs/openapi.json`. |

## 5. High-level architecture

```text
Borrower / Lender / Admin browser
        |                         \
        | HTTPS-style JSON API     \ Authenticated Socket.IO
        v                           v
React + Vite  ----------------->  Express + Socket.IO server
                                      |
                         Routes -> middleware -> controllers
                                      |
                                Mongoose models
                                      |
                                   MongoDB

Private KYC files: server filesystem/private upload directory
Optional integrations: SMTP email, MSG91 SMS, IFSC lookup service
```

In local development, Vite serves the frontend on port `5173` and proxies `/api` and `/socket.io` to the backend on port `5000` by default. The API health endpoint is `/api/health`.

### Request lifecycle

1. A user opens a React route. `AuthContext` and protected-route components determine whether the user is signed in and allowed to access the role workspace.
2. The frontend calls an API method in the service layer. Axios attaches the access token when present.
3. Express routes apply authentication, role checks, verification requirements, rate limits, and upload validation as appropriate.
4. Controllers validate the request and read/write MongoDB through Mongoose. Funding and repayment use MongoDB transactions so related ledger changes commit together.
5. The backend returns a JSON result. For supported changes, Socket.IO also notifies authenticated user/role rooms; the application persists notifications in MongoDB.

## 6. End-to-end business workflow

### A. Borrower onboarding and KYC

1. The borrower registers and signs in using a mobile OTP. Lenders and administrators use password-based sign-in; lender accounts are provisioned by an administrator.
2. The borrower verifies email and phone with OTP. Demo OTP mode can expose a configured test code in the UI and is rejected in production. Without a configured SMS provider, mobile OTP endpoints are unavailable outside demo mode.
3. The borrower completes the seven KYC screens: **Account verification, Personal details, Identity documents, Income & work, Bank details, References & consent, and Review**.
4. KYC documents are uploaded privately; supported formats are JPG, PNG, and PDF, with a 5 MB per-file limit.
5. The borrower submits the KYC application. The administrator reviews the application and documents, then verifies it, rejects it with a reason, or requests resubmission/corrections. The borrower sees the updated status and notification.

KYC statuses include `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `VERIFIED`, `REJECTED`, and `RESUBMISSION_REQUIRED`. The identity-check adapter is explicitly a SANDBOX format-check mock; it is not a government identity service.

### B. Loan application and review

1. After KYC has been submitted, the borrower saves a loan draft and completes the application details: amount, purpose, term, repayment frequency (the current submission flow uses monthly), and electronic-signature consent.
2. Server-side checks enforce configured loan amount and interest-rate limits, assess affordability/debt-to-income, and compute an application risk estimate. Medical and business requests require supporting documents.
3. The borrower submits. The loan is saved with a status history and becomes available in the administrator review workflow.
4. The administrator reviews the application and chooses approve, return for more information, or reject. Approval includes setting the final annual interest rate and funding deadline.
5. Approved requests become visible to eligible lenders in the marketplace. The interface displays progress and a masked borrower summary rather than private identity/contact data.

**KYC timing note:** the backend permits a borrower to submit a loan request after submitting KYC; administrator loan approval is gated on verified KYC. This means KYC and loan review can overlap.

Common loan states include `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `MORE_INFO_REQUIRED`, `APPROVED`, `FUNDING`, `ACTIVE`, `COMPLETED`, `OVERDUE`, and `REJECTED`. A request may be returned for corrections and resubmitted.

### C. Lender review and funding

1. An administrator creates/provisions lender accounts. A lender signs in and completes any required first-login password change and KYC.
2. The lender reviews requests and the marketplace, using available request details, filters, and risk/repayment summaries.
3. The lender adds **test-mode** funds to the wallet and chooses an investment amount. Contributions cannot exceed the lender's available balance or the loan's remaining amount; a lender cannot fund their own loan.
4. Each contribution updates the wallet, loan funding progress, investment, and transaction ledger within a MongoDB transaction.
5. When the request is fully funded, the application changes it to active, persists its repayment schedule, records a simulated borrower disbursement, and notifies the relevant parties.

Funding and any displayed return/EMI estimates are demonstrations, not a payment or investment service.

### D. Repayment and ongoing maintenance

1. After full funding, a schedule of installments is stored. The borrower can review upcoming installments and make a test-mode payment from the test wallet.
2. Repayment processing debits the borrower, allocates payment to the schedule's interest/principal, credits lenders proportionally, updates investments, and creates transaction records in one MongoDB transaction.
3. Connected users receive supported real-time updates; notifications are also persisted for later viewing.
4. A daily `node-cron` job checks installments due within the next three days, marks overdue items/loans when appropriate, and creates repayment reminders or overdue notifications.
5. An administrator can review pending lender withdrawals and open disputes. A rejected withdrawal is returned to the lender's test wallet.

## 7. Data model overview

| Model / collection | Purpose |
|---|---|
| `User` | Account, role, activation state, password hash, wallet balance, and lender identity. |
| `KycApplication` | KYC status, personal/identity/employment/bank details, references, consent, and review data. |
| `KycDocument` | Private uploaded document metadata, type, and review status. File bytes live in private filesystem storage. |
| `Loan` | Request details, status history, APR, risk/affordability fields, funding progress, and review information. |
| `Investment` | Lender contribution, repaid principal, earned interest, and investment status. |
| `Repayment` | Installment amount, due date, payment allocation, and installment status. |
| `Transaction` | Append-style record of simulated deposits, funding, repayments, disbursements, withdrawals, and related ledger events. |
| `Notification` | Persisted user-facing status and reminder messages. |
| `AuditLog` | Administrator action metadata for oversight. |
| `PlatformSettings` | Configurable loan limits, rates, debt-to-income limit, fee, and funding window. |
| `Dispute`, `Counter` | Dispute workflow and generated identifier support. |

## 8. Main API groups

All API paths are prefixed with `/api`. Private routes use a bearer access token and role/ownership checks.

| API group | Main purpose |
|---|---|
| `/auth` | Registration, password login, borrower OTP login, refresh, current user, password change, and contact OTP. |
| `/kyc` | KYC draft, OTP verification, IFSC lookup, private document upload/download, and KYC submission. |
| `/loans` | Borrower loan drafts/submission, own loan list, test wallet, repayment schedule, and test repayment. |
| `/lender` | Lender summary, request review, marketplace, investments, repayments, wallet, profile, and transactions. |
| `/admin` | Overview/settings, account management, KYC and loan review, transactions, withdrawals, disputes, and audit logs. |
| `/notifications`, `/transactions` | Signed-in user's notification and transaction history. |
| `/health`, `/docs/openapi.json` | Health check and OpenAPI JSON reference. |

## 9. Security, privacy, and integrity

- Passwords are hashed with bcrypt; access is controlled with JWT authentication and role-specific middleware.
- PAN and bank account numbers use AES-256-GCM encryption; PAN also has a keyed fingerprint for duplicate detection. Aadhaar is reduced to its last four digits before persistence.
- KYC files are stored outside public static paths and served through authenticated owner/admin routes.
- Helmet, a configured CORS allow-list, request validation, account/OTP/upload rate limits, and centralized API errors are present.
- Socket.IO connections are authenticated with an access token; user and role rooms are assigned on the server.
- MongoDB transactions and conditional updates protect funding/repayment ledger consistency and reduce race conditions such as overfunding.
- Lender marketplace data is deliberately masked; lender APIs do not expose full borrower KYC.
- Production requires a strong JWT secret and separate KYC encryption key. Secrets belong in private environment configuration, never in source control.

These are application-level controls in a prototype, not a claim of a completed compliance, penetration-test, or production-readiness assessment.

## 10. Run locally

### Requirements

- Node.js `20.19+` or `22.12+`
- npm
- MongoDB Community Server or MongoDB Atlas
- MongoDB replica set for multi-document transaction workflows

### Setup (PowerShell, from the repository root)

```powershell
npm run install-all
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Set the private values in `server\.env`: at minimum `MONGO_URI` and a private `JWT_SECRET` of at least 32 characters. Use a separate `KYC_ENCRYPTION_KEY` of at least 32 characters, especially for production. Configure `CLIENT_URL` to the frontend origin. Optional email/SMS settings are described in the root README and `server\.env.example`. Do not publish real credentials.

For an isolated development demo, enable demo OTP only with `NODE_ENV=development`, `DEMO_OTP_MODE=true`, and a six-digit `DEMO_OTP_CODE`. Do not enable demo OTP in production.

### Seed and launch

```powershell
npm run seed
npm run dev
```

Open `http://localhost:5173`; check `http://localhost:5173/api/health`. Configure seed-account details through environment values and use the seed output/configured values for sign-in. Seed is intended for development demonstrations, not production user creation.

Useful checks:

```powershell
npm run lint --prefix client
npm run build --prefix client
```

Focused tests use Node's built-in `node:test`. Test files are present in both `server` and `client`, but there is no single root `npm test` script. Run `node --test` from each package directory to execute that package's tests.

## 11. Recommended live presentation demo

Prepare the database and run the app before presenting. Have admin, borrower, and lender logins ready, and use separate browser profiles/incognito windows so role sessions do not overwrite each other. Use demo OTP only in a local or isolated non-production setup.

1. **Introduce the problem and roles** (30-45 seconds): explain borrower, lender, and administrator.
2. **Show borrower KYC** (1 minute): open the seven-step form, show private document upload and KYC submission/status.
3. **Show admin review** (1 minute): inspect KYC queue/document decision, then loan approval and final APR.
4. **Show the borrower loan request** (1 minute): demonstrate eligibility inputs, supporting documents where required, typed-name consent, and submitted status.
5. **Show lender marketplace** (1 minute): filter an approved request, add demo wallet funds, and make a partial or final contribution.
6. **Show funding and repayments** (1 minute): show funding progress, investment, schedule, and one test repayment; point to corresponding ledger/notifications.
7. **Show admin oversight** (30-45 seconds): overview, transactions, withdrawal/dispute queues, or audit log.
8. **Close with scope** (30 seconds): emphasize simulated money and sandbox identity checks; mention the next integrations required before production.

### Short presenter script (Telugu-English, transliterated)

> "Namaskaram. Maa project PeerLend, borrowers mariyu lenders madhya loan request process ni manage chese web application prototype. Indulo borrower, lender, admin ani moodu roles unnayi. Borrower KYC submit chesi loan request create chestaru; admin documents and request review chesi rate approve chestaru; lender marketplace lo request ki test funds contribute chestaru. Full funding tarvata EMI schedule create avutundi, repayment and transaction records database lo update avutayi. Notifications real time lo kanipistayi. Ikkada wallet, funding, repayment anni demo/test mode maatrame; real money transfer jaragadu, government identity service kuda connect cheyyaledu."

### Questions you may be asked

- **Is this real lending?** No. It is a workflow prototype; the money ledger is simulated and no payment gateway is connected.
- **How is identity verified?** Users submit KYC details/documents for administrator review. The identity adapter is a sandbox mock, not a government verification API.
- **How is double-funding avoided?** Funding uses transaction-scoped conditional updates against wallet balance and remaining loan amount.
- **What happens when a loan is fully funded?** A repayment schedule is saved, the simulated borrower wallet is credited, and notifications/ledger entries are created.
- **How are lenders protected from seeing private information?** Marketplace responses use a masked borrower summary and exclude private KYC/contact/address information.
- **Can it go to production as-is?** No. Payment/SMS/identity integrations, regulatory and security review, production data controls, and several user-interface consistency issues must be addressed first.

## 12. Known limitations and presentation cautions

- Deposits, withdrawals, loan funding/disbursement, and repayments are simulated; no money moves and there is no gateway integration.
- Government identity verification, credit-bureau scoring, real SMS unless MSG91 is configured, and compliance/legal approval are not integrated. KYC identity checking is sandbox-only and admin-reviewed.
- Lender returns and EMI schedules are estimates generated from the approved APR and stored application data; they are not an offer, guarantee, or financial advice.
- Currency formatting is currently inconsistent across screens: some components display INR while others format amounts as USD. Avoid claiming a unified production currency until the UI and monetary configuration are standardized.
- Email delivery depends on SMTP configuration. Phone OTP requires MSG91 configuration outside demo OTP mode.
- Private file storage is local by default; production needs reviewed private object storage, key management, retention/deletion rules, monitoring, backups, and access controls.
- The application has unit tests and frontend lint/build checks, but no single root test command or documented end-to-end automation suite.

## 13. Future work

Prioritize these steps before any real-world financial use:

1. Standardize currency, rounding, locale, and financial display across every screen and service.
2. Integrate and independently validate a compliant payment provider and reconciliation flow; separate demo and live money paths.
3. Replace sandbox identity checks with an approved provider and obtain legal/regulatory review for operating jurisdiction(s).
4. Add formal threat modeling, security testing, secrets/key management, audit retention, monitoring, backups, and incident response.
5. Move private uploads to access-controlled object storage with malware scanning, retention/deletion policies, and encryption/key-rotation review.
6. Add end-to-end tests for role workflows, concurrent funding/repayments, failure recovery, and deployment.
7. Improve deployment operations: HTTPS, production environment validation, migrations/index review, health monitoring, and documented recovery procedures.

## 14. Source map

- `client/src/main.jsx` - frontend routes and role-protected workspaces.
- `client/src/services/api.js` - API client and role-specific service methods.
- `server/index.js` - Express server, route registration, startup checks, and API error handling.
- `server/routes/` - API route definitions and middleware.
- `server/controllers/` - authentication, KYC, loan, lender, repayment, and admin workflows.
- `server/models/` - MongoDB/Mongoose data models.
- `server/sockets/index.js` and `server/utils/loanEvents.js` - authenticated real-time events.
- `server/jobs/loanMaintenance.js` - scheduled repayment reminders and overdue processing.
- `server/docs/openapi.json` - OpenAPI 3 API description.
- Root `README.md` - setup, environment, seed-data, API, and smoke-test reference.

## 15. One-minute summary

PeerLend is a React and Node.js web application backed by MongoDB that models a complete peer-lending workflow across borrowers, lenders, and administrators. Its main value is the integration of KYC review, loan approval, a masked lending marketplace, simulated funding and repayment ledgers, role permissions, audit records, and real-time notifications. It is a demonstrator, not a live financial product; money movement and government identity verification are not implemented.
