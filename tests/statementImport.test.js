import assert from "node:assert/strict";
import test from "node:test";
import {
  detectCsvColumns,
  detectDateOrder,
  getTransactionFingerprint,
  parseAmount,
  parseAmountDetails,
  parseCsv,
  parseDate,
  parsePdfTextContent,
  previewCsvTransactions,
} from "../src/statementImport.js";

const UNSUPPORTED = /PDF layout cannot be imported reliably/;

function previewCsv(csv) {
  const [headers, ...rows] = parseCsv(csv);
  const mapping = detectCsvColumns(headers.map((header) => header.trim()));
  return { mapping, ...previewCsvTransactions(rows, mapping) };
}

function summary(preview) {
  return preview.transactions.map(({ date, text, type, amount, currency }) => [
    date,
    text,
    type,
    amount,
    currency,
  ]);
}

const pdfItem = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });

// --- Existing behaviour that must keep working -------------------------------------

test("simple signed-amount CSV imports income and expenses", () => {
  const preview = previewCsv(`Date,Description,Amount,Currency
2024-03-05,Coffee,-3.50,EUR
2024-03-06,Salary,2000.00,EUR`);
  assert.equal(preview.error, "");
  assert.equal(preview.skipped, 0);
  assert.equal(preview.currencyDetected, true);
  assert.deepEqual(summary(preview), [
    ["Mar 5, 2024", "Coffee", "expense", 3.5, "EUR"],
    ["Mar 6, 2024", "Salary", "income", 2000, "EUR"],
  ]);
  assert.equal(preview.transactions[1].category, "Salary");
});

test("numeric debit/credit columns still decide the type", () => {
  const preview = previewCsv(`Date,Description,Debit,Credit,Currency
2024-03-05,Coffee,3.50,,RON
2024-03-06,Salary,,2000.00,RON
2024-03-07,Broken,1.00,2.00,RON`);
  assert.equal(preview.skipped, 1);
  assert.deepEqual(summary(preview), [
    ["Mar 5, 2024", "Coffee", "expense", 3.5, "RON"],
    ["Mar 6, 2024", "Salary", "income", 2000, "RON"],
  ]);
});

test("the hard-coded bank layout is still rejected", () => {
  const items = [
    pdfItem("Initial amount balance", 50, 760),
    pdfItem("Final amount balance", 50, 740),
    pdfItem("Operation date", 50, 700),
    pdfItem("Value date", 150, 700),
    pdfItem("Details", 250, 700),
    pdfItem("Amount", 400, 700),
    pdfItem("05.03.2024", 50, 680),
    pdfItem("05.03.2024", 150, 680),
    pdfItem("Coffee", 250, 680),
    pdfItem("-3.50", 400, 680),
  ];
  assert.throws(() => parsePdfTextContent([items]), UNSUPPORTED);
});

test("missing mapping columns return an error", () => {
  const result = previewCsvTransactions([["x"]], {
    dateIndex: -1,
    descriptionIndex: 0,
    amountIndex: 0,
    debitIndex: -1,
    creditIndex: -1,
  });
  assert.equal(result.error, "Select the date column.");
});

test("fingerprint format is unchanged", () => {
  assert.equal(
    getTransactionFingerprint({
      date: "Mar 5, 2024",
      text: " Coffee ",
      amount: 3.5,
      type: "expense",
      currency: "EUR",
    }),
    "Mar 5, 2024|coffee|3.50|expense|EUR"
  );
});

// --- Bug 1: PDF table balance column ------------------------------------------------

test("PDF table drops the balance column and opening/closing balance rows", () => {
  const items = [
    pdfItem("Date", 50, 700),
    pdfItem("Description", 120, 700),
    pdfItem("Debit", 350, 700),
    pdfItem("Credit", 420, 700),
    pdfItem("Balance", 500, 700),
    pdfItem("05.03.2024", 50, 680),
    pdfItem("Opening balance", 120, 680),
    pdfItem("1,000.00", 500, 680),
    pdfItem("05.03.2024", 50, 660),
    pdfItem("Coffee", 120, 660),
    pdfItem("3.50", 350, 660),
    pdfItem("996.50", 500, 660),
    pdfItem("06.03.2024", 50, 640),
    pdfItem("Salary", 120, 640),
    pdfItem("2,000.00", 420, 640),
    pdfItem("2,996.50", 500, 640),
    pdfItem("06.03.2024", 50, 620),
    pdfItem("Closing balance", 120, 620),
    pdfItem("2,996.50", 500, 620),
  ];
  const parsed = parsePdfTextContent([items]);
  assert.deepEqual(parsed.headers, ["Date", "Description", "Debit", "Credit"]);
  assert.deepEqual(parsed.rows, [
    ["05.03.2024", "Coffee", "3.50", ""],
    ["06.03.2024", "Salary", "", "2,000.00"],
  ]);

  const preview = previewCsvTransactions(parsed.rows, detectCsvColumns(parsed.headers));
  assert.deepEqual(
    preview.transactions.map(({ text, type, amount }) => [text, type, amount]),
    [
      ["Coffee", "expense", 3.5],
      ["Salary", "income", 2000],
    ]
  );
});

