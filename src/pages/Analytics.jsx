import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEFAULT_CURRENCY, formatCurrency, getTransactionCurrency } from "../currency.js";
import {
  PERIOD_OPTIONS,
  filterByPeriod,
  getCategoryChanges,
  getMonthSpan,
  getMonthlySeries,
  getMostUsedCurrency,
  getNiceAxisMax,
  getPeriodRange,
  getPeriodSummary,
  getTopPayees,
  parseTransactionDate,
  splitByPosted,
} from "../financeMetrics.js";
import { useAuth } from "../auth.jsx";
import { signOut } from "../lib/supabase.js";
import { loadTransactions } from "../financeStore.js";

const PAGE_SIZE = 50;
const MIN_CHART_MONTHS = 6;
const MAX_CHART_MONTHS = 24;
const PREVIOUS_PERIOD_LABEL = {
  month: "last month",
  "3m": "previous 3 months",
  "12m": "previous 12 months",
};
const cardClass = "rounded-2xl border border-gray-800/80 bg-[#121513] p-5";

function formatDay(date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatAxisValue(value, currency) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: currency === "USD" ? "symbol" : "code",
    notation: "compact",
    // Two digits so the half-way label reads "$1.25K", not a rounded "$1.3K".
    maximumFractionDigits: 2,
  }).format(value);
}

/** Percent-change badge text; `increaseIsGood` decides whether ▲ is green or red. */
function describePercentChange(change, current, increaseIsGood) {
  if (change === null) return { text: current > 0 ? "New" : "—", tone: "text-gray-400" };
  if (change === 0) return { text: "No change", tone: "text-gray-400" };
  const up = change > 0;
  return {
    text: `${up ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}%`,
    tone: up === increaseIsGood ? "text-emerald-400" : "text-red-400",
  };
}

function EmptyState({ children }) {
  return <p className="py-8 text-center text-xs text-gray-500">{children}</p>;
}

function SummaryCard({ label, value, valueClass, note }) {
  return (
    <article className={cardClass}>
      <p className="mb-2 text-xs text-gray-400">{label}</p>
      <p className={`text-xl font-bold ${valueClass}`}>{value}</p>
      <p className="mt-2 text-[11px] text-gray-500">{note}</p>
    </article>
  );
}

function ComparisonNote({ change, current, previous, increaseIsGood, currency, previousLabel }) {
  if (!previousLabel) return "All-time total";
  const { text, tone } = describePercentChange(change, current, increaseIsGood);
  return (
    <>
      <span className={tone}>{text}</span> vs {previousLabel} ({formatCurrency(previous, currency)})
    </>
  );
}

