const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function isValidDateStr(str) {
  if (typeof str !== 'string' || !DATE_RE.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidMonthStr(str) {
  if (typeof str !== 'string' || !MONTH_RE.test(str)) return false;
  const [y, m] = str.split('-').map(Number);
  return y >= 1970 && y <= 2100 && m >= 1 && m <= 12;
}

function parseDateUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUTC(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, delta) {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatDateUTC(dt);
}

function diffDays(startStr, endStr) {
  const ms = parseDateUTC(endStr).getTime() - parseDateUTC(startStr).getTime();
  return Math.round(ms / 86400000);
}

// 0 = Sunday, 1 = Monday, ..., 6 = Saturday
function getWeekday(dateStr) {
  return parseDateUTC(dateStr).getUTCDay();
}

// Returns Monday-based week range [monday, sunday]
function getWeekRange(dateStr) {
  const day = getWeekday(dateStr);
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const start = addDays(dateStr, diffToMonday);
  const end = addDays(start, 6);
  return { start, end };
}

function getMonthRange(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const start = `${monthStr}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${monthStr}-${String(lastDay).padStart(2, '0')}`;
  return { start, end, daysInMonth: lastDay };
}

function getDateRangeArray(startStr, endStr) {
  const result = [];
  let cur = startStr;
  while (cur <= endStr) {
    result.push(cur);
    cur = addDays(cur, 1);
  }
  return result;
}

function todayUTC() {
  return formatDateUTC(new Date());
}

module.exports = {
  isValidDateStr,
  isValidMonthStr,
  parseDateUTC,
  formatDateUTC,
  addDays,
  diffDays,
  getWeekday,
  getWeekRange,
  getMonthRange,
  getDateRangeArray,
  todayUTC,
};
