import { api } from '../api.js';
import { localTodayStr, shortWeekday, esc } from '../utils.js';

function heatClass(cell) {
  if (!cell.hasSchedule || cell.percentage === 0) return '';
  if (cell.percentage < 40) return 'heat-1';
  if (cell.percentage < 70) return 'heat-2';
  if (cell.percentage < 100) return 'heat-3';
  return 'heat-4';
}

export async function renderAnalytics(container) {
  const today = localTodayStr();
  container.innerHTML = '<div class="loading-state">Calculating analytics…</div>';

  try {
    const data = await api.analytics(today);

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

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Goal Milestone Progress</h2>
        </div>
        <div class="item-list">
          ${
            data.goals.length === 0
              ? '<div class="empty-state">No active goals yet.</div>'
              : data.goals
                  .map(
                    (g) => `
                <div style="padding:6px 0">
                  <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                    <span style="font-weight:500">${esc(g.title)}</span>
                    <span class="mono muted">${g.progress}% (${g.completedMilestones}/${g.totalMilestones})</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill accent" style="width:${g.progress}%"></div>
                  </div>
                </div>`
                  )
                  .join('')
          }
        </div>
      </section>
    `;
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