test("PDF table with two numbers in one amount cell is rejected", () => {
  const items = [
    pdfItem("Date", 50, 700),
    pdfItem("Description", 120, 700),
    pdfItem("Amount", 350, 700),
    pdfItem("05.03.2024", 50, 680),
    pdfItem("Coffee", 120, 680),
    pdfItem("-3.50", 340, 680),
    pdfItem("996.50", 380, 680),
  ];
  assert.throws(() => parsePdfTextContent([items]), UNSUPPORTED);
});

// --- Bug 2: PDF fallback text parser ------------------------------------------------

test("PDF text fallback refuses to guess unsigned amounts", () => {
  const items = [
    pdfItem("05.03.2024 Пятёрочка 1 234,56 руб.", 50, 600),
    pdfItem("06.03.2024 Coffee shop 3.50", 50, 580),
  ];
  assert.throws(() => parsePdfTextContent([items]), UNSUPPORTED);
});

test("PDF text fallback skips balance/total lines and keeps signed rows", () => {
  const items = [
    pdfItem("05.03.2024 Coffee shop -3.50", 50, 600),
    pdfItem("06.03.2024 Salary 2,000.00", 50, 580),
    pdfItem("07.03.2024 Closing balance 996.50", 50, 560),
    pdfItem("07.03.2024 Total 1,996.50", 50, 540),
  ];
  const parsed = parsePdfTextContent([items]);
  assert.deepEqual(parsed.rows, [
    ["05.03.2024", "Coffee shop", "-3.50"],
    ["06.03.2024", "Salary", "2,000.00"],
  ]);
  const preview = previewCsvTransactions(parsed.rows, detectCsvColumns(parsed.headers));
  assert.deepEqual(
    preview.transactions.map(({ type, amount }) => [type, amount]),
    [
      ["expense", 3.5],
      ["income", 2000],
    ]
  );
});

// --- Bug 4: parseAmount -------------------------------------------------------------

test("amounts with currency text containing dots parse correctly", () => {
  assert.equal(parseAmount("1 234,56 руб."), 1234.56);
  assert.equal(parseAmount("Rs. 100"), 100);
  assert.equal(parseAmount("1,234.56 руб."), 1234.56);
  assert.equal(parseAmount("12,50 р."), 12.5);
  assert.equal(parseAmount("lei 12.50"), 12.5);
  assert.equal(parseAmount("1.234,56"), 1234.56);
  assert.equal(parseAmount("$1,234"), 1234);
  assert.equal(parseAmount("-"), null);
  assert.equal(parseAmount("3.50 996.50"), null);
});

test("trailing minus, parentheses and DR/CR suffixes carry the sign", () => {
  assert.equal(parseAmount("3.50-"), -3.5);
  assert.equal(parseAmount("(12.50)"), -12.5);
  assert.equal(parseAmount("3.50 DR"), -3.5);
  assert.equal(parseAmount("3.50 Dt"), -3.5);
  assert.equal(parseAmount("3.50 CR"), 3.5);
  assert.equal(parseAmountDetails("3.50 CR").signed, true);
  assert.equal(parseAmountDetails("3.50").signed, false);

  const preview = previewCsv(`Date,Description,Amount
2024-03-05,Coffee,3.50 DR
2024-03-06,Lunch,10.00-
2024-03-07,Salary,2000.00 CR`);
  assert.deepEqual(
    preview.transactions.map(({ type, amount }) => [type, amount]),
    [
      ["expense", 3.5],
      ["expense", 10],
      ["income", 2000],
    ]
  );
});

// --- Bug 5: Debit/Credit indicator column ------------------------------------------

test("a Debit/Credit indicator column sets the type instead of being an amount", () => {
  const preview = previewCsv(`"Date","Name / Description","Account","Counterparty","Code","Debit/credit","Amount (EUR)","Transaction type","Notifications"
"2024-03-05","Albert Heijn","NL01","","BA","Debit","12,50","Payment terminal",""
"2024-03-06","Employer BV","NL01","NL02","GT","Credit","2500,00","Transfer",""`);
  assert.equal(preview.mapping.descriptionIndex, 1);
  assert.equal(preview.mapping.amountIndex, 6);
  assert.deepEqual(summary(preview), [
    ["Mar 5, 2024", "Albert Heijn", "expense", 12.5, "EUR"],
    ["Mar 6, 2024", "Employer BV", "income", 2500, "EUR"],
  ]);
});

// --- Bug 6: signed amount beats Type keyword ---------------------------------------

test("a signed amount is authoritative over the Type column", () => {
  const preview = previewCsv(`Date,Description,Amount,Type
2024-03-05,Visa,-200.00,Credit card payment
2024-03-06,Refund,15.00,Card payment`);
  assert.deepEqual(
    preview.transactions.map(({ text, type }) => [text, type]),
    [
      ["Visa", "expense"],
      ["Refund", "income"],
    ]
  );
});

