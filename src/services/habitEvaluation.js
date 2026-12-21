const { addDays } = require('../utils/dates');
const { isHabitScheduledOnDate } = require('./habitStats');

/**
 * Evaluates a habit's system health across 6 behavioral-science dimensions:
 * systemHealthState, consistency (rhythmicity), momentum (half-life decay),
 * initiationRate, identitySignal, and system diagnosis + recoveryAction.
 */
function evaluateHabitSystem(habit, typeMap, refDateStr) {
  const halfLife = Math.min(14, Math.max(1, Number(habit.half_life_days) || 3));
  const decay = Math.pow(0.5, 1 / halfLife);
  const start = habit.start_date <= refDateStr ? habit.start_date : refDateStr;

  // 1. Lifetime momentum & identity votes
  let momentum = 0;
  let totalVotes = 0;
  const allScheduled = [];

  let cur = start;
  while (cur <= refDateStr) {
    if (isHabitScheduledOnDate(habit, cur)) {
      const cType = typeMap.get(cur) || null;
      const status = cType === 'full' ? 'full' : cType === 'atomic' ? 'atomic' : 'miss';
      const atomicDone = status === 'full' || status === 'atomic';

      allScheduled.push({ date: cur, status, atomic_done: atomicDone });

      if (status === 'full') {
        totalVotes++;
        momentum = momentum + (100 - momentum) * 0.28;
      } else if (status === 'atomic') {
        totalVotes++;
        momentum = momentum + (100 - momentum) * 0.16;
      } else if (cur < refDateStr) {
        // Only decay on closed days (don't penalize today before the day ends)
        momentum = momentum * decay;
      }
    }
    cur = addDays(cur, 1);
  }

  // 2. Recent 30-day window
  const windowStart = addDays(refDateStr, -29);
  const recentLogs = allScheduled.filter((l) => l.date >= windowStart);
  const closedLogs = recentLogs.filter((l) => l.date < refDateStr || l.atomic_done);

  // Initiation rate & full rate
  const initiatedCount = closedLogs.filter((l) => l.atomic_done).length;
  const fullCount = closedLogs.filter((l) => l.status === 'full').length;
  const initiationRate =
    closedLogs.length > 0 ? Math.round((initiatedCount / closedLogs.length) * 100) : 0;
  const fullRate = closedLogs.length > 0 ? Math.round((fullCount / closedLogs.length) * 100) : 0;

  // 3. Consistency (rhythmicity = regularity of gaps between completions, not raw volume)
  let consistency = null;
  if (closedLogs.length >= 3) {
    const doneIndices = [];
    closedLogs.forEach((l, idx) => {
      if (l.atomic_done) doneIndices.push(idx);
    });
    if (doneIndices.length >= 2) {
      const gaps = [];
      for (let i = 1; i < doneIndices.length; i++) {
        gaps.push(doneIndices[i] - doneIndices[i - 1]);
      }
      const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const variance =
        gaps.reduce((a, g) => a + Math.pow(g - meanGap, 2), 0) / gaps.length;
      const stdDev = Math.sqrt(variance);
      // Penalize irregular gaps AND huge average gaps (>2 scheduled days)
      const regularity = Math.max(0, 1 - stdDev / Math.max(1, meanGap));
      const cadence = Math.min(1, 1.5 / Math.max(1, meanGap));
      consistency = Math.round(regularity * cadence * 100);
    } else {
      consistency = 0;
    }
  }

  // 4. Identity signal (recent 7d vs prior 7d)
  const sevenAgo = addDays(refDateStr, -6);
  const fourteenAgo = addDays(refDateStr, -13);
  const votesLast7 = allScheduled.filter((l) => l.date >= sevenAgo && l.atomic_done).length;
  const votesPrev7 = allScheduled.filter(
    (l) => l.date >= fourteenAgo && l.date < sevenAgo && l.atomic_done
  ).length;
  const identityTrend =
    votesLast7 > votesPrev7 ? 'rising' : votesLast7 < votesPrev7 ? 'falling' : 'flat';

  // 5. System Health State (Never Miss Twice + recovery)
  let systemHealthState = 'healthy';
  let consecutiveMisses = 0;
  for (let i = closedLogs.length - 1; i >= 0; i--) {
    if (!closedLogs[i].atomic_done) consecutiveMisses++;
    else break;
  }

  if (consecutiveMisses >= 2) {
    systemHealthState = 'needs intervention';
  } else if (consecutiveMisses === 1) {
    systemHealthState = 'at risk';
  } else if (closedLogs.length >= 2) {
    const recentTail = closedLogs.slice(-4, -1);
    if (recentTail.some((l) => !l.atomic_done)) {
      systemHealthState = 'recovering';
    }
  }

  // 6. System Diagnosis & Concrete Recovery Action
  const atomicLabel = habit.atomic_version || `2-minute version of ${habit.name}`;
  const cuePhrase = habit.anchor_cue ? ` (${habit.anchor_cue})` : '';
  let brokenLink = 'none';
  let diagnosis = 'System is running steadily. Keep protecting the initiation cue.';
  let recoveryAction = `Continue your standard routine${cuePhrase}.`;

  if (systemHealthState === 'needs intervention') {
    if (!habit.anchor_cue) {
      brokenLink = 'cue_presence';
      diagnosis = `${consecutiveMisses} consecutive misses detected and no anchor cue is set. Without a reliable trigger, initiation depends on willpower.`;
      recoveryAction = `Set an anchor cue and complete only "${atomicLabel}" today.`;
    } else if (initiationRate < 50) {
      brokenLink = 'ease_of_initiation';
      diagnosis = `${consecutiveMisses} consecutive misses with ${initiationRate}% initiation. Friction is too high to start.`;
      recoveryAction = `Ignore the full target today — just do "${atomicLabel}" ${habit.anchor_cue}.`;
    } else {
      brokenLink = 'never_miss_twice';
      diagnosis = `System slipped into ${consecutiveMisses} consecutive misses after earlier consistency. Momentum is decaying.`;
      recoveryAction = `Break the miss chain today with "${atomicLabel}" ${habit.anchor_cue}.`;
    }
  } else if (systemHealthState === 'at risk') {
    brokenLink = 'never_miss_twice';
    diagnosis = 'Single miss on the last scheduled day. One miss is minor, but a second miss begins breaking the habit.';
    recoveryAction = `Never miss twice: initiate "${atomicLabel}"${cuePhrase} today.`;
  } else if (systemHealthState === 'recovering') {
    brokenLink = 'stabilizing';
    diagnosis = 'You recovered after a recent miss, keeping the habit system alive.';
    recoveryAction = `Repeat "${atomicLabel}"${cuePhrase} on your next scheduled day to lock in recovery.`;
  } else if (initiationRate >= 60 && fullRate < 40) {
    brokenLink = 'appeal_scaling';
    diagnosis = `Strong initiation (${initiationRate}%), but full completion is ${fullRate}%. You are showing up, though scaling past the atomic step is hard.`;
    recoveryAction = `Keep "${atomicLabel}" automatic, then add 1 extra minute once started.`;
  }

  return {
    habit_id: habit.id,
    habit_name: habit.name,
    atomic_version: habit.atomic_version,
    anchor_cue: habit.anchor_cue,
    half_life_days: halfLife,
    systemHealthState,
    consecutiveMisses,
    consistency,
    momentum: Math.round(momentum),
    initiationRate,
    fullRate,
    identitySignal: {
      totalVotes,
      recentVotes14d: votesLast7 + votesPrev7,
      trend: identityTrend,
    },
    brokenLink,
    diagnosis,
    recoveryAction,
  };
}

module.exports = { evaluateHabitSystem };
