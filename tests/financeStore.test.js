import assert from "node:assert/strict";
import test from "node:test";
import { advanceRecurringDate } from "../src/recurring.js";
import { appDateToDb, dbDateToApp, readLegacyData, markLegacyHandled } from "../src/financeStore.js";

test("monthly reminders return to their anchor day after a short month", () => {
  const dates = ["2027-01-31"];
  for (let i = 0; i < 3; i += 1) {
    dates.push(advanceRecurringDate(dates.at(-1), "monthly", 31));
  }
  assert.deepEqual(dates, ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
});

test("reminders without a stored anchor fall back to their current day", () => {
  assert.equal(advanceRecurringDate("2026-11-15", "monthly"), "2026-12-15");
  assert.equal(advanceRecurringDate("2026-12-29", "weekly"), "2027-01-05");
});

test("yearly reminders on Feb 29 come back to Feb 29 in leap years", () => {
  const first = advanceRecurringDate("2028-02-29", "yearly", 29);
  assert.equal(first, "2029-02-28");
  let date = first;
  for (let i = 0; i < 3; i += 1) date = advanceRecurringDate(date, "yearly", 29);
  assert.equal(date, "2032-02-29");
});

test("database dates round-trip with the app's display format", () => {
  assert.equal(dbDateToApp("2026-11-01"), "Nov 1, 2026");
  assert.equal(appDateToDb("Nov 1, 2026"), "2026-11-01");
  assert.equal(appDateToDb("2026-12-31"), "2026-12-31");
  assert.throws(() => appDateToDb("not a date"));
});

test("legacy browser data is read once, cleaned, and can be marked handled", () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const email = "jamie@example.com";
  store.set(
    `transactions_${email}`,
    JSON.stringify([
      { id: 1, text: "Coffee", amount: 3.5, type: "expense", category: "Food", date: "Nov 2, 2026" },
      { id: 2, text: "", amount: 10, type: "expense", date: "Nov 2, 2026" },
      { id: 3, text: "Broken", amount: -1, type: "income", date: "Nov 2, 2026" },
    ])
  );
  store.set(`budgets_${email}`, "not json");
  store.set(`savingsGoals_${email}`, JSON.stringify({ not: "an array" }));

  const legacy = readLegacyData(email);
  assert.equal(legacy.count, 1);
  assert.equal(legacy.transactions[0].text, "Coffee");
  assert.deepEqual(legacy.budgets, []);

  markLegacyHandled(email);
  assert.equal(readLegacyData(email), null);
  assert.equal(readLegacyData("nobody@example.com"), null);
  delete globalThis.localStorage;
});

test("fetchAllRows keeps reading pages until a short page arrives", async () => {
  const { fetchAllRows } = await import("../src/financeStore.js");
  const all = Array.from({ length: 2503 }, (_, index) => ({ id: index }));
  const ranges = [];
  const buildQuery = () => ({
    range: async (from, to) => {
      ranges.push([from, to]);
      return { data: all.slice(from, to + 1), error: null };
    },
  });
  const rows = await fetchAllRows(buildQuery, 1000);
  assert.equal(rows.length, 2503);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [2000, 2999]]);

  const failing = () => ({ range: async () => ({ data: null, error: { message: "boom" } }) });
  await assert.rejects(fetchAllRows(failing), /boom/);
});
