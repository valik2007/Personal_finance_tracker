// Data access for Velto. The UI keeps its existing record shapes (e.g. dates as "Nov 1, 2026");
// this module maps them to and from the Supabase tables defined in supabase/schema.sql.
import { supabase } from "./lib/supabase.js";
import { getTransactionCurrency } from "./currency.js";
import { parseTransactionDate } from "./financeMetrics.js";
import { getTransactionFingerprint } from "./statementImport.js";

const displayDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function pad(value) {
  return String(value).padStart(2, "0");
}

export function dbDateToApp(value) {
  const [year, month, day] = String(value).split("-").map(Number);
  return displayDate.format(new Date(year, month - 1, day));
}

export function appDateToDb(value) {
  const date = parseTransactionDate(value);
  if (!date) throw new Error(`Invalid date: ${value}`);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function unwrap({ data, error }) {
  if (error) throw new Error(error.message || "Database request failed.");
  return data;
}

/**
 * Supabase's API returns at most 1000 rows per request, so read in pages until a short page
 * comes back. `buildQuery` must return a fresh, consistently ordered query each time.
 */
export async function fetchAllRows(buildQuery, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const page = unwrap(await buildQuery().range(from, from + pageSize - 1));
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

const transactionsQuery = (db) => () =>
  db
    .from("transactions")
    .select("*")
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id");

function requireClient() {
  if (!supabase) throw new Error("The database is not configured.");
  return supabase;
}

// --- Row mappers -------------------------------------------------------------

const fromTransactionRow = (row) => ({
  id: row.id,
  text: row.text,
  amount: Number(row.amount),
  type: row.type,
  category: row.category,
  currency: row.currency,
  date: dbDateToApp(row.date),
});

// Matches the length checks in supabase/schema.sql; long statement descriptions are shortened.
const clip = (value, max) => String(value).trim().slice(0, max);

const toTransactionRow = (transaction) => ({
  text: clip(transaction.text, 200),
  amount: Number(transaction.amount),
  type: transaction.type,
  category: clip(transaction.category || "Other", 50),
  currency: getTransactionCurrency(transaction),
  date: appDateToDb(transaction.date),
});

const fromBudgetRow = (row) => ({
  id: row.id,
  category: row.category,
  currency: row.currency,
  limit: Number(row.limit_amount),
});

const fromGoalRow = (row) => ({
  id: row.id,
  name: row.name,
  target: Number(row.target),
  saved: Number(row.saved),
  currency: row.currency,
});

const toGoalRow = (goal) => ({
  name: clip(goal.name, 80),
  target: Number(goal.target),
  saved: Number(goal.saved) || 0,
  currency: getTransactionCurrency(goal),
});

const fromRecurringRow = (row) => ({
  id: row.id,
  description: row.description,
  amount: Number(row.amount),
  type: row.type,
  category: row.category,
  currency: row.currency,
  frequency: row.frequency,
  nextDate: row.next_date,
  anchorDay: row.anchor_day,
});

const toRecurringRow = (payment) => ({
  description: clip(payment.description, 200),
  amount: Number(payment.amount),
  type: payment.type,
  category: clip(payment.category || "Other", 50),
  currency: getTransactionCurrency(payment),
  frequency: payment.frequency,
  next_date: payment.nextDate,
  anchor_day: payment.anchorDay ?? Number(String(payment.nextDate).slice(8, 10)),
});

// --- Loading -----------------------------------------------------------------

export async function loadFinanceData() {
  const db = requireClient();
  const [transactions, budgets, goals, recurring] = await Promise.all([
    fetchAllRows(transactionsQuery(db)),
    db.from("budgets").select("*").order("created_at"),
    db.from("savings_goals").select("*").order("created_at", { ascending: false }),
    db.from("recurring_payments").select("*").order("created_at", { ascending: false }),
  ]);
  return {
    transactions: transactions.map(fromTransactionRow),
    budgets: unwrap(budgets).map(fromBudgetRow),
    savingsGoals: unwrap(goals).map(fromGoalRow),
    recurringPayments: unwrap(recurring).map(fromRecurringRow),
  };
}

export async function loadTransactions() {
  const rows = await fetchAllRows(transactionsQuery(requireClient()));
  return rows.map(fromTransactionRow);
}

// --- Transactions ------------------------------------------------------------

export async function addTransactions(transactions) {
  const db = requireClient();
  const rows = [];
  // Insert in batches so large statement imports stay well inside request/response limits.
  for (let index = 0; index < transactions.length; index += 500) {
    const batch = transactions.slice(index, index + 500).map(toTransactionRow);
    rows.push(...unwrap(await db.from("transactions").insert(batch).select()));
  }
  return rows.map(fromTransactionRow);
}

export async function updateTransaction(id, transaction) {
  const row = unwrap(
    await requireClient()
      .from("transactions")
      .update(toTransactionRow(transaction))
      .eq("id", id)
      .select()
      .single()
  );
  return fromTransactionRow(row);
}

export async function deleteTransaction(id) {
  unwrap(await requireClient().from("transactions").delete().eq("id", id));
}

// --- Budgets -----------------------------------------------------------------

export async function saveBudget(userId, { category, currency, limit }) {
  const row = unwrap(
    await requireClient()
      .from("budgets")
      .upsert(
        {
          user_id: userId,
          category,
          currency: getTransactionCurrency({ currency }),
          limit_amount: Number(limit),
        },
        { onConflict: "user_id,category,currency" }
      )
      .select()
      .single()
  );
  return fromBudgetRow(row);
}

export async function deleteBudget(id) {
  unwrap(await requireClient().from("budgets").delete().eq("id", id));
}

// --- Savings goals -----------------------------------------------------------

export async function addSavingsGoal(goal) {
  const row = unwrap(
    await requireClient().from("savings_goals").insert(toGoalRow(goal)).select().single()
  );
  return fromGoalRow(row);
}

export async function updateSavingsGoal(id, goal) {
  const row = unwrap(
    await requireClient()
      .from("savings_goals")
      .update(toGoalRow(goal))
      .eq("id", id)
      .select()
      .single()
  );
  return fromGoalRow(row);
}

export async function deleteSavingsGoal(id) {
  unwrap(await requireClient().from("savings_goals").delete().eq("id", id));
}

// --- Recurring payments ------------------------------------------------------

export async function addRecurringPayment(payment) {
  const row = unwrap(
    await requireClient()
      .from("recurring_payments")
      .insert(toRecurringRow(payment))
      .select()
      .single()
  );
  return fromRecurringRow(row);
}

export async function updateRecurringPayment(id, payment) {
  const row = unwrap(
    await requireClient()
      .from("recurring_payments")
      .update(toRecurringRow(payment))
      .eq("id", id)
      .select()
      .single()
  );
  return fromRecurringRow(row);
}

export async function deleteRecurringPayment(id) {
  unwrap(await requireClient().from("recurring_payments").delete().eq("id", id));
}

// --- One-time import of data saved in this browser before the database existed ---

const LEGACY_KEYS = {
  transactions: (email) => `transactions_${email}`,
  budgets: (email) => `budgets_${email}`,
  savingsGoals: (email) => `savingsGoals_${email}`,
  recurringPayments: (email) => `recurringPayments_${email}`,
};
const legacyHandledKey = (email) => `velto.legacyImportHandled_${email}`;

function readLegacyArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

const isPositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;
const isType = (value) => value === "income" || value === "expense";
const isDateOnly = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Boolean(parseTransactionDate(value));

function cleanLegacyData(raw) {
  return {
    transactions: raw.transactions.filter(
      (item) =>
        item &&
        typeof item.text === "string" &&
        item.text.trim() &&
        isPositive(item.amount) &&
        isType(item.type) &&
        parseTransactionDate(item.date)
    ),
    budgets: raw.budgets.filter(
      (item) => item && typeof item.category === "string" && isPositive(item.limit)
    ),
    savingsGoals: raw.savingsGoals.filter(
      (item) =>
        item &&
        typeof item.name === "string" &&
        item.name.trim() &&
        isPositive(item.target) &&
        Number(item.saved) >= 0
    ),
    recurringPayments: raw.recurringPayments.filter(
      (item) =>
        item &&
        typeof item.description === "string" &&
        item.description.trim() &&
        isPositive(item.amount) &&
        isType(item.type) &&
        ["weekly", "monthly", "yearly"].includes(item.frequency) &&
        isDateOnly(item.nextDate)
    ),
  };
}

/** Returns old localStorage records for this email, or null if none / already handled. */
export function readLegacyData(email) {
  if (!email) return null;
  try {
    if (localStorage.getItem(legacyHandledKey(email))) return null;
  } catch {
    return null;
  }
  const data = cleanLegacyData(
    Object.fromEntries(
      Object.entries(LEGACY_KEYS).map(([name, key]) => [name, readLegacyArray(key(email))])
    )
  );
  const count = Object.values(data).reduce((total, list) => total + list.length, 0);
  return count ? { ...data, count } : null;
}

export function markLegacyHandled(email) {
  try {
    localStorage.setItem(legacyHandledKey(email), new Date().toISOString());
  } catch {
    // Storage unavailable: the prompt may show again next time, which is harmless.
  }
}

/**
 * Uploads records (from old browser storage or a JSON backup), skipping ones that already
 * exist in the account.
 */
export async function importRecords(userId, legacy, current) {
  const seen = new Set(current.transactions.map(getTransactionFingerprint));
  const transactions = legacy.transactions.filter((item) => {
    const normalized = { ...item, date: dbDateToApp(appDateToDb(item.date)) };
    const fingerprint = getTransactionFingerprint(normalized);
    if (seen.has(fingerprint)) return false;
    seen.add(fingerprint);
    return true;
  });

  const budgetKey = (item) => `${getTransactionCurrency(item)}::${item.category}`;
  const existingBudgets = new Set(current.budgets.map(budgetKey));
  const budgets = legacy.budgets.filter((item) => !existingBudgets.has(budgetKey(item)));

  const goalKey = (item) => `${getTransactionCurrency(item)}::${item.name.trim().toLowerCase()}`;
  const existingGoals = new Set(current.savingsGoals.map(goalKey));
  const savingsGoals = legacy.savingsGoals.filter((item) => !existingGoals.has(goalKey(item)));

  const recurringKey = (item) =>
    [item.description.trim().toLowerCase(), Number(item.amount), item.frequency].join("::");
  const existingRecurring = new Set(current.recurringPayments.map(recurringKey));
  const recurringPayments = legacy.recurringPayments.filter(
    (item) => !existingRecurring.has(recurringKey(item))
  );

  const db = requireClient();
  const added = await addTransactions(transactions);
  const addedBudgets = [];
  for (const budget of budgets) addedBudgets.push(await saveBudget(userId, budget));
  const addedGoals = savingsGoals.length
    ? unwrap(await db.from("savings_goals").insert(savingsGoals.map(toGoalRow)).select()).map(
        fromGoalRow
      )
    : [];
  const addedRecurring = recurringPayments.length
    ? unwrap(
        await db.from("recurring_payments").insert(recurringPayments.map(toRecurringRow)).select()
      ).map(fromRecurringRow)
    : [];

  return {
    transactions: added,
    budgets: addedBudgets,
    savingsGoals: addedGoals,
    recurringPayments: addedRecurring,
  };
}
