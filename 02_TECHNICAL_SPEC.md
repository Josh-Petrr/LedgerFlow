# LedgerFlow – Technical Specification

## Folder Structure
ledgerflow/

├── backend/

│   ├── config/

│   │   └── db.js

│   ├── controllers/

│   │   ├── authController.js

│   │   ├── companyController.js

│   │   ├── uploadController.js

│   │   ├── matchController.js

│   │   ├── exceptionController.js

│   │   └── dashboardController.js

│   ├── middleware/

│   │   ├── authMiddleware.js

│   │   └── errorMiddleware.js

│   ├── models/

│   │   ├── User.js

│   │   ├── Company.js

│   │   ├── Transaction.js

│   │   ├── Invoice.js

│   │   ├── Match.js

│   │   └── ActivityLog.js

│   ├── routes/

│   │   ├── authRoutes.js

│   │   ├── companyRoutes.js

│   │   ├── uploadRoutes.js

│   │   ├── matchRoutes.js

│   │   ├── exceptionRoutes.js

│   │   └── dashboardRoutes.js

│   ├── utils/

│   │   ├── matchingEngine.js

│   │   └── csvParser.js

│   ├── .env

│   ├── server.js

│   └── package.json

├── frontend/

│   ├── src/

│   │   ├── components/

│   │   ├── pages/

│   │   ├── context/

│   │   ├── services/

│   │   ├── App.jsx

│   │   └── main.jsx

│   └── package.json

├── README.md

└── .gitignore


## MongoDB Schemas

### User
- name: String (required)
- email: String (required, unique)
- password: String (required, hashed)
- role: String (enum: ['admin', 'accountant'], default: 'accountant')
- company: ObjectId (ref: Company)
- timestamps

### Company
- name: String
- currency: String (default: 'USD')
- createdBy: ObjectId (ref: User)
- timestamps

### Transaction (Bank Statement)
- company: ObjectId
- date: Date
- description: String
- amount: Number
- reference: String
- type: String (credit/debit)
- status: String (enum: ['unmatched', 'matched', 'manually_matched', 'ignored'])
- matchId: ObjectId (ref: Match)
- uploadedBy: ObjectId
- rawData: Object
- timestamps

### Invoice (Internal)
- company: ObjectId
- date: Date
- description: String
- amount: Number
- reference: String
- invoiceNumber: String
- status: String (same as Transaction)
- matchId: ObjectId
- uploadedBy: ObjectId
- rawData: Object
- timestamps

### Match
- company: ObjectId
- transaction: ObjectId
- invoice: ObjectId
- confidence: String (High / Medium / Low)
- matchType: String (auto / manual)
- matchedBy: ObjectId
- notes: String
- timestamps

### ActivityLog
- company: ObjectId
- user: ObjectId
- action: String
- entityType: String
- entityId: ObjectId
- details: String
- timestamps

## Matching Logic (utils/matchingEngine.js)

Priority order:
1. Exact amount match
2. Date difference ≤ 3 days
3. Fuzzy string similarity on description + reference (use a simple algorithm or library like string-similarity)
4. Assign confidence:
   - High: amount exact + date ≤ 1 day + good text match
   - Medium: amount exact + date ≤ 3 days
   - Low: amount exact only or weak text match

Only create matches when confidence is Medium or High (or make it configurable).

## API Endpoints

### Auth
- POST /api/auth/register
- POST /api/auth/login
- GET  /api/auth/me

### Company
- GET  /api/company
- PUT  /api/company

### Upload
- POST /api/upload/bank-statement   (multipart, CSV)
- POST /api/upload/invoices         (multipart, CSV)

### Matching
- POST /api/match/run               (triggers matching engine)
- GET  /api/match/results

### Exceptions
- GET  /api/exceptions
- PUT  /api/exceptions/:id/resolve
- PUT  /api/exceptions/:id/ignore
- PUT  /api/exceptions/:id/manual-match
- POST /api/exceptions/:id/note

### Dashboard
- GET  /api/dashboard/stats
- GET  /api/dashboard/activity

All protected routes require JWT.