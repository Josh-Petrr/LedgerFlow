# LedgerFlow

LedgerFlow is a prototype reconciliation app for reviewing bank transactions against invoice or payment records. It provides CSV/XLSX imports, rule-based matching, exception review, a dashboard, activity history, and reconciled CSV export. It is not an accounting ledger or a bank-connected payment product.

## Technologies

- **MongoDB:** application data storage through Mongoose
- **Express.js 5 and Node.js:** REST API and server
- **React 19:** browser application, built and served in development with Vite
- **Frontend libraries:** React Router, Tailwind CSS, Axios, Recharts, and React Hot Toast
- **Backend libraries:** Mongoose, Multer, ExcelJS, csv-parse, bcryptjs, and jsonwebtoken
- **Testing and linting:** Node.js built-in test runner and Oxlint

## What the app does

- Users register and sign in with email and password. Passwords are hashed with bcryptjs; API access uses JWT bearer tokens.
- The app provides dashboard, data upload, exception review, and company settings pages.
- Bank statement and invoice/payment files can be previewed, mapped, validated, and confirmed. Mapping templates can be saved and reused.
- Imports accept CSV and XLSX files up to 5 MB. XLSX processing reads the first worksheet. Bank amounts can be signed amounts or split debit/credit columns; DR/CR codes are supported.
- Potential duplicate rows are warned about. A warning does not remove the row; confirming the import still imports it.
- Matching compares transactions and invoices one to one. Users can review suggested candidates, manually match a transaction, ignore it, or add an internal note.
- The dashboard shows transaction statuses, selected-period transaction totals, reconciliation activity, and recent activity. Matched records can be exported as CSV.

## Matching rules

Candidate pairs must be no more than three days apart. Automatic matching requires an exact amount, compatible directions, and strong supporting evidence from a matching reference or sufficiently similar description/counterparty text. Weaker exact-amount candidates can be shown as Medium confidence for review; amount differences are not automatically accepted.

## Project layout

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
  models/       User, company, transaction, invoice, match, template, activity log
  routes/       Express API route definitions
  test-fixtures/CSV scenarios used by parser and upload tests
  utils/        CSV/XLSX parsing, matching, and CSV export logic

test-files/     CSV files for trying the upload and column mapping flow
```

## Requirements

- Node.js 20.19+ or 22.12+ (required by the installed Vite version)
- npm
- MongoDB, local or hosted

## Run locally

From the repository root, use two terminals.

### Backend

Create `backend/.env` with a MongoDB URI and a long, random JWT secret:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/ledgerflow
JWT_SECRET=replace_with_a_long_random_secret
PORT=5000
NODE_ENV=development
```

Replace the example secret before running the server. Do not commit `.env` or share credentials. Then start the API:

```bash
cd backend
npm install
npm run dev
```

The API uses port 5000 by default. `npm start` runs the server without Node watch mode. The server requires MongoDB to connect before it starts listening.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite normally serves the app at `http://localhost:5173`. The frontend calls `http://localhost:5000/api` by default. To use another API URL, create `frontend/.env`:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Create an account, upload a bank statement and an invoice/payment file, map columns if needed, validate and confirm each import, then run matching and review remaining exceptions.

## Workspace and roles

Registration uses one shared company record: the first registration creates it, and later registrations join that same company. The company name entered at signup is used when the shared company is first created; later signup names do not create separate workspaces. The first user is assigned `admin` and later users `accountant`. These roles are stored and displayed, but the current routes do not enforce different permissions by role.

Records and templates are queried by company, which currently means the shared workspace. The application does not currently provide separate company workspaces or a company invitation flow.

## API overview

All routes are prefixed by `/api`. Registration and login are public; the other routes require `Authorization: Bearer <token>`.

| Area | Endpoints | Purpose |
| --- | --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Register, sign in, and retrieve the signed-in user |
| Company | `GET /company`, `PUT /company` | Read or update company name and currency |
| Upload | `GET /upload/templates`, `POST /upload/templates` | List or save import mappings |
| Upload | `POST /upload/preview/:kind`, `POST /upload/validate/:kind`, `POST /upload/confirm/:kind` | Preview, validate, or import mapped files; `kind` is `bank-statement` or `invoices` |
| Upload | `POST /upload/bank-statement`, `POST /upload/invoices` | Import with default column recognition |
| Matching | `POST /match/run`, `GET /match/results`, `GET /match/export` | Run matching, list results, or export matches as CSV |
| Exceptions | `GET /exceptions`, `PUT /exceptions/:id/manual-match`, `PUT /exceptions/:id/ignore`, `POST /exceptions/:id/note` | List/filter transactions and record review actions |
| Dashboard | `GET /dashboard/stats`, `GET /dashboard/activity` | Read dashboard metrics and recent activity |

