# Velto improvement plan

Based on a code review plus a short survey of popular budgeting apps (YNAB, Monarch, Copilot, Spendee, Wallet). Builds on the Supabase migration (PR #1).

## In this round

| # | Improvement | Why | Effort |
|---|---|---|---|
| 1 | **Load all rows** | Supabase returns max 1000 rows per request; after big imports, totals and lists were silently incomplete | S |
| 2 | **Password reset** | No way to recover an account; "Forgot password?" → email link → set new password | S |
| 3 | **Restore from JSON backup** | Backups could be downloaded but never restored; restore merges and skips duplicates | S–M |
| 4 | **Date on quick-add + in-app confirmations** | Back-dating needed add-then-edit; native `window.confirm` dialogs block the page and look unpolished | S–M |
| 5 | **Better Analytics** | Period picker, 12-month income vs expense chart, savings rate, category changes vs the previous period, top payees | M |
| 6 | **CI** | GitHub Actions runs lint, tests and build on every PR | S |
| 7 | **Route code splitting** | The landing page downloaded the whole dashboard and import code | S |
| 8 | **Security headers** | CSP, nosniff, referrer policy and frame blocking on Render | S |
| 9 | **Input length limits** | Text fields were unbounded in the UI and database | S |

## Later (not in this round)

- Custom categories (+ import auto-categorisation rules)
- Store dates as ISO in UI state; dedupe date helpers into `src/dates.js`
- Split `Dashboard.jsx` into hooks/components; memoise summary maths
- Account deletion (GDPR) via a `security definer` SQL function
- Accessibility pass (focus rings, chart text alternatives, touch targets)
- Transaction list paging, light theme
- Currency conversion: deliberately out of scope; currencies stay separate