test("the Type column is used when amounts are unsigned", () => {
  const preview = previewCsv(`Date,Description,Amount,Type
2024-03-05,Coffee,3.50,Debit
2024-03-06,Salary,2000.00,Credit`);
  assert.deepEqual(
    preview.transactions.map(({ text, type }) => [text, type]),
    [
      ["Coffee", "expense"],
      ["Salary", "income"],
    ]
  );
});

// --- Bug 7: dates -------------------------------------------------------------------

test("date order is decided once per file", () => {
  const preview = previewCsv(`Date,Description,Amount
13/03/2024,Rent,-800.00
05/03/2024,Coffee,-3.50
01/04/2024,Groceries,-40.00`);
  assert.deepEqual(
    preview.transactions.map(({ date }) => date),
    ["Mar 13, 2024", "Mar 5, 2024", "Apr 1, 2024"]
  );

  assert.deepEqual(detectDateOrder(["05/03/2024", "03/25/2024"]), { dayFirst: false });
  assert.deepEqual(detectDateOrder(["05/03/2024", "04/03/2024"]), { dayFirst: false });
  assert.deepEqual(detectDateOrder(["05.03.2024"]), { dayFirst: true });
  assert.deepEqual(detectDateOrder(["05-03-2024"]), { dayFirst: true });
});

test("dates validate rollover, handle 2-digit years and never use Date(string) for numbers", () => {
  assert.equal(parseDate("2024-02-30"), null);
  assert.equal(parseDate("31/02/2024", { dayFirst: true }), null);
  assert.equal(parseDate("2024-02-29"), "Feb 29, 2024");
  assert.equal(parseDate("05.03.24"), "Mar 5, 2024");
  assert.equal(parseDate("03/05/24", { dayFirst: false }), "Mar 5, 2024");
  assert.equal(parseDate("20240305"), "Mar 5, 2024");
  assert.equal(parseDate("2024.03.05"), "Mar 5, 2024");
  assert.equal(parseDate("12345"), null);
  assert.equal(parseDate("2024"), null);
  assert.equal(parseDate("5 Mar 2024"), "Mar 5, 2024");
  assert.equal(parseDate("Mar 5, 2024"), "Mar 5, 2024");
  assert.equal(parseDate("05 марта 2024"), "Mar 5, 2024");
  assert.equal(parseDate("2024-03-05T10:00:00"), "Mar 5, 2024");
});

// --- Bug 8: column auto-detection ---------------------------------------------------

test("Value date is not detected as the amount column", () => {
  const preview = previewCsv(`Booking date;Value date;Description;Amount;Currency
05.03.2024;05.03.2024;Coffee;-3,50;EUR
06.03.2024;06.03.2024;Salary;2500,00;EUR`);
  assert.equal(preview.mapping.dateIndex, 0);
  assert.equal(preview.mapping.amountIndex, 3);
  assert.deepEqual(
    preview.transactions.map(({ type, amount }) => [type, amount]),
    [
      ["expense", 3.5],
      ["income", 2500],
    ]
  );
});

test("Current balance is not detected as the currency column", () => {
  const mapping = detectCsvColumns(["Date", "Description", "Amount", "Current balance", "Currency"]);
  assert.equal(mapping.currencyIndex, 4);
  assert.equal(mapping.amountIndex, 2);
});

// --- Bug 9: stray quote -------------------------------------------------------------

test("an unquoted inch mark does not swallow the rest of the file", () => {
  const rows = parseCsv(`Date;Description;Amount
2024-03-01;TV 55" Samsung;-500,00
2024-03-02;Coffee;-3,50
2024-03-03;"Lunch; with ""friends""";-10,00`);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[1], ["2024-03-01", 'TV 55" Samsung', "-500,00"]);
  assert.deepEqual(rows[3], ["2024-03-03", 'Lunch; with "friends"', "-10,00"]);
});

// --- Bug 10: currency detection -----------------------------------------------------

test("currency is detected from the amount cell when there is no currency column", () => {
  const preview = previewCsv(`Date;Description;Amount
05.03.2024;Пятёрочка;-1 234,56 руб.
06.03.2024;Cafe;-4,00 €
07.03.2024;Lidl;-45,20 lei
08.03.2024;Shop;-$10.00
09.03.2024;Tesco;-£3.00
10.03.2024;Transfer;100.00 CHF`);
  assert.equal(preview.currencyDetected, true);
  assert.deepEqual(
    preview.transactions.map(({ currency }) => currency),
    ["RUB", "EUR", "RON", "USD", "GBP", "CHF"]
  );
});

test("undetectable currency falls back to the default and is flagged", () => {
  const preview = previewCsv(`Date,Description,Amount
2024-03-05,Coffee,-3.50`);
  assert.equal(preview.transactions[0].currency, "USD");
  assert.equal(preview.currencyDetected, false);
});
