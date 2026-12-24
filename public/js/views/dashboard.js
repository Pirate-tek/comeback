import { api, swrLoad } from '../api.js';
import {
  localTodayStr,
  localTimeStr,
  formatDisplayDate,
  shortWeekday,
  esc,
  showToast,
} from '../utils.js';
import { openSkipTaskModal } from './tasks.js';
import { openHabitInfoModal } from './habits.js';

function renderExecutionRing(pct) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
  const color = pct === 100 ? '#22c55e' : pct >= 50 ? '#3b82f6' : '#f59e0b';
  return `
    <svg width="84" height="84" viewBox="0 0 84 84" style="flex-shrink:0">
      <circle cx="42" cy="42" r="${r}" fill="none" stroke="#1b2436" stroke-width="7" />
      <circle cx="42" cy="42" r="${r}" fill="none" stroke="${color}" stroke-width="7"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 42 42)" style="transition:stroke-dashoffset 0.35s ease" />
      <text x="42" y="47" text-anchor="middle" fill="#eef2f7" font-size="16" font-weight="700" font-family="ui-monospace, monospace">${pct}%</text>
    </svg>`;
}

function getDayElapsedInfo() {
  const now = new Date();
  const minsPassed = now.getHours() * 60 + now.getMinutes();
  const pct = Math.round((minsPassed / 1440) * 100);
  const minsLeft = Math.max(0, 1440 - minsPassed);
  const hrsLeft = Math.floor(minsLeft / 60);
  const remMins = minsLeft % 60;
  return {
    timeStr: localTimeStr(),
    pct,
    leftLabel: `${hrsLeft}h ${remMins}m left today`,
  };
}

function getHabitWindowEnd(h) {
  return h.target_end_time || h.target_time || '';
}

function formatHabitWindow(h) {
  if (!h.target_time) return '';
  return h.target_end_time ? `${h.target_time}–${h.target_end_time}` : h.target_time;
}

function sortHabitsBySchedule(habits, nowHHMM) {
  return [...habits].sort((a, b) => {
    const aAny = !a.target_time;
    const bAny = !b.target_time;
    const aEnd = getHabitWindowEnd(a);
    const bEnd = getHabitWindowEnd(b);
    // 0 = active/upcoming timed, 1 = passed-window timed, 2 = anytime uncompleted, 3 = completed
    const aGroup = a.completed ? 3 : aAny ? 2 : aEnd && aEnd < nowHHMM ? 1 : 0;
    const bGroup = b.completed ? 3 : bAny ? 2 : bEnd && bEnd < nowHHMM ? 1 : 0;
    if (aGroup !== bGroup) return aGroup - bGroup;

    const aTime = a.target_time || '99:99';
    const bTime = b.target_time || '99:99';
    if (aTime !== bTime) return aTime.localeCompare(bTime);
    return 0;
  });
}

function pickFocusItem(data, nowHHMM) {
  const highTask = (data.tasks || []).find((t) => t.status === 'pending' && t.priority === 'high');
  if (highTask) return { type: 'task', item: highTask, label: 'Must-Do ToDo' };

  const sorted = sortHabitsBySchedule(data.habits || [], nowHHMM);
  const activeUpcomingHabit = sorted.find((h) => {
    const end = getHabitWindowEnd(h);
    return !h.completed && (!end || end >= nowHHMM);
  });
  if (activeUpcomingHabit) {
    const win = formatHabitWindow(activeUpcomingHabit);
    return {
      type: 'habit',
      item: activeUpcomingHabit,
      label: win ? `Window ${win}` : 'Next Habit',
    };
  }

  const pendingTask = (data.tasks || []).find((t) => t.status === 'pending');
  if (pendingTask) return { type: 'task', item: pendingTask, label: 'Pending ToDo' };

  const passedHabit = sorted.find((h) => !h.completed);
  if (passedHabit) {
    const win = formatHabitWindow(passedHabit);
    return { type: 'habit', item: passedHabit, label: win ? `Catch Up (${win})` : 'Catch Up' };
  }

  return null;
}

