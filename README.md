# Velto – Personal Finance Tracker

[![CI](https://github.com/valik2007/Personal_finance_tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/valik2007/Personal_finance_tracker/actions/workflows/ci.yml)

Velto is a responsive web application designed to help users manage their personal finances, track expenses and income, and monitor their financial activity.

## Features

- User registration, login and password reset
- Add, edit and delete transactions
- Category and currency filters
- Monthly income and expense summaries
- Analytics by period: income vs expenses chart, savings rate, category changes, top payees
- Monthly budgets
- Savings goals
- Recurring-payment reminders
- CSV and supported PDF statement imports
- JSON backup and restore, CSV export
- Responsive desktop and mobile interface

Recurring reminders never create transactions automatically. Recording a recurring payment requires user confirmation.

## Technologies Used

- HTML5
- CSS3
- JavaScript
- React
- React Router
- Tailwind CSS
- Vite
- Supabase (Postgres database + authentication)
- GitHub
- Render

## Data Storage and Backups

Accounts and records are stored in a [Supabase](https://supabase.com) Postgres database. Sign-up and sign-in use Supabase Auth (passwords are hashed by Supabase, never stored by the app), and row-level security ensures each user can only read and change their own rows. Data syncs across devices.

Users can download a JSON backup containing transactions, budgets, goals and reminders, or export their transactions as a CSV file.

Data saved in the browser by older versions of Velto is detected on first sign-in, and the user is offered a one-time upload to their account.

Statement files are processed directly in the browser; only the confirmed transactions are saved. Unsupported PDF layouts are rejected to prevent incorrect transaction imports.

## Installation and Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a free Supabase project, open **SQL Editor**, and run [`supabase/schema.sql`](supabase/schema.sql) (tables + row-level security; safe to re-run).

3. Copy `.env.example` to `.env.local` and fill in the project URL and publishable (or legacy anon) key from **Project Settings → API**.

4. Start the development server:

   ```bash
   npm run dev
   ```

Other commands:

```bash
npm run build   # production build
npm run lint    # code quality
npm test        # unit tests
```

### Deployment (Render)

`render.yaml` describes the static site, including the SPA rewrite that lets `/dashboard` and `/analytics` load on refresh. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the Render service's environment (they are baked in at build time), and add the site URL under Supabase **Authentication → URL Configuration** so confirmation emails link back to it.

## Live Application

[Open Velto](https://personal-finance-tracker-9ncf.onrender.com/)

## Team Members

Valentyn Probnyak 
Dmytro Lohachov
Abdolmoguith Benzineb

---

Developed as part of the Web Application Programming course at the Romanian-American University.

