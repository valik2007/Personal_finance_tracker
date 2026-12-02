import assert from "node:assert/strict";
import test from "node:test";
import { parseFinanceBackup, transactionsToCsv } from "../src/financeBackup.js";

const validBackup = () => ({
  schemaVersion: 1,
  exportedAt: "2026-12-01T10:00:00.000Z",
  transactions: [
    { id: "a1", text: "Coffee", amount: 3.5, type: "expense", category: "Food", currency: "USD", date: "Dec 1, 2026" },
  ],
  budgets: [{ id: "b1", category: "Food", currency: "USD", limit: 200 }],
  savingsGoals: [{ id: "g1", name: "Laptop", target: 1000, saved: 250, currency: "USD" }],
  recurringPayments: [
    {
      id: "r1",
      description: "Rent",
      amount: 800,
      type: "expense",
      category: "Housing",
      currency: "USD",
      frequency: "monthly",
      nextDate: "2026-12-30",
      anchorDay: 30,
    },
  ],
});

test("a backup exported by the app parses back unchanged", () => {
  const backup = validBackup();
  assert.deepEqual(parseFinanceBackup(backup), {
    transactions: backup.transactions,
    budgets: backup.budgets,
    savingsGoals: backup.savingsGoals,
    recurringPayments: backup.recurringPayments,
  });
});

test("unsupported or invalid backups are rejected with a readable message", () => {
  assert.throws(() => parseFinanceBackup(null), /not supported/);
  assert.throws(() => parseFinanceBackup({ ...validBackup(), schemaVersion: 2 }), /not supported/);

  const badAmount = validBackup();
  badAmount.transactions[0].amount = -5;
  assert.throws(() => parseFinanceBackup(badAmount), /invalid transaction/);

  const badDate = validBackup();
  badDate.transactions[0].date = "someday";
  assert.throws(() => parseFinanceBackup(badDate), /invalid transaction/);

  const badRecurring = validBackup();
  badRecurring.recurringPayments[0].nextDate = "2026-02-30";
  assert.throws(() => parseFinanceBackup(badRecurring), /invalid recurring payment/);

  const missingList = validBackup();
  delete missingList.budgets;
  assert.throws(() => parseFinanceBackup(missingList), /invalid budget/);
});

test("CSV export quotes cells and neutralises spreadsheet formulas", () => {
  const csv = transactionsToCsv([
    { date: "Dec 1, 2026", text: '=HYPERLINK("x")', type: "expense", category: "Other", currency: "EUR", amount: 5 },
  ]);
  const [header, row] = csv.replace(/^﻿/, "").split("\r\n");
  assert.equal(header, '"Date","Description","Type","Category","Currency","Amount"');
  assert.equal(row, `"Dec 1, 2026","'=HYPERLINK(""x"")","expense","Other","EUR","5"`);
});
