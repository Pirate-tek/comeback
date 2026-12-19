const {
  addDays,
  diffDays,
  getWeekday,
  getWeekRange,
  getMonthRange,
  getDateRangeArray,
} = require('../utils/dates');

function parseFrequencyDays(habit) {
  if (Array.isArray(habit.frequency_days)) return habit.frequency_days;
  try {
    const parsed = JSON.parse(habit.frequency_days || '[]');
    return Array.isArray(parsed) ? parsed.map(Number) : [];
  } catch {
    return [];
  }
}

function isHabitScheduledOnDate(habit, dateStr) {
  if (dateStr < habit.start_date) return false;
  if (habit.frequency_type === 'daily') return true;
  if (habit.frequency_type === 'weekdays') {
    const days = parseFrequencyDays(habit);
    return days.includes(getWeekday(dateStr));
  }
  if (habit.frequency_type === 'every_n_days') {
    const interval = Math.max(1, Number(habit.interval_days) || 2);
    return diffDays(habit.start_date, dateStr) % interval === 0;
  }
  // custom_weekly / custom_monthly: flexible any day
  return true;
}

function isHabitScheduledStrictly(habit, dateStr) {
  if (dateStr < habit.start_date) return false;
  if (habit.frequency_type === 'daily') return true;
  if (habit.frequency_type === 'weekdays') {
    return parseFrequencyDays(habit).includes(getWeekday(dateStr));
  }
  if (habit.frequency_type === 'every_n_days') {
    const interval = Math.max(1, Number(habit.interval_days) || 2);
    return diffDays(habit.start_date, dateStr) % interval === 0;
  }
  return false;
}

