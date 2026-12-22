# LedgerFlow

A lightweight transaction reconciliation platform built with the MERN stack.

## Problem
Finance teams in growing companies waste hours every month manually matching bank statements with invoices in Excel. LedgerFlow automates the matching process and provides a clean exception management workflow.

## Features
- User authentication with JWT and role-based access (Admin / Accountant)
- Upload bank statements and invoice/payment CSVs
- Intelligent auto-matching engine with confidence scores
- Exception management workflow
- Real-time dashboard with key metrics
- Full activity audit log
- Export functionality
- Clean and responsive UI

## Tech Stack
- **Frontend:** React.js (Vite), Tailwind CSS, TanStack Table, Recharts, Axios
- **Backend:** Node.js, Express.js
- **Database:** MongoDB + Mongoose
- **Auth:** JWT + bcrypt
- **Other:** Multer, csv-parser

## Application Architecture
(Briefly describe the folder structure and main data flow here)

## Setup Instructions

### Backend
```bash
cd backend
npm install
# Create .env file with MONGO_URI, JWT_SECRET, PORT
npm run dev

### Frontend
cd frontend
npm install
npm run dev