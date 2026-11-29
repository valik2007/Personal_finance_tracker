# Velto – Personal Finance Tracker

Velto is a responsive web application designed to help users manage their personal finances, track expenses and income, and monitor their financial activity.

## Features

- User registration and login
- Add, edit and delete transactions
- Category and currency filters
- Monthly income and expense summaries
- Spending analytics and charts
- Monthly budgets
- Savings goals
- Recurring-payment reminders
- CSV and supported PDF statement imports
- JSON backup and CSV export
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
- LocalStorage
- GitHub
- Render

## Data Storage and Backups

Records are stored in browser `localStorage` under the signed-in user's account. Data persists between browser sessions but is not synchronized across devices.

Users can download a JSON backup containing transactions, budgets, goals and reminders, or export their transactions as a CSV file.

Statement files are processed directly in the browser. Unsupported PDF layouts are rejected to prevent incorrect transaction imports.

## Installation and Development

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Create a production build:

```bash
npm run build
```

Check code quality:

```bash
npm run lint
```

## Live Application

[Open Velto](https://personal-finance-tracker-9ncf.onrender.com/)

## Team Members

Valentyn Probnyak 
Dmytro Lohachov
Abdolmoguith Benzineb

---

Developed as part of the Web Application Programming course at the Romanian-American University.

