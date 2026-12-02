import assert from "node:assert/strict";
import test from "node:test";
import {
  filterByPeriod,
  getCashFlowSeries,
  getCategoryChanges,
  getMonthComparison,
  getMonthlySeries,
  getMonthlyTotals,
  getMonthSpan,
  getMostUsedCurrency,
  getNiceAxisMax,
  getPercentChange,
  getPeriodRange,
  getPeriodSummary,
  getSavingsRate,
  getSpendingByCategory,
  getTopPayees,
} from "../src/financeMetrics.js";

const now = new Date(2026, 10, 20, 12);
const transactions = [
  { date: "2026-10-02", type: "income", amount: 500, currency: "USD" },
  { date: "2026-10-04", type: "expense", amount: 400, category: "Food", currency: "USD" },
  { date: "2026-11-03", type: "income", amount: 1000, currency: "USD" },
  { date: "2026-11-05", type: "expense", amount: 300, category: "Food", currency: "USD" },
  { date: "2026-11-06", type: "expense", amount: 50, category: "Housing", currency: "USD" },
  { date: "2026-11-07", type: "income", amount: 700, currency: "RON" },
  { date: "2026-11-22", type: "income", amount: 2000, currency: "USD" },
  { date: "2026-11-25", type: "expense", amount: 800, category: "Housing", currency: "USD" },
];

test("monthly totals and cash flow use the selected currency and month", () => {
  assert.deepEqual(getMonthlyTotals(transactions, now, "USD", now), {
    income: 1000,
    expenses: 350,
  });

  const series = getCashFlowSeries(transactions, now, "USD");
  assert.deepEqual(series.slice(-2), [
    { label: "Oct", income: 500, expenses: 400 },
    { label: "Nov", income: 1000, expenses: 350 },
  ]);
});

test("month comparison uses prior month values and excludes future transactions", () => {
  const comparison = getMonthComparison(transactions, "USD", now);
  assert.deepEqual(comparison.current, { income: 1000, expenses: 350 });
  assert.deepEqual(comparison.previous, { income: 500, expenses: 400 });
  assert.deepEqual(comparison.balance, { current: 750, previous: 100 });
  assert.equal(getPercentChange(comparison.current.income, comparison.previous.income), 100);
  assert.equal(getPercentChange(comparison.current.expenses, comparison.previous.expenses), -12.5);
  assert.equal(getPercentChange(100, 0), null);
});

test("spending breakdown groups actual expenses by category", () => {
  assert.deepEqual(getSpendingByCategory(transactions, now, "USD", "expense", now), {
    Food: 300,
    Housing: 50,
  });
});

test("splitByPosted keeps today's transactions and separates future-dated ones", async () => {
  const { splitByPosted } = await import("../src/financeMetrics.js");
  const today = new Date(2026, 11, 1, 9, 30);
  const { posted, future } = splitByPosted(
    [
      { date: "Dec 1, 2026", amount: 10 },
      { date: "2026-11-30", amount: 20 },
      { date: "Dec 2, 2026", amount: 30 },
      { date: "2027-01-15", amount: 40 },
    ],
    today
  );
  assert.deepEqual(posted.map((t) => t.amount), [10, 20]);
  assert.deepEqual(future.map((t) => t.amount), [30, 40]);
});

