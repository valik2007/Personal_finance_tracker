import { getTransactionCurrency } from "./currency.js";

export function parseTransactionDate(value) {
  const text = String(value || "").trim();
  const isoDate = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    const [, year, month, day] = isoDate.map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
      ? date
      : null;
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime())
    ? null
    : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function getAmount(transaction) {
  const amount = Number(transaction.amount);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function getMonthlyTotals(transactions, month, currency, throughDate = null) {
  const cutoff = throughDate ? new Date(throughDate) : null;
  if (cutoff) cutoff.setHours(23, 59, 59, 999);

  return transactions.reduce(
    (totals, transaction) => {
      const date = parseTransactionDate(transaction.date);
      if (
        !date ||
        getTransactionCurrency(transaction) !== currency ||
        date.getFullYear() !== month.getFullYear() ||
        date.getMonth() !== month.getMonth() ||
        (cutoff && date > cutoff)
      ) {
        return totals;
      }

      if (transaction.type === "income") totals.income += getAmount(transaction);
      if (transaction.type === "expense") totals.expenses += getAmount(transaction);
      return totals;
    },
    { income: 0, expenses: 0 }
  );
}

export function getCashFlowSeries(transactions, now, currency, monthCount = 6) {
  return Array.from({ length: monthCount }, (_, index) => {
    const month = new Date(
      now.getFullYear(),
      now.getMonth() - monthCount + index + 1,
      1
    );
    const isCurrentMonth =
      month.getFullYear() === now.getFullYear() &&
      month.getMonth() === now.getMonth();
    return {
      label: month.toLocaleDateString("en-US", { month: "short" }),
      ...getMonthlyTotals(
        transactions,
        month,
        currency,
        isCurrentMonth ? now : null
      ),
    };
  });
}

export function getSpendingByCategory(
  transactions,
  month,
  currency,
  type = "expense",
  throughDate = null
) {
  const cutoff = throughDate ? new Date(throughDate) : null;
  if (cutoff) cutoff.setHours(23, 59, 59, 999);

  return transactions.reduce((totals, transaction) => {
    const date = parseTransactionDate(transaction.date);
    if (
      !date ||
      transaction.type !== type ||
      getTransactionCurrency(transaction) !== currency ||
      date.getFullYear() !== month.getFullYear() ||
      date.getMonth() !== month.getMonth() ||
      (cutoff && date > cutoff)
    ) {
      return totals;
    }

    const category = transaction.category || "Other";
    totals[category] = (totals[category] || 0) + getAmount(transaction);
    return totals;
  }, {});
}

/**
 * Splits transactions into those dated on or before `now`'s day ("posted") and future-dated
 * ones (e.g. imported or scheduled), so headline totals match the "vs last month" notes.
 */
export function splitByPosted(transactions, now) {
  const cutoff = new Date(now);
  cutoff.setHours(23, 59, 59, 999);
  const posted = [];
  const future = [];
  transactions.forEach((transaction) => {
    const date = parseTransactionDate(transaction.date);
    (date && date > cutoff ? future : posted).push(transaction);
  });
  return { posted, future };
}

export function getBalanceAtDate(transactions, throughDate, currency) {
  const cutoff = new Date(throughDate);
  cutoff.setHours(23, 59, 59, 999);

  return transactions.reduce((balance, transaction) => {
    const date = parseTransactionDate(transaction.date);
    if (
      !date ||
      date > cutoff ||
      getTransactionCurrency(transaction) !== currency
    ) {
      return balance;
    }

    if (transaction.type === "income") return balance + getAmount(transaction);
    if (transaction.type === "expense") return balance - getAmount(transaction);
    return balance;
  }, 0);
}

export function getMonthComparison(transactions, currency, now) {
  const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonthEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    0,
    23,
    59,
    59,
    999
  );

  return {
    current: getMonthlyTotals(transactions, currentMonth, currency, now),
    previous: getMonthlyTotals(transactions, previousMonth, currency),
    balance: {
      current: getBalanceAtDate(transactions, now, currency),
      previous: getBalanceAtDate(transactions, previousMonthEnd, currency),
    },
  };
}