export async function renderDashboard(container, { navigate }) {
  const today = localTodayStr();
  try {
    await swrLoad(
      container,
      `/dashboard?date=${encodeURIComponent(today)}`,
      () => api.dashboard(today),
      (data) => {
        const priorityLabel = { high: 'Must Do', medium: 'Should Do', low: 'Could Do' };
        const dayInfo = getDayElapsedInfo();
        const nowHHMM = dayInfo.timeStr;
        const focus = pickFocusItem(data, nowHHMM);
        const orderedHabits = sortHabitsBySchedule(data.habits || [], nowHHMM);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Overview</h1>
          <p class="page-subtitle">${esc(formatDisplayDate(data.date))}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" id="dash-go-habits">+ Habit</button>
          <button type="button" class="btn btn-primary btn-sm" id="dash-go-tasks">+ ToDo</button>
        </div>
      </div>

      <div class="cockpit-grid">
        <section class="cockpit-hero">
          <div class="cockpit-ring-row">
            ${renderExecutionRing(data.dailyCompletionPct)}
            <div style="min-width:0">
              <div class="kpi-label" style="text-transform:uppercase;letter-spacing:0.06em">Daily Execution</div>
              <div style="font-size:20px;font-weight:700;letter-spacing:-0.01em">
                ${data.completedToday}/${data.totalTodayHabits} Habits · ${data.completedTodayTodos ?? 0}/${data.totalTodayTodos ?? 0} ToDos
              </div>
              <div class="kpi-sub">
                ${data.dailyCompletionPct === 100 && (data.totalTodayHabits + (data.totalTodayTodos || 0)) > 0 ? 'All scheduled items executed.' : 'Measure execution, not ambition.'}
              </div>
            </div>
          </div>
          <div class="cockpit-day-bar">
            <div class="cockpit-day-meta">
              <span class="mono">Now: ${esc(dayInfo.timeStr)} (${dayInfo.pct}% of day)</span>
              <span class="mono">${esc(dayInfo.leftLabel)}</span>
            </div>
            <div class="progress-track" style="height:6px">
              <div class="progress-fill accent" style="width:${dayInfo.pct}%"></div>
            </div>
          </div>
        </section>

        <div class="cockpit-right">
          ${
            focus
              ? `<div class="focus-now-card">
                   <div style="min-width:0">
                     <div class="kpi-label" style="color:var(--amber);margin-bottom:2px">FOCUS NOW · ${esc(focus.label.toUpperCase())}</div>
                     <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(focus.item.title || focus.item.name)}</div>
                   </div>
                   <button type="button" class="btn btn-primary btn-sm" id="focus-done-btn"
                     data-focus-type="${focus.type}" data-focus-id="${focus.item.id}">
                     Done ✓
                   </button>
                 </div>`
              : `<div class="focus-now-card done">
                   <div>
                     <div class="kpi-label" style="color:var(--green);margin-bottom:2px">FOCUS NOW</div>
                     <div style="font-weight:600">All habits &amp; ToDos cleared for today</div>
                   </div>
                 </div>`
          }
          <div class="telemetry-row">
            <div class="telemetry-tile">
              <div class="kpi-label">Streak</div>
              <div class="kpi-value num" style="font-size:21px">${data.currentStreak}d</div>
              <div class="kpi-sub">Best: ${data.longestStreak}d</div>
            </div>
            <div class="telemetry-tile">
              <div class="kpi-label">Week Score</div>
              <div class="kpi-value num" style="font-size:21px">${data.weeklyScore}%</div>
              <div class="kpi-sub">Sun–Sat avg</div>
            </div>
            <div class="telemetry-tile">
              <div class="kpi-label">Goals</div>
              <div class="kpi-value num" style="font-size:21px">${data.goals.length}</div>
              <div class="kpi-sub">${data.tasks.filter((t) => t.status === 'pending').length} pending</div>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Today's Habits</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-nav="habits">Manage →</button>
          </div>
          <div class="item-list dash-scroll-list" id="dash-habits-list">
            ${orderedHabits.length === 0
        ? '<div class="empty-state">No habits scheduled today. Add one in Habits.</div>'
        : orderedHabits
          .map(
            (h) => {
              const winEnd = getHabitWindowEnd(h);
              const winLabel = formatHabitWindow(h);
              const windowPassed = !h.completed && Boolean(winEnd) && winEnd < nowHHMM;
              return `
                  <div class="item-row ${h.completed ? 'completed' : ''} ${h.hasAtomicConfig ? 'atomic-habit' : ''} ${h.completionTypeToday === 'atomic' ? 'atomic-done' : ''}" data-dash-habit-id="${h.id}">
                    <div class="item-left">
                      <button type="button" class="check-btn ${h.completed ? 'checked' : ''}" data-toggle-habit="${h.id}" aria-label="Toggle ${esc(h.name)}">
                        ${h.completed ? '✓' : ''}
                      </button>
                      <div class="item-text">
                        <div class="item-title">
                          ${esc(h.name)}
                          ${h.swappedTask ? `<span class="badge badge-medium">⇄ ${esc(h.swappedTask.title)}</span>` : ''}
                        </div>
                        <div class="item-meta">
                          <span>Streak: ${h.currentStreak}d</span>
                        </div>
                      </div>
                    </div>
                    ${h.hasAtomicConfig ? `<button type="button" class="btn btn-ghost btn-sm" data-toggle-atomic="${h.id}" title="Log 2-minute atomic version">⚡</button>` : ''}
                  </div>`;
            }
          )
          .join('')
      }
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Today's ToDo &amp; Overdue</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-nav="tasks">Manage →</button>
          </div>
          <div class="item-list dash-scroll-list" id="dash-tasks-list">
            ${data.tasks.length === 0
        ? '<div class="empty-state">No tasks scheduled for today.</div>'
        : data.tasks
          .map((t) => {
            const isOverdue = t.due_date < today && t.status === 'pending';
            const isHigh = t.priority === 'high' && t.status === 'pending';
            return `
                        <div class="item-row ${t.status === 'completed' ? 'completed' : ''} ${isHigh ? 'high-priority' : isOverdue ? 'overdue' : ''}">
                          <div class="item-left">
                            <button type="button" class="check-btn ${t.status === 'completed' ? 'checked' : ''}" data-toggle-task="${t.id}" data-status="${t.status}" aria-label="Toggle ${esc(t.title)}">
                              ${t.status === 'completed' ? '✓' : ''}
                            </button>
                            <div class="item-text">
                              <div class="item-title">${esc(t.title)}</div>
                              <div class="item-meta">
                                <span class="badge badge-${t.priority}">${priorityLabel[t.priority]}</span>
                                ${isOverdue ? `<span style="color:var(--amber)">Overdue (${esc(t.due_date)})</span>` : ''}
                              </div>
                            </div>
                          </div>
                          ${t.status === 'pending' ? `<button type="button" class="btn btn-ghost btn-sm" data-skip-task="${t.id}">Skip</button>` : ''}
                        </div>`;
          })
          .join('')
      }
          </div>
        </section>
      </div>

      <div class="grid-2 focus-hide">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Weekly Performance</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-nav="analytics">Analytics →</button>
          </div>
          <div class="bar-chart">
            ${data.weekDays
        .map(
          (d) => `
              <div class="bar-col" title="${d.date}: ${d.completed}/${d.total} (${d.percentage}%)">
                <div class="bar-wrap">
                  <div class="bar-fill ${d.percentage === 100 && d.total > 0 ? 'full' : ''}" style="height:${d.isFuture ? 0 : d.percentage}%"></div>
                </div>
                <span class="bar-label">${esc(shortWeekday(d.date))}</span>
              </div>`
        )
        .join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Long-Term Goal Progress</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-nav="goals">Goals →</button>
          </div>
          <div class="item-list">
            ${data.goals.length === 0
        ? '<div class="empty-state">No active long-term goals yet.</div>'
        : data.goals
          .map(
            (g) => `
                  <div style="padding:8px 0">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                      <span style="font-weight:500">${esc(g.title)}</span>
                      <span class="mono muted">${g.progress}% (${g.linkedHabitsCount || 0} habits)</span>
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
      </div>
    `;

    container.querySelector('#dash-go-habits').addEventListener('click', () => navigate('habits'));
    container.querySelector('#dash-go-tasks').addEventListener('click', () => navigate('tasks'));
    const focusBtn = container.querySelector('#focus-done-btn');
    if (focusBtn) {
      focusBtn.addEventListener('click', async () => {
        try {
          if (focusBtn.dataset.focusType === 'task') {
            await api.updateTask(focusBtn.dataset.focusId, {
              status: 'completed',
              completed_date: today,
            });
          } else {
            await api.toggleHabit(focusBtn.dataset.focusId, today, true, 'full', localTimeStr());
          }
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.nav));
    });

    container.querySelectorAll('[data-toggle-habit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.toggleHabit(btn.dataset.toggleHabit, today, undefined, undefined, localTimeStr());
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-dash-habit-id]').forEach((row) => {
      let tapCount = 0;
      let tapTimer = null;
      row.addEventListener('click', (e) => {
        if (e.target.closest('button, input')) return;
        tapCount++;
        clearTimeout(tapTimer);
        if (tapCount >= 3) {
          tapCount = 0;
          const habit = (data.habits || []).find((h) => String(h.id) === row.dataset.dashHabitId);
          if (habit) openHabitInfoModal(habit);
        } else {
          tapTimer = setTimeout(() => {
            tapCount = 0;
          }, 650);
        }
      });
    });

    container.querySelectorAll('[data-toggle-atomic]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.toggleHabit(btn.dataset.toggleAtomic, today, undefined, 'atomic', localTimeStr());
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.status === 'completed' ? 'pending' : 'completed';
        try {
          await api.updateTask(btn.dataset.toggleTask, {
            status: nextStatus,
            completed_date: nextStatus === 'completed' ? today : null,
          });
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-skip-task]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const task = data.tasks.find((t) => String(t.id) === btn.dataset.skipTask);
        if (!task) return;
        const allTasksRes = await api.tasks(today).catch(() => ({ tasks: data.tasks }));
        openSkipTaskModal(task, allTasksRes.tasks || data.tasks, today, () =>
          renderDashboard(container, { navigate })
        );
      });
    });
      },
      'Loading dashboard…'
    );
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