const ymd = (date) =>
  date
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`
    : null;

test("getPeriodRange aligns to calendar months and ends today", () => {
  const today = new Date(2026, 2, 31, 15); // Mar 31

  const month = getPeriodRange("month", today);
  assert.equal(ymd(month.start), "2026-03-01");
  assert.equal(ymd(month.end), "2026-03-31");
  assert.equal(month.end.getHours(), 23);
  assert.equal(ymd(month.previous.start), "2026-02-01");
  assert.equal(ymd(month.previous.end), "2026-02-28");

  const quarter = getPeriodRange("3m", today);
  assert.equal(ymd(quarter.start), "2026-01-01");
  assert.equal(ymd(quarter.previous.start), "2025-10-01");
  assert.equal(ymd(quarter.previous.end), "2025-12-31");

  const year = getPeriodRange("12m", today);
  assert.equal(ymd(year.start), "2025-04-01");
  assert.equal(ymd(year.previous.start), "2024-04-01");
  assert.equal(ymd(year.previous.end), "2025-03-31");

  const all = getPeriodRange("all", today);
  assert.equal(all.start, null);
  assert.equal(all.previous, null);
  assert.equal(ymd(all.end), "2026-03-31");

  assert.equal(getPeriodRange("bogus", today).period, "month");
});

test("getPeriodRange rolls back across January", () => {
  const today = new Date(2027, 0, 1, 8); // Jan 1, 2027

  const month = getPeriodRange("month", today);
  assert.equal(ymd(month.start), "2027-01-01");
  assert.equal(ymd(month.previous.start), "2026-12-01");
  assert.equal(ymd(month.previous.end), "2026-12-31");

  const quarter = getPeriodRange("3m", new Date(2027, 1, 15)); // Feb 15, 2027
  assert.equal(ymd(quarter.start), "2026-12-01");
  assert.equal(ymd(quarter.previous.start), "2026-09-01");
  assert.equal(ymd(quarter.previous.end), "2026-11-30");
});

test("filterByPeriod includes boundary days and excludes future rows", () => {
  const today = new Date(2026, 11, 1, 9); // Dec 1
  const rows = [
    { id: 1, date: "Nov 30, 2026" },
    { id: 2, date: "Dec 1, 2026" },
    { id: 3, date: "Dec 2, 2026" },
    { id: 4, date: "2026-10-01" },
    { id: 5, date: "2026-09-30" },
    { id: 6, date: "not a date" },
  ];
  const ids = (range) => filterByPeriod(rows, range).map((row) => row.id);

  assert.deepEqual(ids(getPeriodRange("month", today)), [2]);
  assert.deepEqual(ids(getPeriodRange("month", today).previous), [1]);
  assert.deepEqual(ids(getPeriodRange("3m", today)), [1, 2, 4]);
  assert.deepEqual(ids(getPeriodRange("all", today)), [1, 2, 4, 5, 6]);
});

test("getPeriodSummary compares with the previous period per currency", () => {
  const today = new Date(2026, 10, 20, 12);
  const range = getPeriodRange("month", today);
  const summary = getPeriodSummary(transactions, "USD", range);

  // Nov 22 and Nov 25 are future-dated relative to Nov 20 and excluded.
  assert.equal(summary.income, 1000);
  assert.equal(summary.expenses, 350);
  assert.equal(summary.net, 650);
  assert.equal(summary.savingsRate, 65);
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.previous, { income: 500, expenses: 400, net: 100, count: 2 });
  assert.deepEqual(summary.change, { income: 100, expenses: -12.5 });

  const ron = getPeriodSummary(transactions, "RON", range);
  assert.equal(ron.income, 700);
  assert.equal(ron.change.income, null); // no previous RON income

  const all = getPeriodSummary(transactions, "USD", getPeriodRange("all", today));
  assert.equal(all.income, 1500);
  assert.equal(all.previous, null);
  assert.equal(all.change, null);
});

test("savings rate is null with zero income and can be negative", () => {
  assert.equal(getSavingsRate(0, 100), null);
  assert.equal(getSavingsRate(0, 0), null);
  assert.equal(getSavingsRate(200, 300), -50);

  const summary = getPeriodSummary(
    [{ date: "2026-11-02", type: "expense", amount: 40, currency: "EUR" }],
    "EUR",
    getPeriodRange("month", new Date(2026, 10, 20))
  );
  assert.equal(summary.savingsRate, null);
  assert.equal(summary.net, -40);
  assert.deepEqual(summary.change, { income: null, expenses: null });
});

test("getCategoryChanges sorts by amount with shares and change vs previous", () => {
  const today = new Date(2026, 10, 30, 12);
  const rows = [
    ...transactions,
    { date: "2026-10-10", type: "expense", amount: 100, category: "Housing", currency: "USD" },
    { date: "2026-11-10", type: "expense", amount: 50, category: "Housing", currency: "EUR" },
  ];
  assert.deepEqual(getCategoryChanges(rows, "USD", getPeriodRange("month", today)), [
    { category: "Housing", amount: 850, share: (850 / 1150) * 100, previous: 100, change: 750 },
    { category: "Food", amount: 300, share: (300 / 1150) * 100, previous: 400, change: -100 },
  ]);
  const allTime = getCategoryChanges(rows, "USD", getPeriodRange("all", today));
  assert.deepEqual(
    allTime.map(({ category, amount, previous, change }) => [category, amount, previous, change]),
    [
      ["Housing", 950, null, null],
      ["Food", 700, null, null],
    ]
  );
  assert.deepEqual(getCategoryChanges([], "USD", getPeriodRange("month", today)), []);
});

test("getTopPayees groups normalised descriptions and keeps the common spelling", () => {
  const today = new Date(2026, 10, 30);
  const range = getPeriodRange("month", today);
  const expense = (text, amount, extra = {}) => ({
    text,
    amount,
    type: "expense",
    date: "Nov 5, 2026",
    currency: "USD",
    ...extra,
  });
  const rows = [
    expense("STARBUCKS", 4),
    expense("Starbucks ", 5),
    expense("  starbucks", 6),
    expense("Starbucks", 7),
    expense("Rent", 900),
    expense("Groceries", 20),
    expense("Gym", 30),
    expense("Taxi", 8),
    expense("Books", 12),
    expense("Rent", 500, { currency: "EUR" }),
    expense("Old", 999, { date: "Oct 5, 2026" }),
    { text: "Salary", amount: 5000, type: "income", date: "Nov 1, 2026", currency: "USD" },
  ];
  assert.deepEqual(getTopPayees(rows, "USD", range), [
    { key: "rent", name: "Rent", amount: 900, count: 1 },
    { key: "gym", name: "Gym", amount: 30, count: 1 },
    { key: "starbucks", name: "Starbucks", amount: 22, count: 4 },
    { key: "groceries", name: "Groceries", amount: 20, count: 1 },
    { key: "books", name: "Books", amount: 12, count: 1 },
  ]);
  assert.equal(getTopPayees(rows, "USD", range, 10).length, 6);
  assert.deepEqual(getTopPayees(rows, "RON", range), []);
  assert.equal(getTopPayees([expense("   ", 3)], "USD", range)[0].name, "No description");
});

test("currency, month span, monthly series and axis helpers", () => {
  assert.equal(getMostUsedCurrency(transactions, "EUR"), "USD");
  assert.equal(getMostUsedCurrency([{ currency: "RON" }, { currency: "EUR" }], "USD"), "EUR");
  assert.equal(getMostUsedCurrency([], "USD"), "USD");

  const today = new Date(2026, 10, 20);
  assert.equal(getMonthSpan(transactions, today), 2);
  assert.equal(getMonthSpan([{ date: "2025-12-31" }, { date: "2027-05-01" }], today), 12);
  assert.equal(getMonthSpan([], today), 0);

  const series = getMonthlySeries(transactions, new Date(2027, 0, 10), "USD", 3);
  assert.deepEqual(
    series.map(({ key, label, year, income, expenses }) => [key, label, year, income, expenses]),
    [
      ["2026-11", "Nov", 2026, 3000, 1150],
      ["2026-12", "Dec", 2026, 0, 0],
      ["2027-01", "Jan", 2027, 0, 0],
    ]
  );

  assert.equal(getNiceAxisMax(0), 0);
  assert.equal(getNiceAxisMax(1000), 1000);
  assert.equal(getNiceAxisMax(1150), 2000);
  assert.equal(getNiceAxisMax(2100), 2500);
  assert.equal(getNiceAxisMax(42), 50);
});
