import { api, swrLoad } from '../api.js';
import { localTodayStr, shortWeekday, esc } from '../utils.js';

function heatClass(cell) {
  if (!cell.hasSchedule || cell.percentage === 0) return '';
  if (cell.percentage < 40) return 'heat-1';
  if (cell.percentage < 70) return 'heat-2';
  if (cell.percentage < 100) return 'heat-3';
  return 'heat-4';
}

function renderTrendSvg(trend) {
  if (!trend || trend.length === 0) {
    return '<div class="empty-state">Not enough data yet.</div>';
  }
  const w = 600;
  const h = 155;
  const padL = 28;
  const padR = 10;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const stepX = trend.length > 1 ? plotW / (trend.length - 1) : plotW;

  const toX = (i) => +(padL + i * stepX).toFixed(1);
  const toY = (pct) => +(padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH).toFixed(1);

  const dailyPts = trend.map((d, i) => `${toX(i)},${toY(d.percentage)}`).join(' ');
  const avgPts = trend.map((d, i) => `${toX(i)},${toY(d.rollingAvg)}`).join(' ');
  const areaPts = `${toX(0)},${toY(0)} ${dailyPts} ${toX(trend.length - 1)},${toY(0)}`;
  const y80 = toY(80);
  const y50 = toY(50);

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;overflow:visible">
      <line x1="${padL}" y1="${toY(100)}" x2="${w - padR}" y2="${toY(100)}" stroke="#252f42" stroke-width="1" />
      <line x1="${padL}" y1="${y80}" x2="${w - padR}" y2="${y80}" stroke="#22c55e" stroke-opacity="0.35" stroke-dasharray="4 4" stroke-width="1" />
      <line x1="${padL}" y1="${y50}" x2="${w - padR}" y2="${y50}" stroke="#252f42" stroke-width="1" />
      <line x1="${padL}" y1="${toY(0)}" x2="${w - padR}" y2="${toY(0)}" stroke="#252f42" stroke-width="1" />

      <text x="0" y="${toY(100) + 3}" fill="#8b949e" font-size="9">100</text>
      <text x="4" y="${y80 + 3}" fill="#22c55e" font-size="9">80%</text>
      <text x="4" y="${y50 + 3}" fill="#8b949e" font-size="9">50</text>
      <text x="10" y="${toY(0) + 3}" fill="#8b949e" font-size="9">0</text>

      <polygon points="${areaPts}" fill="rgba(59,130,246,0.12)" />
      <polyline fill="none" stroke="#3b82f6" stroke-width="1.8" points="${dailyPts}" />
      <polyline fill="none" stroke="#22c55e" stroke-width="2.4" points="${avgPts}" />

      ${trend
        .map(
          (d, i) => `
        <circle cx="${toX(i)}" cy="${toY(d.percentage)}" r="3" fill="${d.hasSchedule ? '#3b82f6' : '#334155'}">
          <title>${d.date}: ${d.hasSchedule ? `${d.percentage}%` : 'No schedule'} (7d avg: ${d.rollingAvg}%)</title>
        </circle>`
        )
        .join('')}

      <text x="${padL}" y="${h - 4}" fill="#8b949e" font-size="9">${trend[0].date.slice(5)}</text>
      <text x="${w - padR}" y="${h - 4}" text-anchor="end" fill="#8b949e" font-size="9">${trend[trend.length - 1].date.slice(5)}</text>
    </svg>`;
}

function stateBadgeClass(state) {
  if (state === 'healthy') return 'badge-green';
  if (state === 'recovering') return 'badge-low';
  if (state === 'at risk') return 'badge-medium';
  return 'badge-high';
}

function fmtMins(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function renderGoalRingSvg(pct) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct || 0));
  const offset = +(c - (clamped / 100) * c).toFixed(1);
  const color = clamped >= 80 ? '#22c55e' : clamped >= 40 ? '#3b82f6' : '#f59e0b';
  return `
    <svg width="60" height="60" viewBox="0 0 60 60" style="flex-shrink:0">
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="#252f42" stroke-width="5.5" />
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="${color}" stroke-width="5.5"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset}"
        stroke-linecap="round" transform="rotate(-90 30 30)" />
      <text x="30" y="34" text-anchor="middle" fill="#e6edf3" font-size="12" font-weight="700" font-family="ui-monospace, monospace">${clamped}%</text>
    </svg>`;
}

function pictographColor(state) {
  if (state === 'all') return '#22c55e';
  if (state === 'partial') return '#f59e0b';
  if (state === 'miss') return 'rgba(239, 68, 68, 0.55)';
  return '#181f2e';
}

function renderTimeChartSvg(item) {
  const logs = item.logs || [];
  if (logs.length === 0) {
    return '<div class="empty-state">Check in on this habit to start plotting your time trend.</div>';
  }

  const allMins = logs.map((l) => l.minutes);
  if (item.targetMinutes !== null) allMins.push(item.targetMinutes);
  const minVal = Math.max(0, Math.min(...allMins) - 30);
  const maxVal = Math.min(1440, Math.max(...allMins) + 30);
  const span = Math.max(30, maxVal - minVal);

  const w = 600;
  const h = 150;
  const padL = 36;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const stepX = logs.length > 1 ? plotW / (logs.length - 1) : plotW / 2;

  const toX = (i) => +(padL + (logs.length === 1 ? plotW / 2 : i * stepX)).toFixed(1);
  // Earlier time higher on chart (or lower? lower Y = earlier is intuitive like a clock!)
  const toY = (m) => +(padT + ((m - minVal) / span) * plotH).toFixed(1);

  const pts = logs.map((l, i) => `${toX(i)},${toY(l.minutes)}`).join(' ');
  const midVal = Math.round((minVal + maxVal) / 2);

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;overflow:visible">
      <line x1="${padL}" y1="${toY(minVal)}" x2="${w - padR}" y2="${toY(minVal)}" stroke="#252f42" stroke-width="1" />
      <line x1="${padL}" y1="${toY(midVal)}" x2="${w - padR}" y2="${toY(midVal)}" stroke="#252f42" stroke-width="1" />
      <line x1="${padL}" y1="${toY(maxVal)}" x2="${w - padR}" y2="${toY(maxVal)}" stroke="#252f42" stroke-width="1" />

      <text x="0" y="${toY(minVal) + 3}" fill="#8b949e" font-size="9">${fmtMins(minVal)}</text>
      <text x="0" y="${toY(midVal) + 3}" fill="#8b949e" font-size="9">${fmtMins(midVal)}</text>
      <text x="0" y="${toY(maxVal) + 3}" fill="#8b949e" font-size="9">${fmtMins(maxVal)}</text>

      ${
        item.targetMinutes !== null
          ? `<line x1="${padL}" y1="${toY(item.targetMinutes)}" x2="${w - padR}" y2="${toY(item.targetMinutes)}" stroke="#22c55e" stroke-opacity="0.6" stroke-dasharray="4 4" stroke-width="1.2" />`
          : ''
      }
      ${logs.length > 1 ? `<polyline fill="none" stroke="#3b82f6" stroke-width="2" points="${pts}" />` : ''}
      ${logs
        .map((l, i) => {
          const onTarget = item.targetMinutes !== null ? l.minutes <= item.targetMinutes : true;
          return `
            <circle cx="${toX(i)}" cy="${toY(l.minutes)}" r="3.5" fill="${onTarget ? '#22c55e' : '#f59e0b'}">
              <title>${l.date}: ${l.time}${item.target_time ? ` (Target: ${item.target_time})` : ''}</title>
            </circle>`;
        })
        .join('')}

      <text x="${padL}" y="${h - 4}" fill="#8b949e" font-size="9">${logs[0].date.slice(5)}</text>
      <text x="${w - padR}" y="${h - 4}" text-anchor="end" fill="#8b949e" font-size="9">${logs[logs.length - 1].date.slice(5)}</text>
    </svg>`;
}

