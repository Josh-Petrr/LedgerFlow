# LedgerFlow

LedgerFlow is a MERN stack reconciliation prototype for finance teams. It imports bank transactions and invoice or payment records, suggests and creates supported matches, and gives users a workspace to review unmatched transactions.

## Problem and approach

Finance teams often compare bank exports with invoices manually in spreadsheets. LedgerFlow brings those records into one workspace, applies explainable matching rules, and records review actions in an activity log. It is an assessment prototype; it is not a full accounting system.

## Features

- Register and sign in with JWT authentication; passwords are hashed with bcrypt.
- Manage a company name and currency.
- Import bank statements and invoices from CSV or XLSX files (up to 5 MB; XLSX imports read the first worksheet).
- Preview file headers and sample rows, map source columns, validate rows, and confirm imports.
- Save and reuse company-scoped import mapping templates.
- Support signed bank amounts, separate debit and credit columns, and DR/CR direction codes.
- Warn about possible duplicate rows without silently dropping them; confirmation still imports warned rows.
- Automatically match eligible one-to-one transaction and invoice pairs, with confidence and reasons. Show candidate suggestions for manual review.
- Filter exceptions by status, date, and amount; manually match or ignore a transaction and add an internal note.
- View company-scoped dashboard totals, transaction status counts, period totals, and recent activity.
- Export matched records as CSV.

## Matching behavior

Candidate pairs must be within three days. Automatic matches require an exact amount, compatible transaction and invoice directions, and strong supporting evidence from a matching reference or sufficiently similar description/counterparty text. A weaker exact-amount candidate can be shown as Medium confidence for a person to review; it is not automatically matched. Amount differences are never automatically tolerated.

## Technology

- **Frontend:** React 19, Vite, React Router, Tailwind CSS, Axios, Recharts, React Hot Toast, TanStack Table (installed)
- **Backend:** Node.js, Express 5, Mongoose, Multer, ExcelJS, csv-parse
- **Database:** MongoDB
- **Authentication:** JSON Web Tokens and bcryptjs
- **Tests and tooling:** Node.js built-in test runner, Oxlint

## Architecture

```text
frontend/src/
  components/   Shared layout, protected route, match action
  context/      Authentication and upload draft state
  pages/        Login/register, dashboard, uploads, exceptions, company settings
  services/     Axios API client and error message helper

backend/
  config/       MongoDB connection
  controllers/  Authentication, company, upload, matching, exceptions, dashboard
  middleware/   JWT authorization and centralized error handling
  models/       Mongoose schemas for users, company, imports, matches, and activity
  routes/       Express API route definitions
  scripts/      One-off data migration utility
  utils/        CSV/XLSX parsing, matching, and CSV export logic
```

The React app calls the Express API at `VITE_API_URL` (default `http://localhost:5000/api`). The backend validates requests, scopes records to the signed-in user's company, and stores them in MongoDB. The upload flow previews and validates files before confirmation. Matching and exception actions update transaction/invoice records and create activity log entries.

## Requirements

- Node.js 20.19+ or 22.12+ (required by the installed Vite version)
- npm
- A MongoDB database (local MongoDB or MongoDB Atlas)

## Setup and run locally

Open two terminals from the repository root.

### 1. Configure and start the backend

Create `backend/.env` with your own MongoDB connection string and a long, random JWT secret:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/ledgerflow
JWT_SECRET=replace_with_a_long_random_secret
PORT=5000
NODE_ENV=development
```

Replace the example `JWT_SECRET` value before starting the server. For MongoDB Atlas, use the connection string for your own database. Do not commit `.env` or share credentials.

Then run:

```bash
cd backend
npm install
npm run dev
```

The API starts at `http://localhost:5000` by default. `npm start` runs it without Node's watch mode.

### 2. Start the frontend

```bash
cd frontend
npm install
npm run dev
```

Vite prints the local frontend URL (normally `http://localhost:5173`). The default API URL is `http://localhost:5000/api`. To change it, create `frontend/.env` and set, for example:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Create an account in the app, import a bank statement and invoice/payment file, validate and confirm each import, then run matching and review any remaining exceptions.

## API overview

All routes below are prefixed by `/api`. Except registration and login, endpoints require `Authorization: Bearer <token>`.

