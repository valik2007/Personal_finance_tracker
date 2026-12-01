import {
  DEFAULT_CURRENCY,
  getTransactionCurrency,
  normalizeCurrency,
} from "./currency.js";

const UNSUPPORTED_PDF_LAYOUT_MESSAGE =
  "This bank's PDF layout cannot be imported reliably yet. Use the CSV export to avoid incorrect transactions.";

function unsupportedPdfLayoutError() {
  return new Error(UNSUPPORTED_PDF_LAYOUT_MESSAGE);
}

// Opening/closing balance, running totals and turnover lines are not transactions.
const BALANCE_LINE_PATTERN =
  /\b(?:opening|closing|starting|ending|initial|final|previous|new|available|current|start|end)\s+(?:amount\s+)?balance\b|\bbalance\s+(?:brought|carried)\s+forward\b|^\s*balance\b(?!\s+transfer)|^\s*(?:sub)?totals?\b|остаток|итого|оборот|\bsold\s+(?:initial|final|precedent|anterior)\b|\bsaldo\b|\bsolde\b|\btotal\s+(?:debit|credit|rulaj)/i;

export function isBalanceOrTotalLine(text) {
  return BALANCE_LINE_PATTERN.test(String(text || ""));
}

function countDelimiter(line, delimiter) {
  let count = 0;
  let quoted = false;
  let fieldStart = true;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"') {
        if (line[index + 1] === '"') index += 1;
        else quoted = false;
      }
    } else if (character === '"' && fieldStart) {
      quoted = true;
      fieldStart = false;
    } else if (character === delimiter) {
      count += 1;
      fieldStart = true;
    } else if (character !== " ") {
      fieldStart = false;
    }
  }

  return count;
}

