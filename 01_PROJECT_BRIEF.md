# LedgerFlow – Project Brief

## Project Name
LedgerFlow

## One-line Description
A lightweight transaction reconciliation platform that helps finance teams automatically match bank statements with invoices/payments and efficiently manage exceptions.

## Problem Statement
Growing companies and mid-market finance teams still spend significant time every month manually reconciling bank statements against invoices and payments using Excel. This process is slow, error-prone, difficult to audit, and does not scale. Existing enterprise tools are too expensive and complex for many of these teams.

## Solution
LedgerFlow allows users to:
1. Upload a bank statement (CSV)
2. Upload an invoices/payments export (CSV)
3. Automatically match transactions using amount, date range, and description/reference similarity
4. Review and resolve exceptions in a clean workflow
5. View a dashboard with key reconciliation metrics

## Target Users
- Finance teams in growing companies (SaaS, e-commerce, agencies, startups)
- Accountants and finance managers who currently reconcile in spreadsheets

## Core Features (Must be fully functional)

### Authentication & Users
- User registration and login
- JWT-based authentication
- Roles: Admin and Accountant
- Protected routes

### Company
- Basic company profile (name, currency)

### Data Upload
- Upload Bank Statement (CSV)
- Upload Invoices / Payments (CSV)
- Preview of uploaded data
- “Upload Image/PDF – Coming Soon” button (disabled with tooltip)

### Matching Engine
- Automatic matching based on:
  - Exact amount match
  - Date within ±3 days
  - Fuzzy similarity on description / reference
- Confidence score: High / Medium / Low
- Statuses: Matched, Unmatched, Manually Matched, Resolved, Ignored

### Exception Management
- Dedicated Exceptions page
- Filters (status, date range, amount)
- Actions:
  - Manually match
  - Mark as Resolved
  - Ignore / Write-off
  - Add internal note
- Activity log on each exception

### Dashboard
- Total transactions processed
- Auto-match rate (%)
- Open exceptions count
- Simple charts (match status breakdown)
- Recent activity feed

### Other
- Full audit trail of important actions
- Export reconciled data as CSV
- Proper validations and error handling throughout
- Clean, modern, responsive UI

## Out of Scope (for this version)
- Real OCR / Image processing (only UI placeholder)
- Multi-company support
- Email notifications
- Advanced rule engine
- Real bank feed integrations

## Tech Stack (Strict)
- MongoDB + Mongoose
- Node.js + Express.js
- React.js (Vite)
- JWT + bcrypt
- Multer + csv-parser (or papaparse)
- Tailwind CSS
- TanStack Table (recommended)
- Recharts (for charts)
- Axios
- React Router
- React Hot Toast (or similar)

## Success Criteria
- Fully functional end-to-end flows
- Clean project structure
- Proper error handling and validations
- Good README
- User can clearly understand and explain every part of the code