| Area | Endpoints | Purpose |
| --- | --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Create account, sign in, retrieve current user |
| Company | `GET /company`, `PUT /company` | Read and update company name/currency |
| Upload | `GET /upload/templates`, `POST /upload/templates` | List and save import mappings |
| Upload | `POST /upload/preview/:kind`, `POST /upload/validate/:kind`, `POST /upload/confirm/:kind` | Preview, validate, and import mapped CSV/XLSX (`kind`: `bank-statement` or `invoices`) |
| Upload | `POST /upload/bank-statement`, `POST /upload/invoices` | Direct import endpoints using default column recognition |
| Matching | `POST /match/run`, `GET /match/results`, `GET /match/export` | Run matching, list matches, export matched rows as CSV |
| Exceptions | `GET /exceptions`, `PUT /exceptions/:id/manual-match`, `PUT /exceptions/:id/ignore`, `POST /exceptions/:id/note` | List/filter transactions and record review actions |
| Dashboard | `GET /dashboard/stats`, `GET /dashboard/activity` | Read company metrics and recent activity |

## Checks and tests

From `backend`, run the database-independent unit tests:

```bash
node --test utils/csvParser.test.js utils/csvExport.test.js utils/matchingEngine.test.js middleware/errorMiddleware.test.js middleware/authMiddleware.test.js controllers/exceptionController.test.js controllers/dashboardController.test.js
```

`npm test` runs all backend tests, including MongoDB integration tests. Those integration tests load `backend/.env`, create temporary records, and clean them up. Run them only with a dedicated test database; do not point them at production or important development data.

From `frontend`, run:

```bash
npm run lint
npm run build
```

The recorded full backend test run completed with 43 passing tests, including MongoDB integration tests, on three consecutive runs. Integration tests used temporary company records in the configured test database and cleaned them up afterward. Frontend lint and the production build passed. Browser-based visual checks could not be completed in this environment because Chrome and Edge exited before rendering when their GPU processes failed to start.

## Sample and test data

- `test-files/` contains four CSVs for demonstrating the upload interface: `sample_bank_statement.csv` with `sample_invoices.csv` are the basic pair; the two `_v2` files use different bank and invoice column names to demonstrate column mapping. Select them on the Data uploads page, map columns when needed, validate, and confirm the imports. The invoice samples do not include an invoice direction field, so they are useful for demonstrating review suggestions as well as import.
- `backend/test-fixtures/` contains synthetic CSV scenarios used by the automated parser and upload integration tests: valid bank and invoice scenarios plus an invalid-import case. They are test inputs; the test code reads these paths directly.

## Code0 development activities

Code0 was used during development for these activities:

1. **Authentication:** Code0 assisted with the Express/Mongoose foundation, auth endpoints, JWT protection, and user/company models. The routes and middleware were reviewed, and auth tests checked missing and invalid tokens plus role authorization; the result is a protected login and registration flow.
2. **CSV/XLSX imports:** Code0 assisted with parsing, validation, upload endpoints, and the React mapping wizard. Parser tests checked valid files, malformed rows, ambiguous dates, and XLSX input; the result is a preview, map, validate, and confirm workflow with saved templates and duplicate warnings.
3. **Matching:** Code0 assisted with the deterministic matching engine and candidate explanations. Tests checked exact-amount requirements, direction conflicts, date boundaries, confidence, and repeatability; the result is automatic matching only for supported pairs, with weaker candidates left for review.
4. **Exceptions and dashboard:** Code0 assisted with filters, manual match/ignore/note actions, and dashboard APIs. Unit and integration checks covered filtering, company scoping, metrics, and activity; the result is an auditable review workflow and period summary.
5. **Frontend and final polish:** Code0 assisted with the dashboard, uploads, exceptions, company settings, and CSV export. Frontend lint/build and CSV export tests were run; the result is a working React interface connected to the API and a reconciled CSV download.

## Known limitations

- Imports support CSV and XLSX only, with a 5 MB limit. XLSX processing reads only the first worksheet; PDFs, scans, and OCR are not supported.
- Date and description are required for both import kinds; invoices also require an amount. Ambiguous numeric dates require a selected format, and unsupported dates need correction in the source file.
- Matching is one transaction to one invoice. It does not automatically handle TDS, fees, partial payments, multiple invoices settled by one payment, or batch settlements.
- Automatic matching requires exact amounts, compatible directions, dates within three days, and strong reference or text evidence. Amount tolerance is not applied.
- The dashboard shows transaction activity and selected-period totals, not the actual bank balance. Opening and statement balances are not tracked.
- Users upload bank exports; there is no direct bank connection, payment processing, or full accounting ledger.
- The app currently uses a single shared company workspace. The `admin` and `accountant` roles are stored, but route-level permission differences are not currently applied.
- Integration tests need a separate test MongoDB database configured through `backend/.env`.

## Screenshots and demonstration

See the [LedgerFlow Screenshot Guide](LedgerFlow_Screenshot_Guide.docx) for the supplied application screenshots and concise explanations of the visible pages and controls.

## Repository

GitHub: [Josh-Petrr/LedgerFlow](https://github.com/Josh-Petrr/LedgerFlow)
