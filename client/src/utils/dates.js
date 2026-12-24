export const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const indicatorColors = { all: 'bg-emerald-400', partial: 'bg-amber-400', none: 'bg-red-400', unscheduled: 'bg-line', future: 'bg-line' };

export function localTodayStr(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

export function localTimeStr(now = new Date()) {
  return [now.getHours(), now.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':');
}

export function parseDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDays(date, amount) {
  const day = parseDate(date);
  day.setDate(day.getDate() + amount);
  return localTodayStr(day);
}

export function shiftMonth(month, amount) {
  const date = parseDate(`${month}-01`);
  date.setMonth(date.getMonth() + amount);
  return localTodayStr(date).slice(0, 7);
}

export function formatDate(date) {
  return parseDate(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function weekDates(date) {
  const sunday = addDays(date, -parseDate(date).getDay());
  return weekdays.map((_, index) => addDays(sunday, index));
}