## Tests and checks

From `backend`, run the database-independent unit tests:

```bash
node --test utils/csvParser.test.js utils/csvExport.test.js utils/matchingEngine.test.js middleware/errorMiddleware.test.js middleware/authMiddleware.test.js controllers/exceptionController.test.js controllers/dashboardController.test.js
```

`npm test` from `backend` runs all backend tests, including MongoDB integration tests. Integration tests require a dedicated test database configured through `backend/.env`; they create temporary records and clean them up. Do not point them at production or important development data.

From `frontend`, run the available checks:

```bash
npm run lint
npm run build
```

The repository includes tests for CSV/XLSX parsing and validation, matching rules and deterministic assignment, CSV export, authentication middleware, error handling, exception filters, and dashboard date ranges. MongoDB integration tests exercise upload persistence and audit logs, match persistence, company settings, and exception/dashboard behavior with company-scoped data. Run `npm test` to execute the complete backend suite against a dedicated test database.

Verification on 2026-12-24: all 43 backend tests passed, including MongoDB integration tests; frontend lint passed; and the frontend production build completed successfully with Vite 8.4.5.

## Code0 development experience

Code0 was used during development to understand and build parts of the application. For each area below, the independent checks refer to the implementation and test coverage in this repository.

1. **Authentication and project foundation:** Code0 assisted with the Express/Mongoose setup, user and company models, registration/login endpoints, and JWT protection. **Independently checked:** the auth middleware tests cover missing and invalid bearer tokens, loading a user from a valid token, and role authorization. **Outcome:** protected API routes and registration/sign-in flows.
2. **CSV/XLSX import workflow:** Code0 assisted with file parsing, validation, upload endpoints, and the React mapping flow. **Independently checked:** parser tests cover malformed rows, amounts, ambiguous dates, signed and split amounts, DR/CR codes, and XLSX cells; upload integration tests cover persisted imports and audit logs. **Outcome:** preview, map, validate, and confirm imports, with reusable templates and duplicate warnings.
3. **Matching engine:** Code0 assisted with deterministic matching and candidate explanations. **Independently checked:** matching tests cover exact amounts, direction compatibility, three-day boundaries, reference/text evidence, confidence, and deterministic assignment. **Outcome:** supported pairs can match automatically while weaker candidates remain available for review.
4. **Exceptions and dashboard:** Code0 assisted with exception filters and manual match, ignore, and note actions, plus dashboard APIs. **Independently checked:** unit and integration tests cover filters, review actions, company-scoped records, metrics, and activity. **Outcome:** users can review unmatched transactions and see period summaries and an activity history.
5. **Frontend and export:** Code0 assisted with the dashboard, upload, exception, and company settings pages, API wiring, and reconciled CSV export. **Independently checked:** the frontend lint/build commands are available, and CSV export tests cover delimiters, quotes, formula safety, and exported rows. **Outcome:** a React interface connected to the API with CSV download support.

## Sample files

- `test-files/sample_bank_statement.csv` and `test-files/sample_invoices.csv` are the basic upload pair.
- The corresponding `_v2.csv` files use different column names to demonstrate mapping.
- The invoice samples omit direction, so they can demonstrate imports and candidate review where direction evidence is unavailable.
- `backend/test-fixtures/` contains synthetic valid and invalid CSV scenarios used by parser and upload tests.

## Current limitations

- Imports support CSV and XLSX only, with a 5 MB limit. Only the first worksheet is read; PDFs, scans, and OCR are unsupported.
- Date and description are required for both import kinds; invoices also require an amount. Ambiguous numeric dates need a selected format, and invalid dates or amounts need correction in the source file.
- Matching is one transaction to one invoice. It does not automatically handle fees, TDS, partial payments, or a payment settling multiple invoices.
- Automatic matching requires exact amounts, compatible directions, dates within three days, and strong reference or text evidence. Amount tolerance is not applied.
- The dashboard reports transaction totals and statuses, not a bank account balance. Opening and statement balances are not tracked.
- There is no direct bank connection, payment processing, or full accounting ledger.
- The app currently has one shared company workspace and no role-specific route permissions.

## Screenshots

See the [LedgerFlow Screenshot Guide](LedgerFlow_Screenshot_Guide.docx) for application screenshots and explanations of the visible pages and controls. The repository link below is the project submission link; no hosted application demo URL is included. To try the app, follow the local setup instructions above.

## Repository

[Josh-Petrr/LedgerFlow on GitHub](https://github.com/Josh-Petrr/LedgerFlow)