function CashFlowChart({ series, currency, periodStart }) {
  const maxValue = Math.max(0, ...series.flatMap((point) => [point.income, point.expenses]));
  const axisMax = getNiceAxisMax(maxValue);
  const width = 600;
  const height = 160;
  const plotTop = 2;
  const baseline = height - 1;
  const groupWidth = width / series.length;
  const barWidth = Math.min(28, groupWidth * 0.34);
  const barGap = Math.min(4, groupWidth * 0.06);
  const labelEvery = series.length > 12 ? 2 : 1;
  const barHeight = (value) => {
    if (!axisMax || value <= 0) return 0;
    return Math.max(1.5, (value / axisMax) * (baseline - plotTop));
  };
  const monthName = (point) => `${point.label} ${point.year}`;

  if (!maxValue) {
    return (
      <EmptyState>
        No {currency} income or expenses between {monthName(series[0])} and{" "}
        {monthName(series[series.length - 1])}.
      </EmptyState>
    );
  }

  const totalIncome = series.reduce((sum, point) => sum + point.income, 0);
  const totalExpenses = series.reduce((sum, point) => sum + point.expenses, 0);
  const peakExpenses = series.reduce((peak, point) =>
    point.expenses > peak.expenses ? point : peak
  );
  const summary =
    `Bar chart of monthly income versus expenses in ${currency}, ` +
    `${monthName(series[0])} to ${monthName(series[series.length - 1])}. ` +
    `Total income ${formatCurrency(totalIncome, currency)}, ` +
    `total expenses ${formatCurrency(totalExpenses, currency)}. ` +
    `Highest expenses in ${monthName(peakExpenses)}: ${formatCurrency(peakExpenses.expenses, currency)}.`;

  return (
    <div>
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="flex h-44 w-14 shrink-0 flex-col justify-between text-right text-[10px] text-gray-500"
        >
          <span className="-mt-1.5">{formatAxisValue(axisMax, currency)}</span>
          <span>{formatAxisValue(axisMax / 2, currency)}</span>
          <span className="-mb-1.5">{formatAxisValue(0, currency)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <svg
            role="img"
            aria-label={summary}
            className="h-44 w-full"
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
          >
            <line x1="0" y1={plotTop} x2={width} y2={plotTop} stroke="#1f2937" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1={(plotTop + baseline) / 2} x2={width} y2={(plotTop + baseline) / 2} stroke="#1f2937" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1={baseline} x2={width} y2={baseline} stroke="#374151" vectorEffect="non-scaling-stroke" />
            {series.map((point, index) => {
              const x = index * groupWidth + (groupWidth - barWidth * 2 - barGap) / 2;
              const inPeriod = !periodStart || point.month >= periodStart;
              const incomeHeight = barHeight(point.income);
              const expensesHeight = barHeight(point.expenses);
              return (
                <g key={point.key} opacity={inPeriod ? 1 : 0.35}>
                  <rect x={x} y={baseline - incomeHeight} width={barWidth} height={incomeHeight} fill="#10b981">
                    <title>{`${monthName(point)} income: ${formatCurrency(point.income, currency)}`}</title>
                  </rect>
                  <rect x={x + barWidth + barGap} y={baseline - expensesHeight} width={barWidth} height={expensesHeight} fill="#4b5563">
                    <title>{`${monthName(point)} expenses: ${formatCurrency(point.expenses, currency)}`}</title>
                  </rect>
                </g>
              );
            })}
          </svg>
          <div
            aria-hidden="true"
            className="mt-1 grid text-center text-[10px] text-gray-500"
            style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}
          >
            {series.map((point, index) => (
              <span key={point.key} className="truncate">
                {(series.length - 1 - index) % labelEvery === 0 ? point.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>Monthly income and expenses in {currency}</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Income</th>
            <th scope="col">Expenses</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.key}>
              <th scope="row">{monthName(point)}</th>
              <td>{formatCurrency(point.income, currency)}</td>
              <td>{formatCurrency(point.expenses, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Analytics() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [transactions, setTransactions] = useState([]);
  const [now] = useState(() => new Date());
  const [status, setStatus] = useState({ loading: true, error: "" });
  const [period, setPeriod] = useState("month");
  const [pickedCurrency, setPickedCurrency] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    if (!authLoading && !user) navigate("/login", { replace: true });
  }, [authLoading, navigate, user]);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    loadTransactions()
      .then((rows) => {
        if (!active) return;
        setTransactions(rows);
        setStatus({ loading: false, error: "" });
      })
      .catch((error) => {
        if (active) setStatus({ loading: false, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleLogout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const handlePeriodChange = (value) => {
    setPeriod(value);
    setVisibleCount(PAGE_SIZE);
  };

  if (authLoading || !user) return null;
  if (status.loading || status.error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0c0f0d] px-4 text-sm text-gray-400">
        {status.error ? (
          <p role="alert" className="text-red-400">Could not load your data: {status.error}</p>
        ) : (
          <p role="status">Loading analytics…</p>
        )}
      </div>
    );
  }

  const userName = user.fullName?.trim() || user.email.split("@")[0];
  const currencies = [...new Set(transactions.map(getTransactionCurrency))].sort();
  if (!currencies.length) currencies.push(DEFAULT_CURRENCY);
  // The picked currency may disappear (e.g. its last transaction was deleted): fall back at render.
  const currency = currencies.includes(pickedCurrency)
    ? pickedCurrency
    : getMostUsedCurrency(transactions, currencies[0]);

  const range = getPeriodRange(period, now);
  const previousLabel = PREVIOUS_PERIOD_LABEL[range.period] || "";
  // Every figure stops at today; future-dated transactions are neither listed nor counted.
  const { future: futureTransactions } = splitByPosted(transactions, now);
  const summary = getPeriodSummary(transactions, currency, range);
  const categories = getCategoryChanges(transactions, currency, range);
  const payees = getTopPayees(transactions, currency, range);
  const chartMonths = Math.min(
    MAX_CHART_MONTHS,
    Math.max(MIN_CHART_MONTHS, range.monthCount ?? getMonthSpan(transactions, now))
  );
  const series = getMonthlySeries(transactions, now, currency, chartMonths);
  const periodTransactions = filterByPeriod(transactions, range)
    .map((transaction, index) => ({
      transaction,
      index,
      time: parseTransactionDate(transaction.date)?.getTime() ?? -Infinity,
    }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(({ transaction }) => transaction);
  const visibleTransactions = periodTransactions.slice(0, visibleCount);
  const today = formatDay(now);
  const rangeStart = range.start ? formatDay(range.start) : "";
  const rangeText = !rangeStart
    ? `Through ${today}`
    : rangeStart === today
      ? today
      : `${rangeStart} – ${today}`;
  const maxCategoryShare = Math.max(1, ...categories.map((category) => category.share));

  return (
    <div className="flex min-h-screen bg-[#0c0f0d] font-sans text-gray-200">
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-gray-800/60 p-5 md:flex">
        <div>
          <Link to="/dashboard" className="mb-8 flex items-center gap-2 no-underline">
            <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-black">
              V
            </span>
            <span className="text-lg font-bold tracking-wide text-white">velto</span>
          </Link>
          <div className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Personal Workspace
          </div>
          <nav className="space-y-1">
            <Link
              to="/dashboard"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-400 transition hover:bg-gray-800/40 hover:text-gray-200"
            >
              <span>📊</span> Overview
            </Link>
            <Link
              to="/analytics"
              aria-current="page"
              className="flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-950/40 px-3 py-2 text-sm font-medium text-emerald-400"
            >
              <span>📈</span> Analytics
            </Link>
          </nav>
        </div>

        <div>
          <div className="mb-4 border-t border-gray-800/60 pt-4">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-red-400 transition hover:bg-red-500/10"
            >
              🚪 Log out
            </button>
          </div>
          <div className="flex items-center gap-3 border-t border-gray-800/60 pt-3">
            <div className="flex size-8 items-center justify-center rounded-full border border-gray-700 bg-gray-800 text-xs font-bold text-emerald-400">
              {userName.substring(0, 2).toUpperCase()}
            </div>
            <div className="overflow-hidden">
              <p className="truncate text-sm font-semibold capitalize text-white">{userName}</p>
              <p className="truncate text-[11px] text-gray-500">{user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto p-5 md:p-8">
        <div className="mb-5 flex items-center justify-between border-b border-gray-800/60 pb-4 md:hidden">
          <Link to="/dashboard" className="font-bold tracking-wide text-white">
            velto
          </Link>
          <nav className="flex items-center gap-3 text-xs">
            <Link to="/dashboard" className="text-gray-400 hover:text-white">
              Overview
            </Link>
            <Link to="/analytics" aria-current="page" className="text-emerald-400">
              Analytics
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer text-red-400 hover:text-red-300"
            >
              Log out
            </button>
          </nav>
        </div>
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 text-xs text-gray-500">
              <Link to="/dashboard" className="text-gray-400 hover:text-white">Workspace</Link>
              {" / "}Analytics
            </p>
            <h1 className="text-2xl font-bold text-white">Analytics</h1>
            <p className="mt-1 text-xs text-gray-400">
              Figures are shown one currency at a time and never converted.
              {futureTransactions.length > 0 &&
                ` ${futureTransactions.length} future-dated transaction${
                  futureTransactions.length === 1 ? " is" : "s are"
                } not counted yet.`}
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex w-fit items-center rounded-lg border border-gray-800 px-3 py-2 text-xs font-medium text-gray-300 transition hover:border-emerald-500/40 hover:text-emerald-400"
          >
            Back to overview
          </Link>
        </div>

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Period"
            className="inline-flex w-fit flex-wrap rounded-xl border border-gray-800/80 bg-[#121513] p-1"
          >
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={range.period === option.value}
                onClick={() => handlePeriodChange(option.value)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  range.period === option.value
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "text-gray-400 hover:text-gray-200"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-gray-500">{rangeText}</span>
            <select
              aria-label="Currency"
              value={currency}
              onChange={(event) => setPickedCurrency(event.target.value)}
              className="rounded-lg border border-gray-800 bg-gray-900 p-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              {currencies.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </div>
        </div>

        <section aria-label={`Summary for ${range.label.toLowerCase()} in ${currency}`} className="mb-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard
              label="Income"
              value={formatCurrency(summary.income, currency)}
              valueClass="text-emerald-400"
              note={
                <ComparisonNote
                  change={summary.change?.income ?? null}
                  current={summary.income}
                  previous={summary.previous?.income ?? 0}
                  increaseIsGood
                  currency={currency}
                  previousLabel={previousLabel}
                />
              }
            />
            <SummaryCard
              label="Expenses"
              value={formatCurrency(summary.expenses, currency)}
              valueClass="text-gray-200"
              note={
                <ComparisonNote
                  change={summary.change?.expenses ?? null}
                  current={summary.expenses}
                  previous={summary.previous?.expenses ?? 0}
                  increaseIsGood={false}
                  currency={currency}
                  previousLabel={previousLabel}
                />
              }
            />
            <SummaryCard
              label="Net"
              value={formatCurrency(summary.net, currency)}
              valueClass={summary.net < 0 ? "text-red-400" : "text-white"}
              note="Income minus expenses"
            />
            <SummaryCard
              label="Savings rate"
              value={summary.savingsRate === null ? "—" : `${summary.savingsRate.toFixed(1)}%`}
              valueClass={summary.savingsRate !== null && summary.savingsRate < 0 ? "text-red-400" : "text-white"}
              note={summary.savingsRate === null ? "No income in this period" : "Share of income kept"}
            />
          </div>
          {summary.count === 0 && (
            <p className="mt-3 text-center text-[11px] text-gray-500">
              No {currency} transactions in this period yet.
            </p>
          )}
        </section>

        <section className={`${cardClass} mb-6`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Income vs expenses</h2>
              <p className="mt-1 text-[11px] text-gray-500">
                Last {series.length} months in {currency}
                {range.start && range.monthCount < series.length ? "; months outside the period are dimmed" : ""}.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs" aria-hidden="true">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <span className="size-2 rounded-sm bg-emerald-500"></span> Income
              </span>
              <span className="flex items-center gap-1.5 text-gray-400">
                <span className="size-2 rounded-sm bg-gray-600"></span> Expenses
              </span>
            </div>
          </div>
          <CashFlowChart series={series} currency={currency} periodStart={range.start} />
        </section>

        <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Expenses by category</h2>
                <p className="mt-1 text-[11px] text-gray-500">
                  {previousLabel ? `Share of ${currency} spending and change vs ${previousLabel}.` : `Share of ${currency} spending.`}
                </p>
              </div>
              <span className="text-xs text-gray-400">
                {categories.length} {categories.length === 1 ? "category" : "categories"}
              </span>
            </div>
            {categories.length ? (
              <ul className="space-y-4">
                {categories.map((item) => {
                  const changeText =
                    item.change === null
                      ? null
                      : item.change === 0
                        ? "No change"
                        : `${item.change > 0 ? "▲" : "▼"} ${formatCurrency(Math.abs(item.change), currency)}${
                            item.previous === 0 ? " (new)" : ""
                          }`;
                  return (
                    <li key={item.category}>
                      <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate text-gray-300">
                          {item.category}
                          <span className="ml-2 text-[10px] text-gray-500">{item.share.toFixed(1)}%</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="text-gray-200">{formatCurrency(item.amount, currency)}</span>
                          {changeText && (
                            <span
                              title={`${formatCurrency(item.previous, currency)} in the ${previousLabel}`}
                              className={`ml-2 text-[10px] ${
                                item.change > 0 ? "text-red-400" : item.change < 0 ? "text-emerald-400" : "text-gray-500"
                              }`}
                            >
                              {changeText}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-gray-900">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${(item.share / maxCategoryShare) * 100}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState>No {currency} expenses in this period.</EmptyState>
            )}
          </section>

          <section className={cardClass}>
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-white">Top payees</h2>
              <p className="mt-1 text-[11px] text-gray-500">
                Biggest {currency} expenses grouped by description.
              </p>
            </div>
            {payees.length ? (
              <ol className="divide-y divide-gray-800/60">
                {payees.map((payee, index) => (
                  <li key={payee.key} className="flex items-center justify-between gap-4 py-3 text-xs">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-gray-800 text-[10px] font-semibold text-emerald-400">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{payee.name}</p>
                        <p className="mt-1 text-[10px] text-gray-500">
                          {payee.count} transaction{payee.count === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold text-gray-200">
                      {formatCurrency(payee.amount, currency)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState>No {currency} expenses in this period.</EmptyState>
            )}
          </section>
        </div>

        <section className={cardClass}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Transactions</h2>
              <p className="mt-1 text-[11px] text-gray-500">All currencies, newest first.</p>
            </div>
            <span className="text-xs text-gray-500">{periodTransactions.length} in period</span>
          </div>
          {periodTransactions.length ? (
            <>
              <div className="divide-y divide-gray-800/60">
                {visibleTransactions.map((transaction) => (
                  <div
                    key={transaction.id}
                    className="flex items-center justify-between gap-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{transaction.text}</p>
                      <p className="mt-1 text-[10px] text-gray-500">
                        {transaction.category || "Other"} · {transaction.date || "Date unavailable"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-semibold ${
                        transaction.type === "income" ? "text-emerald-400" : "text-gray-200"
                      }`}
                    >
                      {transaction.type === "income" ? "+" : "-"}
                      {formatCurrency(transaction.amount, getTransactionCurrency(transaction))}
                    </span>
                  </div>
                ))}
              </div>
              {periodTransactions.length > visibleTransactions.length && (
                <div className="mt-4 flex flex-col items-center gap-2">
                  <p className="text-[11px] text-gray-500">
                    Showing {visibleTransactions.length} of {periodTransactions.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                    className="cursor-pointer rounded-lg border border-gray-800 px-3 py-2 text-xs font-medium text-gray-300 transition hover:border-emerald-500/40 hover:text-emerald-400"
                  >
                    Show {Math.min(PAGE_SIZE, periodTransactions.length - visibleTransactions.length)} more
                  </button>
                </div>
              )}
            </>
          ) : (
            <EmptyState>
              {transactions.length
                ? "No transactions in this period."
                : "No transactions yet. Add one from the overview."}
            </EmptyState>
          )}
        </section>
      </main>
    </div>
  );
}

export default Analytics;