export function getPercentChange(current, previous) {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/* ---------- Period analytics ---------- */

export const PERIOD_OPTIONS = [
  { value: "month", label: "This month", monthCount: 1 },
  { value: "3m", label: "Last 3 months", monthCount: 3 },
  { value: "12m", label: "Last 12 months", monthCount: 12 },
  { value: "all", label: "All time", monthCount: null },
];

function endOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

/**
 * Calendar-month aligned range ending at the end of `now`'s day (future-dated rows excluded).
 * `previous` is the same number of whole months immediately before `start` (null for "all").
 * Unknown period values fall back to "This month".
 */
export function getPeriodRange(period, now) {
  const option =
    PERIOD_OPTIONS.find((candidate) => candidate.value === period) || PERIOD_OPTIONS[0];
  const end = endOfDay(now);
  if (!option.monthCount) {
    return { period: option.value, label: option.label, start: null, end, monthCount: null, previous: null };
  }

  const start = new Date(now.getFullYear(), now.getMonth() - option.monthCount + 1, 1);
  const previousStart = new Date(start.getFullYear(), start.getMonth() - option.monthCount, 1);
  return {
    period: option.value,
    label: option.label,
    start,
    end,
    monthCount: option.monthCount,
    previous: { start: previousStart, end: new Date(start.getTime() - 1) },
  };
}

/**
 * Keeps transactions dated within `range` ({ start, end }, start may be null for "all time").
 * Rows with unparseable dates are only kept when the range is unbounded at the start,
 * matching splitByPosted, which counts them as posted.
 */
export function filterByPeriod(transactions, range) {
  if (!range) return [];
  return transactions.filter((transaction) => {
    const date = parseTransactionDate(transaction.date);
    if (!date) return !range.start;
    return (!range.start || date >= range.start) && date <= range.end;
  });
}

function totalsFor(transactions, currency) {
  return transactions.reduce(
    (totals, transaction) => {
      if (getTransactionCurrency(transaction) !== currency) return totals;
      totals.count += 1;
      if (transaction.type === "income") totals.income += getAmount(transaction);
      if (transaction.type === "expense") totals.expenses += getAmount(transaction);
      return totals;
    },
    { income: 0, expenses: 0, count: 0 }
  );
}

/** Savings rate as a percentage of income, or null when there is no income. */
export function getSavingsRate(income, expenses) {
  return income > 0 ? ((income - expenses) / income) * 100 : null;
}

/**
 * Income/expense/net/savings rate for one currency within `range`, plus the previous
 * period's totals and percent changes (getPercentChange semantics) when range.previous exists.
 */
export function getPeriodSummary(transactions, currency, range) {
  const current = totalsFor(filterByPeriod(transactions, range), currency);
  const summary = {
    income: current.income,
    expenses: current.expenses,
    net: current.income - current.expenses,
    savingsRate: getSavingsRate(current.income, current.expenses),
    count: current.count,
    previous: null,
    change: null,
  };
  if (!range?.previous) return summary;

  const previous = totalsFor(filterByPeriod(transactions, range.previous), currency);
  summary.previous = {
    income: previous.income,
    expenses: previous.expenses,
    net: previous.income - previous.expenses,
    count: previous.count,
  };
  summary.change = {
    income: getPercentChange(current.income, previous.income),
    expenses: getPercentChange(current.expenses, previous.expenses),
  };
  return summary;
}

function categoryTotals(transactions, currency, type) {
  return transactions.reduce((totals, transaction) => {
    if (transaction.type !== type || getTransactionCurrency(transaction) !== currency) {
      return totals;
    }
    const category = transaction.category || "Other";
    totals[category] = (totals[category] || 0) + getAmount(transaction);
    return totals;
  }, {});
}

/**
 * Category totals in `range` for one currency, sorted by amount (desc), with share of the
 * period total (%) and the change vs the previous period. `previous`/`change` are null when
 * the range has no previous period.
 */
export function getCategoryChanges(transactions, currency, range, type = "expense") {
  const current = categoryTotals(filterByPeriod(transactions, range), currency, type);
  const previous = range?.previous
    ? categoryTotals(filterByPeriod(transactions, range.previous), currency, type)
    : null;
  const total = Object.values(current).reduce((sum, amount) => sum + amount, 0);

  return Object.entries(current)
    .filter(([, amount]) => amount > 0)
    .map(([category, amount]) => {
      const previousAmount = previous ? previous[category] || 0 : null;
      return {
        category,
        amount,
        share: total > 0 ? (amount / total) * 100 : 0,
        previous: previousAmount,
        change: previous ? amount - previousAmount : null,
      };
    })
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

/** Normalised payee key: trimmed, whitespace collapsed, lowercase. */
export function getPayeeKey(text) {
  return String(text || "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Top payees/descriptions by expense amount in `range` for one currency. Rows are grouped by
 * getPayeeKey; the displayed name is the most common original (trimmed) spelling, ties going
 * to the spelling seen first.
 */
export function getTopPayees(transactions, currency, range, limit = 5) {
  const groups = new Map();
  filterByPeriod(transactions, range).forEach((transaction) => {
    if (transaction.type !== "expense" || getTransactionCurrency(transaction) !== currency) {
      return;
    }
    const key = getPayeeKey(transaction.text);
    const spelling = String(transaction.text || "").trim().replace(/\s+/g, " ");
    const group = groups.get(key) || { key, amount: 0, count: 0, spellings: new Map() };
    group.amount += getAmount(transaction);
    group.count += 1;
    group.spellings.set(spelling, (group.spellings.get(spelling) || 0) + 1);
    groups.set(key, group);
  });

  return [...groups.values()]
    .map(({ key, amount, count, spellings }) => {
      let name = "";
      let best = 0;
      spellings.forEach((uses, spelling) => {
        if (uses > best) {
          best = uses;
          name = spelling;
        }
      });
      return { key, name: name || "No description", amount, count };
    })
    .sort((a, b) => b.amount - a.amount || b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Currency with the most transactions (ties: alphabetical), or `fallback` when there are none. */
export function getMostUsedCurrency(transactions, fallback) {
  const counts = transactions.reduce((totals, transaction) => {
    const currency = getTransactionCurrency(transaction);
    totals[currency] = (totals[currency] || 0) + 1;
    return totals;
  }, {});
  const [first] = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return first ? first[0] : fallback;
}

/** Number of calendar months from the earliest dated transaction through `now` (inclusive). */
export function getMonthSpan(transactions, now) {
  const cutoff = endOfDay(now);
  let earliest = null;
  transactions.forEach((transaction) => {
    const date = parseTransactionDate(transaction.date);
    if (date && date <= cutoff && (!earliest || date < earliest)) earliest = date;
  });
  if (!earliest) return 0;
  return (
    (now.getFullYear() - earliest.getFullYear()) * 12 + now.getMonth() - earliest.getMonth() + 1
  );
}

/**
 * Monthly income/expense series like getCashFlowSeries, with extra fields per month:
 * `key` ("YYYY-MM"), `month` (first-of-month Date) and `year`.
 */
export function getMonthlySeries(transactions, now, currency, monthCount = 6) {
  return getCashFlowSeries(transactions, now, currency, monthCount).map((point, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - monthCount + index + 1, 1);
    return {
      ...point,
      key: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`,
      month,
      year: month.getFullYear(),
    };
  });
}

/** Rounds a chart maximum up to a "nice" axis value (1, 2, 2.5, 5 x 10^n); 0 for empty data. */
export function getNiceAxisMax(value) {
  if (!(value > 0)) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= value);
  return step * magnitude;
}
