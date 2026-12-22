# LedgerFlow – Complete Build Guide for AI Agent

Follow these steps strictly in order. Do not skip ahead.

## Phase 1: Project Setup

1. Create root folder `ledgerflow`
2. Create `backend` and `frontend` folders
3. Initialize backend:
   - npm init -y
   - Install: express mongoose dotenv cors bcryptjs jsonwebtoken multer csv-parser express-validator morgan
4. Initialize frontend with Vite + React:
   - npm create vite@latest frontend -- --template react
   - Install: react-router-dom axios react-hot-toast recharts @tanstack/react-table
   - Install Tailwind CSS and configure it
5. Create MongoDB Atlas cluster and get connection string
6. Create `.env` in backend with:
   - PORT=5000
   - MONGO_URI=...
   - JWT_SECRET=...
   - NODE_ENV=development

## Phase 2: Backend Foundation

1. Create `config/db.js` and connect to MongoDB
2. Create all Mongoose models (User, Company, Transaction, Invoice, Match, ActivityLog)
3. Create basic `server.js` with express, cors, morgan, json middleware
4. Create auth routes + controller (register, login, getMe)
5. Create auth middleware (protect + authorize roles)
6. Test auth thoroughly with Postman or Thunder Client

## Phase 3: Upload & Data Layer

1. Create upload routes using Multer (memory or disk storage)
2. Create CSV parsing utility
3. Save parsed rows into Transaction and Invoice collections
4. Add proper validation (required columns, amount must be number, etc.)
5. Create activity log entries on successful upload

## Phase 4: Matching Engine

1. Implement `utils/matchingEngine.js`
2. Create endpoint POST /api/match/run
3. When run:
   - Find all unmatched Transactions and Invoices for the company
   - Apply matching logic
   - Create Match documents
   - Update status on both sides
   - Log the action
4. Return summary (matched count, unmatched count)

## Phase 5: Exceptions & Dashboard APIs

1. Build exception listing with filters
2. Implement resolve / ignore / manual-match / add-note endpoints
3. Build dashboard stats aggregation
4. Build recent activity endpoint

## Phase 6: Frontend

1. Set up React Router + AuthContext
2. Create Login and Register pages
3. Create protected layout with sidebar/navbar
4. Build these pages in order:
   - Dashboard
   - Upload page (two upload zones + Coming Soon button)
   - Exceptions page (table + actions)
   - Company settings (simple)
5. Connect all pages to real APIs
6. Add loading states, error toasts, empty states
7. Make UI clean and professional with Tailwind

## Phase 7: Final Polish

1. Add export CSV functionality
2. Ensure all error cases are handled gracefully
3. Add basic input validation on both frontend and backend
4. Write clear comments only where logic is non-obvious
5. Test complete user journeys

## Important Rules for the Agent
- Always use async/await
- Always handle errors with try/catch and proper status codes
- Never leave console.logs in final code
- Keep functions small and focused
- Use consistent naming conventions
- Protect all routes except auth
- Make sure the matching engine is deterministic and explainable