export function parseCsv(text) {
  const contents = text.replace(/^﻿/, "");
  if (!contents.trim()) throw new Error("The selected CSV file is empty.");

  const firstLine = contents.split(/\r?\n/).find((line) => line.trim()) || "";
  const delimiters = [",", ";", "\t"];
  const delimiter = delimiters.reduce((best, candidate) =>
    countDelimiter(firstLine, candidate) > countDelimiter(firstLine, best)
      ? candidate
      : best
  );
  if (countDelimiter(firstLine, delimiter) === 0) {
    throw new Error("Could not detect CSV columns. Save the statement as a comma- or semicolon-separated CSV.");
  }

  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < contents.length; index += 1) {
    const character = contents[index];
    if (quoted) {
      if (character === '"') {
        if (contents[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.trim() === "") {
      // RFC 4180: a quote only opens a quoted field at the very start of the field.
      cell = "";
      quoted = true;
    } else if (character === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && contents[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  if (rows.length < 2) throw new Error("The CSV must include a header and at least one transaction.");

  return rows;
}

// ---------------------------------------------------------------------------
// Amounts and currencies
// ---------------------------------------------------------------------------

// A number token: either space/apostrophe grouped ("1 234,56") or digits with . and , only.
const NUMBER_TOKEN_PATTERN =
  /\d{1,3}(?:[   '’]\d{3}(?!\d))+(?:[.,]\d+)?|\d(?:[\d.,]*\d)?/g;

const KNOWN_CURRENCY_CODES = new Set([
  "USD", "EUR", "GBP", "RON", "RUB", "UAH", "PLN", "CHF", "CZK", "HUF", "SEK",
  "NOK", "DKK", "BGN", "MDL", "JPY", "CNY", "INR", "CAD", "AUD", "NZD", "TRY",
  "KZT", "BYN", "GEL", "AMD", "AZN", "ILS", "AED", "SGD", "HKD", "MXN", "BRL",
  "ZAR", "RSD",
]);

export function detectCurrency(value) {
  const text = String(value || "");
  if (!text.trim()) return null;

  const codes = text.toUpperCase().match(/(?<![A-Z])[A-Z]{3}(?![A-Z])/g) || [];
  const code = codes.find((candidate) => KNOWN_CURRENCY_CODES.has(candidate));
  if (code) return code;

  if (/€/.test(text)) return "EUR";
  if (/£/.test(text)) return "GBP";
  if (/₽|руб|(?:^|[\s\d])р\.?(?=\s|$)/i.test(text)) return "RUB";
  if (/(?<![a-z])lei(?![a-z])/i.test(text)) return "RON";
  if (/₴|грн/i.test(text)) return "UAH";
  if (/zł/i.test(text)) return "PLN";
  if (/₹/.test(text)) return "INR";
  if (/(?<![A-Za-z])C\$/.test(text)) return "CAD";
  if (/(?<![A-Za-z])A\$/.test(text)) return "AUD";
  if (/\$/.test(text)) return "USD";
  return null;
}

function countNumberTokens(value) {
  return (String(value || "").match(NUMBER_TOKEN_PATTERN) || []).length;
}

function numberFromToken(token) {
  let normalized = token.replace(/[   '’]/g, "");
  const commaIndex = normalized.lastIndexOf(",");
  const periodIndex = normalized.lastIndexOf(".");

  if (commaIndex !== -1 && periodIndex !== -1) {
    const decimalSeparator = commaIndex > periodIndex ? "," : ".";
    const groupingSeparator = decimalSeparator === "," ? "." : ",";
    normalized = normalized.split(groupingSeparator).join("");
    if (decimalSeparator === ",") normalized = normalized.replace(",", ".");
  } else if (commaIndex !== -1) {
    const decimalDigits = normalized.length - commaIndex - 1;
    const commaCount = normalized.split(",").length - 1;
    normalized =
      commaCount === 1 && decimalDigits > 0 && decimalDigits <= 2
        ? normalized.replace(",", ".")
        : normalized.replace(/,/g, "");
  } else if (normalized.split(".").length > 2) {
    normalized = normalized.replace(/\./g, "");
  }

  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

/**
 * Parses an amount cell. Returns null when the cell holds no number or more than one.
 * `signed` is true when the cell carries explicit sign information (+/-, parentheses,
 * trailing minus, DR/CR); `currency` is the currency detectable in the cell, if any.
 */
export function parseAmountDetails(value) {
  const text = String(value ?? "")
    .replace(/[  ]/g, " ")
    .replace(/[−–—]/g, "-")
    .trim();
  if (!text) return null;

  const tokens = [...text.matchAll(NUMBER_TOKEN_PATTERN)];
  if (tokens.length !== 1) return null;

  const [token] = tokens;
  const magnitude = numberFromToken(token[0]);
  if (magnitude === null) return null;

  const prefix = text.slice(0, token.index);
  const suffix = text.slice(token.index + token[0].length);
  const markers = `${prefix} ${suffix}`;
  const isParenthesized = /\(/.test(prefix) && /\)/.test(suffix);
  const hasDebitMarker = /(?<![a-zа-я])(?:dr|dt|debit)\.?(?![a-zа-я])/i.test(markers);
  const hasCreditMarker = /(?<![a-zа-я])(?:cr|ct|credit)\.?(?![a-zа-я])/i.test(markers);
  const hasLeadingMinus = /-/.test(prefix);
  const hasTrailingMinus = /^\s*-/.test(suffix);
  const hasPlus = /\+/.test(prefix);

  const negative = isParenthesized || hasLeadingMinus || hasTrailingMinus || hasDebitMarker;
  const signed = negative || hasPlus || hasCreditMarker;
  const amount = negative ? -Math.abs(magnitude) : Math.abs(magnitude);

  return { amount, signed, currency: detectCurrency(text) };
}

export function parseAmount(value) {
  return parseAmountDetails(value)?.amount ?? null;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const NUMERIC_DATE_PATTERN = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/;
const ISO_DATE_PATTERN = /^(\d{4})([./-])(\d{1,2})\2(\d{1,2})(?!\d)/;
const COMPACT_DATE_PATTERN = /^(\d{4})(\d{2})(\d{2})(?!\d)/;

const MONTH_NAMES = [
  [/^(?:jan|ian|янв)/, 1],
  [/^(?:feb|фев)/, 2],
  [/^(?:mar|мар)/, 3],
  [/^(?:apr|апр)/, 4],
  [/^(?:may|mai|ма[йя])/, 5],
  [/^(?:jun|iun|июн)/, 6],
  [/^(?:jul|iul|июл)/, 7],
  [/^(?:aug|авг)/, 8],
  [/^(?:sep|сен)/, 9],
  [/^(?:oct|окт)/, 10],
  [/^(?:nov|noi|ноя)/, 11],
  [/^(?:dec|дек)/, 12],
];

function monthFromName(name) {
  const normalized = name.toLowerCase();
  return MONTH_NAMES.find(([pattern]) => pattern.test(normalized))?.[1] ?? null;
}

function expandYear(year) {
  const value = Number(year);
  if (year.length === 4) return value;
  return value < 70 ? 2000 + value : 1900 + value;
}

function buildDate(year, month, day) {
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

function formatDate(date) {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Decides once per file whether numeric DD?MM?YYYY dates are day-first.
 * Unambiguous evidence wins (a first part > 12 means day-first, a second part > 12
 * means month-first); otherwise "." and "-" delimiters are day-first and "/" is month-first.
 */
export function detectDateOrder(values) {
  let firstOver12 = false;
  let secondOver12 = false;
  let dayFirstDelimiter = false;

  values.forEach((value) => {
    const match = String(value || "").trim().match(NUMERIC_DATE_PATTERN);
    if (!match) return;
    if (Number(match[1]) > 12) firstOver12 = true;
    if (Number(match[3]) > 12) secondOver12 = true;
    if (match[2] === "." || match[2] === "-") dayFirstDelimiter = true;
  });

  if (firstOver12) return { dayFirst: true };
  if (secondOver12) return { dayFirst: false };
  return { dayFirst: dayFirstDelimiter };
}

/**
 * Parses a statement date into the app's display format ("Mar 5, 2024").
 * Pass `{ dayFirst }` from detectDateOrder so a whole file is read consistently;
 * without it the order is guessed from the value alone.
 */
export function parseDate(value, options = {}) {
  const input = String(value || "").trim();
  if (!input) return null;

  const iso = input.match(ISO_DATE_PATTERN);
  if (iso) {
    const date = buildDate(Number(iso[1]), Number(iso[3]), Number(iso[4]));
    return date ? formatDate(date) : null;
  }

  const compact = input.match(COMPACT_DATE_PATTERN);
  if (compact) {
    const date = buildDate(Number(compact[1]), Number(compact[2]), Number(compact[3]));
    return date ? formatDate(date) : null;
  }

  const numeric = input.match(NUMERIC_DATE_PATTERN);
  if (numeric) {
    const [, first, delimiter, second, year] = numeric;
    const dayFirst =
      typeof options.dayFirst === "boolean"
        ? options.dayFirst
        : Number(first) > 12 || delimiter !== "/";
    const month = Number(dayFirst ? second : first);
    const day = Number(dayFirst ? first : second);
    const date = buildDate(expandYear(year), month, day);
    return date ? formatDate(date) : null;
  }

  // Never hand purely numeric strings to the Date constructor.
  if (!/\p{L}/u.test(input)) return null;

  const withoutWeekday = input.replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, "");
  const dayMonthYear = withoutWeekday.match(
    /^(\d{1,2})(?:st|nd|rd|th)?[\s./-]*(\p{L}+)\.?[\s./,-]*(\d{4}|\d{2})(?!\d)/u
  );
  if (dayMonthYear) {
    const date = buildDate(
      expandYear(dayMonthYear[3]),
      monthFromName(dayMonthYear[2]),
      Number(dayMonthYear[1])
    );
    return date ? formatDate(date) : null;
  }

  const monthDayYear = withoutWeekday.match(
    /^(\p{L}+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?!\d)/u
  );
  if (monthDayYear) {
    const date = buildDate(
      Number(monthDayYear[3]),
      monthFromName(monthDayYear[1]),
      Number(monthDayYear[2])
    );
    return date ? formatDate(date) : null;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Transaction types
// ---------------------------------------------------------------------------

export function parseType(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (/income|credit|deposit|inflow|salary|доход|приход|зачислен|поступлен|пополнен|входящ/.test(normalized)) {
    return "income";
  }
  if (/expense|debit|withdrawal|outflow|payment|расход|списан|оплат|плат[её]ж|покупк|исходящ/.test(normalized)) {
    return "expense";
  }
  return null;
}

// Values of a debit/credit indicator column ("Debit"/"Credit", "D"/"C", "Af"/"Bij").
function parseIndicator(value) {
  const normalized = String(value || "").trim().toLowerCase().replace(/\.$/, "");
  if (/^(?:d|dr|dt|af|д|дт)$/.test(normalized)) return "expense";
  if (/^(?:c|cr|ct|bij|к|кт)$/.test(normalized)) return "income";
  return parseType(normalized);
}

// ---------------------------------------------------------------------------
// PDF statements
// ---------------------------------------------------------------------------

export function getPdfLines(items) {
  const words = items
    .filter((item) => item.str?.trim() && item.transform)
    .map((item) => ({
      text: item.str.trim(),
      x: item.transform[4],
      y: item.transform[5],
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];

  words.forEach((word) => {
    let line = lines[lines.length - 1];
    if (!line || Math.abs(line.y - word.y) > 3) {
      line = { y: word.y, items: [] };
      lines.push(line);
    }
    line.items.push(word);
  });

  return lines.map((line) => ({
    ...line,
    items: line.items.sort((a, b) => a.x - b.x),
    text: line.items.map((item) => item.text).join(" ").replace(/\s+/g, " ").trim(),
  }));
}

export function classifyPdfHeader(value) {
  const normalized = value.trim().toLowerCase();
  if (/balance|остаток|saldo|solde|(?<![a-z])sold(?![a-z])/.test(normalized)) return "balance";
  if (/date|дата/.test(normalized)) return "date";
  if (/debit|withdrawal|outflow|expense|дебет|списание|расход/.test(normalized)) {
    return "debit";
  }
  if (/credit|deposit|inflow|income|кредит|зачисление|поступление|пополнение|приход|доход/.test(normalized)) {
    return "credit";
  }
  if (/description|details|memo|narrative|payee|merchant|transaction|operation|описание|назначение|получатель|операция/.test(normalized)) {
    return "description";
  }
  if (/amount|sum|value|сумма/.test(normalized)) return "amount";
  if (/type|direction|тип|видоперации/.test(normalized)) return "type";
  if (/category|категория/.test(normalized)) return "category";
  return "";
}

export function createPdfColumns(headerLine) {
  const seen = new Set();
  return headerLine.items
    .map((item) => ({ kind: classifyPdfHeader(item.text), x: item.x }))
    .filter(({ kind }) => {
      if (!kind || seen.has(kind)) return false;
      seen.add(kind);
      return true;
    })
    .sort((a, b) => a.x - b.x);
}

export function pdfRowFromLine(line, columns) {
  const cells = columns.map(() => "");
  line.items.forEach((item) => {
    let columnIndex = 0;
    for (let index = 1; index < columns.length; index += 1) {
      const boundary = (columns[index - 1].x + columns[index].x) / 2;
      if (item.x >= boundary) columnIndex = index;
    }
    cells[columnIndex] = `${cells[columnIndex]} ${item.text}`.trim();
  });
  return cells;
}

const PDF_HEADER_LABELS = {
  date: "Date",
  description: "Description",
  amount: "Amount",
  debit: "Debit",
  credit: "Credit",
  type: "Type",
  category: "Category",
};

function isPdfHeaderLine(line) {
  const kinds = line.items.map((item) => classifyPdfHeader(item.text));
  return (
    kinds.includes("date") &&
    kinds.includes("description") &&
    (kinds.includes("amount") || kinds.includes("debit") || kinds.includes("credit"))
  );
}

/**
 * Extracts transaction rows from positioned PDF lines (one array of lines per page).
 * Balance columns are used only to fence off their values and are dropped from rows.
 * Returns null when no transaction table is found; throws for layouts that would be guessed.
 */
export function extractPdfTable(pages) {
  const tableRows = [];
  let activeColumns = null;

  pages.forEach((lines) => {
    const headerIndex = lines.findIndex(isPdfHeaderLine);
    let headerY = Number.POSITIVE_INFINITY;
    if (headerIndex >= 0) {
      activeColumns = createPdfColumns(lines[headerIndex]);
      headerY = lines[headerIndex].y;
    }
    if (!activeColumns) return;

    const indexes = Object.fromEntries(
      activeColumns.map((column, index) => [column.kind, index])
    );
    const amountIndexes = ["amount", "debit", "credit"]
      .map((kind) => indexes[kind])
      .filter((index) => index !== undefined);

    lines.forEach((line, lineIndex) => {
      if (lineIndex === headerIndex || line.y >= headerY - 2) return;
      const row = pdfRowFromLine(line, activeColumns);
      const date = row[indexes.date]?.trim();
      const description = row[indexes.description]?.trim();
      const hasAmount = amountIndexes.some((index) => row[index]?.trim());
      if (!date || !description || !hasAmount) return;
      if (isBalanceOrTotalLine(description)) return;
      if (amountIndexes.some((index) => countNumberTokens(row[index]) > 1)) {
        throw unsupportedPdfLayoutError();
      }
      tableRows.push(row.filter((_, index) => activeColumns[index].kind !== "balance"));
    });
  });

  if (!tableRows.length || !activeColumns) return null;

  const columns = activeColumns.filter(({ kind }) => kind !== "balance");
  const kinds = columns.map(({ kind }) => kind);
  if (!kinds.includes("debit") && !kinds.includes("credit") && !kinds.includes("type")) {
    const amountIndex = kinds.indexOf("amount");
    const hasSignedAmount = tableRows.some(
      (row) => parseAmountDetails(row[amountIndex])?.signed
    );
    if (!hasSignedAmount) throw unsupportedPdfLayoutError();
  }

  return {
    headers: columns.map(({ kind }) => PDF_HEADER_LABELS[kind]),
    rows: tableRows,
  };
}

const PDF_DATE_PATTERN =
  /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i;
const PDF_AMOUNT_PATTERN =
  /(?:\(\s*)?(?:[-−+]\s*)?(?:[$€£₽]\s*)?\d+(?:[  .,']\d{3})*[.,]\d{2}(?!\d)(?:\s*(?:USD|EUR|RON|RUB|UAH|GBP|руб\.?|р\.|lei)(?![a-zа-я]))?(?:\s*\))?(?:-(?!\d)|\s*(?<![a-z])(?:DR|CR|Dt|Ct)(?![a-z])\.?)?|(?:[-−+]\s*)?[$€£₽]\s*\d+(?:[.,]\d+)*/gi;

export function parsePdfTextLines(lines) {
  const headers = ["Date", "Description", "Amount"];
  const rows = [];

  lines.forEach((line) => {
    const dateMatch = line.text.match(PDF_DATE_PATTERN);
    if (!dateMatch) return;

    const remainder = line.text.replace(dateMatch[0], " ");
    const amounts = [...remainder.matchAll(PDF_AMOUNT_PATTERN)];
    if (amounts.length !== 1) return;

    const description = remainder.replace(PDF_AMOUNT_PATTERN, " ").replace(/\s+/g, " ").trim();
    if (!description || isBalanceOrTotalLine(description)) return;
    rows.push([dateMatch[0], description, amounts[0][0].trim()]);
  });

  // Without any sign or debit/credit marker every row would be guessed as income.
  if (rows.length && !rows.some((row) => parseAmountDetails(row[2])?.signed)) {
    throw unsupportedPdfLayoutError();
  }

  return { headers, rows };
}

/**
 * Pure part of PDF import: takes the text-content items of each page
 * (pdfjs `getTextContent().items`) and returns `{ headers, rows, source }`.
 */
export function parsePdfTextContent(pageItems) {
  const pages = pageItems.map((items) => getPdfLines(items));
  const allLines = pages.flat();

  const pdfText = allLines.map((line) => line.text).join(" ").toLowerCase();
  if (
    /initial amount balance/.test(pdfText) &&
    /final amount balance/.test(pdfText) &&
    /operation date/.test(pdfText) &&
    /value date/.test(pdfText)
  ) {
    throw unsupportedPdfLayoutError();
  }

  const table = extractPdfTable(pages);
  if (table) return { ...table, source: "pdf" };

  const fallback = parsePdfTextLines(allLines);
  if (!fallback.rows.length) {
    if (!allLines.length) {
      throw new Error("This PDF has no selectable text. Scanned PDFs need OCR and cannot be imported yet.");
    }
    throw new Error("Could not recognize transactions in this PDF. Check that it contains a text-based transaction table.");
  }

  return { ...fallback, source: "pdf" };
}

export async function parsePdfStatement(file) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const document = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  const pageItems = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pageItems.push(content.items);
  }

  return parsePdfTextContent(pageItems);
}

// ---------------------------------------------------------------------------
// Column detection
// ---------------------------------------------------------------------------

function normalizeHeader(value) {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "").replace(/['’]/g, "");
}

// Too short/generic to match as prefixes ("Value date", "Current balance", "Summary", "Name of bank").
const NON_PREFIX_ALIASES = new Set(["value", "curr", "sum", "name", "tip"]);
const DATE_OR_BALANCE_HEADER = /date|дата|datum|balance|остаток|saldo|solde|(?<![a-z])sold(?![a-z])/i;

function findColumn(headers, aliases, { allowDateOrBalance = false } = {}) {
  const candidates = headers
    .map((header, index) => ({
      index,
      raw: String(header || "").trim().toLowerCase(),
      normalized: normalizeHeader(String(header || "")),
    }))
    .filter(({ raw }) => allowDateOrBalance || !DATE_OR_BALANCE_HEADER.test(raw));

  // 1. Exact matches across all headers, in alias priority order.
  for (const alias of aliases) {
    const exact = candidates.find(({ normalized }) => normalized === alias);
    if (exact) return exact.index;
  }

  // 2. Prefix matches ("Amount (EUR)"), skipping short ambiguous aliases.
  const prefixAliases = aliases.filter((alias) => !NON_PREFIX_ALIASES.has(alias));
  const prefix = candidates.find(({ normalized }) =>
    prefixAliases.some((alias) => normalized.startsWith(alias))
  );
  if (prefix) return prefix.index;

  // 3. Whole-word matches ("Name / Description").
  const word = candidates.find(({ raw }) => {
    const words = raw.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return aliases.some((alias) => words.includes(alias));
  });
  return word ? word.index : -1;
}

export function detectCsvColumns(headers) {
  const debitIndex = findColumn(headers, ["debit", "withdrawal", "outflow", "дебет", "списание", "расход"]);
  let creditIndex = findColumn(headers, ["credit", "deposit", "inflow", "кредит", "зачисление", "поступление", "пополнение", "приход", "доход"]);
  if (creditIndex === debitIndex) creditIndex = -1;

  return {
    dateIndex: findColumn(
      headers,
      [
        "date",
        "transactiondate",
        "bookingdate",
        "posteddate",
        "valuedate",
        "transactioncompletiondate",
        "completiondate",
        "operationdate",
        "дата",
        "data",
        "datatranzactiei",
        "dataoperatiunii",
      ],
      { allowDateOrBalance: true }
    ),
    descriptionIndex: findColumn(headers, [
      "description",
      "details",
      "memo",
      "narrative",
      "payee",
      "merchant",
      "transactiondescription",
      "transactiondetails",
      "transactionsdetails",
      "operationdetails",
      "name",
      "описание",
      "назначение",
      "получатель",
      "операция",
      "descriere",
      "detalii",
    ]),
    amountIndex: findColumn(headers, ["amount", "sum", "value", "сумма", "suma"]),
    debitIndex,
    creditIndex,
    typeIndex: findColumn(headers, ["type", "direction", "transactiontype", "тип", "видоперации", "tip"]),
    categoryIndex: findColumn(headers, ["category", "категория", "categorie"]),
    currencyIndex: findColumn(headers, ["currency", "currencycode", "curr", "валюта", "valuta", "moneda"]),
    // Currency named in a header such as "Amount (EUR)", per column index.
    headerCurrencies: headers.map((header) => detectCurrency(header)),
  };
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------

function inferCategory(description, type) {
  const normalized = description.toLowerCase();
  if (type === "income") {
    if (/salary|payroll|wage|salari|зарплат|remunerat/.test(normalized)) return "Salary";
    if (/freelance|contract|фриланс|prestari servicii/.test(normalized)) return "Freelance";
    if (/invest|dividend|interest|dob[aâ]nd|инвест|дивиденд/.test(normalized)) return "Investment";
    if (/gift|cadou|donat|подар/.test(normalized)) return "Gift";
    return "Other";
  }

  if (/rent|mortgage|housing|utilities?|electricity|water bill|internet bill|enel|engie|hidroelectrica|gaze|chirie|locuin|utility|аренд|жиль|коммунал/.test(normalized)) {
    return "Housing";
  }
  if (/food|grocery|groceries|restaurant|cafe|supermarket|lidl|kaufland|carrefour|profi|mega[\s-]*image|penny|auchan|selgros|bringo|glovo|tazz|mcdonald|kfc|pizza|alimente|продукт|ресторан|кафе/.test(normalized)) {
    return "Food & groceries";
  }
  if (/shopping|clothing|fashion|shop\b|emag|altex|dedeman|ikea|zara|decathlon|h&m|magazin|cumpar|haine|покуп|одежд/.test(normalized)) {
    return "Shopping";
  }
  if (/transport|taxi|uber|bolt|fuel|gas|metro|bus|tram|train|parking|toll|omv|petrom|rompetrol|benzin|motorin|parcare|bilet|ровин|транспорт|такси|бензин|топлив|метро|автобус/.test(normalized)) {
    return "Transport";
  }
  return "Other";
}

function columnHasNumbers(rows, index) {
  return index >= 0 && rows.some((row) => /\d/.test(row[index] || ""));
}

export function previewCsvTransactions(rows, mapping) {
  if (mapping.dateIndex < 0) {
    return { transactions: [], skipped: rows.length, error: "Select the date column.", currencyDetected: false };
  }
  if (mapping.descriptionIndex < 0) {
    return { transactions: [], skipped: rows.length, error: "Select the description column.", currencyDetected: false };
  }
  if (mapping.amountIndex < 0 && mapping.debitIndex < 0 && mapping.creditIndex < 0) {
    return { transactions: [], skipped: rows.length, error: "Select an amount, debit, or credit column.", currencyDetected: false };
  }

  // A mapped debit/credit column without any numbers is a "Debit"/"Credit" indicator column.
  const debitIsIndicator = mapping.debitIndex >= 0 && !columnHasNumbers(rows, mapping.debitIndex);
  const creditIsIndicator = mapping.creditIndex >= 0 && !columnHasNumbers(rows, mapping.creditIndex);
  const debitIndex = debitIsIndicator ? -1 : mapping.debitIndex;
  const creditIndex = creditIsIndicator ? -1 : mapping.creditIndex;
  const indicatorIndexes = [
    debitIsIndicator ? mapping.debitIndex : -1,
    creditIsIndicator ? mapping.creditIndex : -1,
  ].filter((index) => index >= 0);

  if (mapping.amountIndex < 0 && debitIndex < 0 && creditIndex < 0) {
    return { transactions: [], skipped: rows.length, error: "Select an amount, debit, or credit column.", currencyDetected: false };
  }

  // If the amount column uses signs anywhere, the sign is authoritative for every row
  // (unsigned = income); only fully unsigned columns rely on the type/indicator columns.
  const amountColumnSigned =
    mapping.amountIndex >= 0 &&
    rows.some((row) => parseAmountDetails(row[mapping.amountIndex] || "")?.signed);
  const dateOptions = detectDateOrder(rows.map((row) => row[mapping.dateIndex] || ""));
  const headerCurrencies = Array.isArray(mapping.headerCurrencies) ? mapping.headerCurrencies : [];

  const transactions = [];
  let skipped = 0;
  let currencyDetected = true;

  rows.forEach((row, index) => {
    const description = row[mapping.descriptionIndex]?.trim() || "";
    const date = parseDate(row[mapping.dateIndex] || "", dateOptions);
    let amount = null;
    let type = null;
    let amountSource = null;

    const debit = debitIndex >= 0 ? parseAmountDetails(row[debitIndex] || "") : null;
    const credit = creditIndex >= 0 ? parseAmountDetails(row[creditIndex] || "") : null;
    if (debit?.amount && credit?.amount) {
      skipped += 1;
      return;
    }
    if (debit?.amount) {
      amount = Math.abs(debit.amount);
      type = "expense";
      amountSource = { details: debit, index: debitIndex };
    } else if (credit?.amount) {
      amount = Math.abs(credit.amount);
      type = "income";
      amountSource = { details: credit, index: creditIndex };
    }

    if (amount === null && mapping.amountIndex >= 0) {
      const details = parseAmountDetails(row[mapping.amountIndex] || "");
      if (details) {
        amount = details.amount;
        amountSource = { details, index: mapping.amountIndex };
        if (details.signed || amountColumnSigned) {
          type = amount < 0 ? "expense" : "income";
        } else {
          type =
            indicatorIndexes.map((column) => parseIndicator(row[column])).find(Boolean) ||
            (mapping.typeIndex >= 0 ? parseType(row[mapping.typeIndex] || "") : null);
        }
      }
    }

    if (amount === null || amount === 0 || !description || !date) {
      skipped += 1;
      return;
    }

    let currency = null;
    if (mapping.currencyIndex >= 0 && row[mapping.currencyIndex]?.trim()) {
      currency =
        detectCurrency(row[mapping.currencyIndex]) || normalizeCurrency(row[mapping.currencyIndex]);
    }
    currency ||= amountSource.details.currency || headerCurrencies[amountSource.index] || null;
    if (!currency) {
      currency = DEFAULT_CURRENCY;
      currencyDetected = false;
    }

    const importedCategory = row[mapping.categoryIndex]?.trim();
    transactions.push({
      id: `${Date.now()}-${index}`,
      text: description,
      amount: Math.abs(amount),
      category: importedCategory || inferCategory(description, type),
      type: type || "income",
      date,
      currency,
    });
  });

  return { transactions, skipped, error: "", currencyDetected };
}

export function getTransactionFingerprint(transaction) {
  return [
    transaction.date,
    transaction.text.trim().toLowerCase(),
    Number(transaction.amount).toFixed(2),
    transaction.type,
    getTransactionCurrency(transaction),
  ].join("|");
}