export async function renderAnalytics(container) {
  const today = localTodayStr();
  try {
    await swrLoad(
      container,
      `/analytics?date=${encodeURIComponent(today)}`,
      () => api.analytics(today),
      (data) => {
        container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Analytics &amp; Performance</h1>
          <p class="page-subtitle">Last 30 days consistency &amp; execution metrics</p>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Overall Consistency</div>
          <div class="kpi-value num">${data.overallConsistency}%</div>
          <div class="kpi-sub">ToDos on-time: ${data.todoOnTimeRate !== null && data.todoOnTimeRate !== undefined ? `${data.todoOnTimeRate}%` : '—'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Best Performing</div>
          <div class="kpi-value" style="font-size:17px">${data.bestHabit ? esc(data.bestHabit.name) : '—'}</div>
          <div class="kpi-sub">${data.bestHabit ? `${data.bestHabit.rate}% completion` : 'No data yet'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Weakest Habit</div>
          <div class="kpi-value" style="font-size:17px">${data.weakestHabit ? esc(data.weakestHabit.name) : '—'}</div>
          <div class="kpi-sub">${data.weakestHabit ? `${data.weakestHabit.rate}% completion` : 'No data yet'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Weekly Tasks Done</div>
          <div class="kpi-value num">${data.tasksCompletedThisWeek}</div>
          <div class="kpi-sub">Streak: ${data.currentStreak}d (Best ${data.longestStreak}d)</div>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">30-Day Consistency Trend</h2>
            <div style="display:flex;gap:10px;font-size:11px;color:var(--muted)">
              <span><span style="color:#3b82f6">●</span> Daily</span>
              <span><span style="color:#22c55e">●</span> 7d Avg</span>
            </div>
          </div>
          ${renderTrendSvg(data.dailyTrend30)}
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">30-Day Execution Breakdown</h2>
            <span class="badge mono">${data.consistencyBreakdown?.totalDays || 0} scheduled days</span>
          </div>
          ${(() => {
            const b = data.consistencyBreakdown || { totalDays: 0, perfectDays: 0, partialDays: 0, missedDays: 0 };
            if (b.totalDays === 0) return '<div class="empty-state">No scheduled days in the last 30 days.</div>';
            const pPerf = Math.round((b.perfectDays / b.totalDays) * 100);
            const pPart = Math.round((b.partialDays / b.totalDays) * 100);
            const pMiss = Math.max(0, 100 - pPerf - pPart);
            return `
              <div style="display:flex;height:16px;border-radius:999px;overflow:hidden;background:var(--bg);margin:14px 0 18px">
                <div style="width:${pPerf}%;background:var(--green)" title="Perfect: ${b.perfectDays}d"></div>
                <div style="width:${pPart}%;background:var(--amber)" title="Partial: ${b.partialDays}d"></div>
                <div style="width:${pMiss}%;background:var(--red)" title="Missed: ${b.missedDays}d"></div>
              </div>
              <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:0">
                <div class="kpi-card" style="padding:10px 12px">
                  <div class="kpi-label" style="color:var(--green)">Perfect (100%)</div>
                  <div class="kpi-value num" style="font-size:20px">${b.perfectDays}d</div>
                  <div class="kpi-sub">${pPerf}%</div>
                </div>
                <div class="kpi-card" style="padding:10px 12px">
                  <div class="kpi-label" style="color:var(--amber)">Partial (1–99%)</div>
                  <div class="kpi-value num" style="font-size:20px">${b.partialDays}d</div>
                  <div class="kpi-sub">${pPart}%</div>
                </div>
                <div class="kpi-card" style="padding:10px 12px">
                  <div class="kpi-label" style="color:var(--red)">Missed (0%)</div>
                  <div class="kpi-value num" style="font-size:20px">${b.missedDays}d</div>
                  <div class="kpi-sub">${pMiss}%</div>
                </div>
              </div>`;
          })()}
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Weekly Completion Bar Chart</h2>
          </div>
          <div class="bar-chart">
            ${data.weeklyChart
              .map(
                (d) => `
              <div class="bar-col" title="${d.date}: ${d.percentage}%">
                <div class="bar-wrap">
                  <div class="bar-fill ${d.percentage === 100 && d.total > 0 ? 'full' : ''}" style="height:${d.percentage}%"></div>
                </div>
                <span class="bar-label">${esc(shortWeekday(d.date))}</span>
              </div>`
              )
              .join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">4-Week Consistency Trend</h2>
          </div>
          <div class="bar-chart" style="grid-template-columns:repeat(4,minmax(0,1fr))">
            ${data.monthlyWeeksChart
              .map(
                (w) => `
              <div class="bar-col" title="Week of ${w.label}: ${w.percentage}%">
                <div class="bar-wrap">
                  <div class="bar-fill ${w.percentage >= 80 ? 'full' : ''}" style="height:${w.percentage}%"></div>
                </div>
                <span class="bar-label mono">${esc(w.label)}</span>
              </div>`
              )
              .join('')}
          </div>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Individual Habit Performance (30d)</h2>
          </div>
          <div class="item-list">
            ${
              data.habitPerformance.length === 0
                ? '<div class="empty-state">No active habits to analyze.</div>'
                : data.habitPerformance
                    .map(
                      (h) => `
                  <div style="padding:6px 0">
                    <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                      <span style="font-weight:500">${esc(h.name)}</span>
                      <span class="mono muted">${h.rate}% · Streak ${h.currentStreak}d</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${h.rate >= 80 ? '' : 'accent'}" style="width:${h.rate}%"></div>
                    </div>
                  </div>`
                    )
                    .join('')
            }
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">12-Week Execution Heatmap</h2>
          </div>
          <div class="heatmap-grid">
            ${data.heatmap
              .map(
                (c) =>
                  `<div class="heat-cell ${heatClass(c)}" title="${c.date}: ${c.hasSchedule ? `${c.percentage}%` : 'No schedule'}"></div>`
              )
              .join('')}
          </div>
        </section>
      </div>

      <section class="card" style="margin-bottom:16px">
        <div class="card-header">
          <h2 class="card-title">Time-Tracked Habits (Check-In Time)</h2>
          <span class="muted" style="font-size:12px">Last 30 days exact check-in times</span>
        </div>
        ${
          !data.timeTrackedHabits || data.timeTrackedHabits.length === 0
            ? '<div class="empty-state">No time-tracked habits yet. Edit a habit (e.g. Wake Up) and enable "Log exact check-in time".</div>'
            : `<div class="item-list" style="gap:14px">
                ${data.timeTrackedHabits
                  .map(
                    (th) => `
                  <div class="item-row" style="flex-direction:column;align-items:stretch;gap:12px">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                      <strong>${esc(th.name)}</strong>
                      ${th.target_time ? `<span class="badge badge-green mono">Target: ${esc(th.target_time)}</span>` : ''}
                    </div>
                    <div class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));margin:0;gap:8px">
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Average Time</div>
                        <div class="kpi-value mono" style="font-size:18px">${th.avgTime || '—'}</div>
                      </div>
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Earliest</div>
                        <div class="kpi-value mono" style="font-size:18px">${th.earliestTime || '—'}</div>
                      </div>
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Latest</div>
                        <div class="kpi-value mono" style="font-size:18px">${th.latestTime || '—'}</div>
                      </div>
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">On-Target %</div>
                        <div class="kpi-value num" style="font-size:18px">${th.onTimeRate !== null ? `${th.onTimeRate}%` : '—'}</div>
                      </div>
                    </div>
                    ${renderTimeChartSvg(th)}
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </section>

      <section class="card" style="margin-bottom:16px">
        <div class="card-header">
          <h2 class="card-title">Atomic Habit System Evaluations</h2>
          <span class="muted" style="font-size:12px">Multi-dimensional health &amp; recovery diagnostics</span>
        </div>
        ${
          !data.habitEvaluations || data.habitEvaluations.length === 0
            ? '<div class="empty-state">No habits configured with an Atomic Version or Anchor Cue yet. Edit a habit to add one.</div>'
            : `<div class="item-list" style="gap:12px">
                ${data.habitEvaluations
                  .map(
                    (ev) => `
                  <div class="item-row" style="flex-direction:column;align-items:stretch;gap:10px">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                      <div>
                        <strong>${esc(ev.habit_name)}</strong>
                        ${ev.anchor_cue ? `<span class="muted" style="font-size:12px;margin-left:8px">Cue: ${esc(ev.anchor_cue)}</span>` : ''}
                      </div>
                      <span class="badge ${stateBadgeClass(ev.systemHealthState)}">${esc(ev.systemHealthState.toUpperCase())}</span>
                    </div>
                    <div class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));margin:0;gap:8px">
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Momentum</div>
                        <div class="kpi-value num" style="font-size:18px">${ev.momentum}</div>
                        <div class="kpi-sub">Half-life: ${ev.half_life_days}d</div>
                      </div>
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Consistency</div>
                        <div class="kpi-value num" style="font-size:18px">${ev.consistency !== null ? `${ev.consistency}%` : '—'}</div>
                        <div class="kpi-sub">Rhythmicity</div>
                      </div>
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Initiation Rate</div>
                        <div class="kpi-value num" style="font-size:18px">${ev.initiationRate}%</div>
                        <div class="kpi-sub">Full: ${ev.fullRate}%</div>
                      </div>
                      <div class="kpi-card" style="padding:8px 10px">
                        <div class="kpi-label">Identity Votes</div>
                        <div class="kpi-value num" style="font-size:18px">${ev.identitySignal.totalVotes}</div>
                        <div class="kpi-sub">Trend: ${esc(ev.identitySignal.trend)}</div>
                      </div>
                    </div>
                    <div style="font-size:12.5px;line-height:1.45">
                      <div><span class="muted">Diagnosis:</span> ${esc(ev.diagnosis)}</div>
                      <div style="margin-top:3px;color:#93c5fd"><strong>Recovery Action:</strong> ${esc(ev.recoveryAction)}</div>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Goal Progress &amp; Execution Pictographs</h2>
          <span class="muted" style="font-size:12px">14-day habit execution &amp; target pace</span>
        </div>
        ${
          data.goals.length === 0
            ? '<div class="empty-state">No active goals yet.</div>'
            : `<div class="grid-2" style="margin-bottom:0">
                ${data.goals
                  .map(
                    (g) => `
                  <div class="item-row" style="align-items:flex-start;gap:14px;padding:14px">
                    ${renderGoalRingSvg(g.displayScore)}
                    <div style="min-width:0;flex:1">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
                        <strong style="font-size:14px">${esc(g.title)}</strong>
                        ${
                          g.daysLeft !== null
                            ? `<span class="badge mono">${g.daysLeft >= 0 ? `${g.daysLeft}d left` : `${Math.abs(g.daysLeft)}d overdue`}</span>`
                            : ''
                        }
                      </div>
                      <div class="muted" style="font-size:12px;margin-bottom:8px">
                        ${
                          g.totalMilestones > 0
                            ? `Milestones: ${g.completedMilestones}/${g.totalMilestones} · `
                            : ''
                        }
                        30d Habit Consistency: <strong style="color:var(--text)">${g.habitConsistency}%</strong> · ★ ${g.totalHabitReps} reps
                      </div>
                      <div style="display:flex;gap:4px;margin-bottom:8px" title="Last 14 days">
                        ${(g.last14Days || [])
                          .map(
                            (d) =>
                              `<span style="flex:1;height:10px;border-radius:3px;background:${pictographColor(d.state)};border:1px solid var(--border)" title="${d.date}: ${d.state}"></span>`
                          )
                          .join('')}
                      </div>
                      ${
                        (g.linkedHabitNames || []).length > 0
                          ? `<div style="display:flex;flex-wrap:wrap;gap:4px">
                              ${g.linkedHabitNames
                                .map((n) => `<span class="badge">${esc(n)}</span>`)
                                .join('')}
                             </div>`
                          : '<div class="muted" style="font-size:11.5px">No habits linked yet</div>'
                      }
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </section>
    `;
      },
      'Calculating analytics…'
    );
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
