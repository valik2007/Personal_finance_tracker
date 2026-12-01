function localDateInputValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

// `anchorDay` is the reminder's original day of month, so a payment due on the 31st goes
// Jan 31 → Feb 28 → Mar 31 instead of sticking to the 28th after February.
export function advanceRecurringDate(value, frequency, anchorDay) {
  const [year, month, day] = value.split("-").map(Number);
  const targetDay = anchorDay || day;
  const date = new Date(year, month - 1, day);
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  if (frequency === "weekly") {
    date.setDate(date.getDate() + 7);
  } else if (frequency === "monthly") {
    date.setDate(1);
    date.setMonth(date.getMonth() + 1);
    date.setDate(Math.min(targetDay, daysIn(date.getFullYear(), date.getMonth())));
  } else {
    date.setDate(1);
    date.setFullYear(date.getFullYear() + 1);
    date.setDate(Math.min(targetDay, daysIn(date.getFullYear(), date.getMonth())));
  }
  return localDateInputValue(date);
}