function computeHabitStreaks(habit, completedDatesSet, refDateStr) {
  if (refDateStr < habit.start_date) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  if (habit.frequency_type === 'custom_weekly') {
    const target = Math.max(1, Number(habit.weekly_target) || 1);
    const startWeek = getWeekRange(habit.start_date).start;
    const endWeek = getWeekRange(refDateStr).start;

    const weeks = [];
    let w = startWeek;
    while (w <= endWeek) {
      const wEnd = addDays(w, 6);
      let count = 0;
      for (const d of getDateRangeArray(w, wEnd)) {
        if (completedDatesSet.has(d)) count++;
      }
      weeks.push({ start: w, met: count >= target });
      w = addDays(w, 7);
    }

    let longestStreak = 0;
    let run = 0;
    for (const wk of weeks) {
      if (wk.met) {
        run++;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
    }

    let currentStreak = 0;
    let idx = weeks.length - 1;
    // If current week hasn't met target yet, check from last week
    if (idx >= 0 && !weeks[idx].met) {
      idx--;
    }
    while (idx >= 0 && weeks[idx].met) {
      currentStreak++;
      idx--;
    }

    return { currentStreak, longestStreak };
  }

  if (habit.frequency_type === 'custom_monthly') {
    const target = Math.max(1, Number(habit.monthly_target) || 1);
    const startMonth = habit.start_date.slice(0, 7);
    const endMonth = refDateStr.slice(0, 7);

    const months = [];
    let [y, m] = startMonth.split('-').map(Number);
    while (`${y}-${String(m).padStart(2, '0')}` <= endMonth) {
      const mStr = `${y}-${String(m).padStart(2, '0')}`;
      const { start, end } = getMonthRange(mStr);
      let count = 0;
      for (const d of getDateRangeArray(start, end)) {
        if (completedDatesSet.has(d)) count++;
      }
      months.push({ mStr, met: count >= target });
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }

    let longestStreak = 0;
    let run = 0;
    for (const mo of months) {
      if (mo.met) {
        run++;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
    }

    let currentStreak = 0;
    let idx = months.length - 1;
    if (idx >= 0 && !months[idx].met) idx--;
    while (idx >= 0 && months[idx].met) {
      currentStreak++;
      idx--;
    }
    return { currentStreak, longestStreak };
  }

  // Daily, specific weekdays, or every_n_days
  let longestStreak = 0;
  let run = 0;
  let cur = habit.start_date;
  while (cur <= refDateStr) {
    if (isHabitScheduledOnDate(habit, cur)) {
      if (completedDatesSet.has(cur)) {
        run++;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
    }
    cur = addDays(cur, 1);
  }

  let currentStreak = 0;
  let checkDate = refDateStr;
  if (isHabitScheduledOnDate(habit, checkDate) && !completedDatesSet.has(checkDate)) {
    checkDate = addDays(checkDate, -1);
  }
  while (checkDate >= habit.start_date) {
    if (isHabitScheduledOnDate(habit, checkDate)) {
      if (completedDatesSet.has(checkDate)) {
        currentStreak++;
      } else {
        break;
      }
    }
    checkDate = addDays(checkDate, -1);
  }

  return { currentStreak, longestStreak };
}

function computeHabitRate(habit, completedDatesSet, startDateStr, endDateStr) {
  const effectiveStart = startDateStr > habit.start_date ? startDateStr : habit.start_date;
  if (effectiveStart > endDateStr) return { completed: 0, scheduled: 0, rate: null };

  if (habit.frequency_type === 'custom_weekly') {
    const days = getDateRangeArray(effectiveStart, endDateStr);
    const completed = days.filter((d) => completedDatesSet.has(d)).length;
    const weeksApprox = Math.max(1, days.length / 7);
    const scheduled = Math.max(1, Math.round(weeksApprox * (Number(habit.weekly_target) || 1)));
    const rate = Math.min(100, Math.round((completed / scheduled) * 100));
    return { completed, scheduled, rate };
  }

  if (habit.frequency_type === 'custom_monthly') {
    const days = getDateRangeArray(effectiveStart, endDateStr);
    const completed = days.filter((d) => completedDatesSet.has(d)).length;
    const monthsApprox = Math.max(1, days.length / 30);
    const scheduled = Math.max(1, Math.round(monthsApprox * (Number(habit.monthly_target) || 1)));
    const rate = Math.min(100, Math.round((completed / scheduled) * 100));
    return { completed, scheduled, rate };
  }

  let scheduled = 0;
  let completed = 0;
  let cur = effectiveStart;
  while (cur <= endDateStr) {
    if (isHabitScheduledOnDate(habit, cur)) {
      scheduled++;
      if (completedDatesSet.has(cur)) completed++;
    }
    cur = addDays(cur, 1);
  }

  const rate = scheduled > 0 ? Math.round((completed / scheduled) * 100) : null;
  return { completed, scheduled, rate };
}

function computeOverallStreak(activeHabits, completionsByHabit, refDateStr) {
  if (!activeHabits.length) return { currentStreak: 0, longestStreak: 0 };

  const earliest = activeHabits.reduce(
    (min, h) => (h.start_date < min ? h.start_date : min),
    refDateStr
  );

  function daySuccess(dateStr) {
    const scheduled = activeHabits.filter((h) => isHabitScheduledStrictly(h, dateStr));
    if (scheduled.length > 0) {
      return scheduled.every((h) => {
        const set = completionsByHabit.get(h.id);
        return set && set.has(dateStr);
      });
    }
    // Fallback if user only has custom_weekly habits
    const active = activeHabits.filter((h) => h.start_date <= dateStr);
    if (!active.length) return null;
    return active.some((h) => {
      const set = completionsByHabit.get(h.id);
      return set && set.has(dateStr);
    })
      ? true
      : null;
  }

  let longestStreak = 0;
  let run = 0;
  let cur = earliest;
  while (cur <= refDateStr) {
    const res = daySuccess(cur);
    if (res === true) {
      run++;
      if (run > longestStreak) longestStreak = run;
    } else if (res === false) {
      run = 0;
    }
    cur = addDays(cur, 1);
  }

  let currentStreak = 0;
  let check = refDateStr;
  if (daySuccess(check) === false) {
    check = addDays(check, -1);
  }
  while (check >= earliest) {
    const res = daySuccess(check);
    if (res === true) {
      currentStreak++;
    } else if (res === false) {
      break;
    }
    check = addDays(check, -1);
  }

  return { currentStreak, longestStreak };
}

module.exports = {
  parseFrequencyDays,
  isHabitScheduledOnDate,
  isHabitScheduledStrictly,
  computeHabitStreaks,
  computeHabitRate,
  computeOverallStreak,
};
