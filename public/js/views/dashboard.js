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

export async function renderDashboard(container, { navigate }) {
  const today = localTodayStr();
  try {
    await swrLoad(
      container,
      `/dashboard?date=${encodeURIComponent(today)}`,
      () => api.dashboard(today),
      (data) => {
        const priorityLabel = { high: 'Must Do', medium: 'Should Do', low: 'Could Do' };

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

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Daily Completion</div>
          <div class="kpi-value num">${data.dailyCompletionPct}%</div>
          <div class="kpi-sub">${data.completedToday}/${data.totalTodayHabits} habits · ${data.completedTodayTodos ?? 0}/${data.totalTodayTodos ?? 0} ToDos</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Current Streak</div>
          <div class="kpi-value num">${data.currentStreak}d</div>
          <div class="kpi-sub">Longest: ${data.longestStreak}d</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Weekly Score</div>
          <div class="kpi-value num">${data.weeklyScore}%</div>
          <div class="kpi-sub">Current week average</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Active Goals</div>
          <div class="kpi-value num">${data.goals.length}</div>
          <div class="kpi-sub">${data.tasks.filter((t) => t.status === 'pending').length} pending tasks</div>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Today's Habits</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-nav="habits">Manage →</button>
          </div>
          <div class="item-list dash-scroll-list" id="dash-habits-list">
            ${data.habits.length === 0
        ? '<div class="empty-state">No habits scheduled today. Add one in Habits.</div>'
        : data.habits
          .map(
            (h) => `
                  <div class="item-row ${h.completed ? 'completed' : ''} ${h.hasAtomicConfig ? 'atomic-habit' : ''} ${h.completionTypeToday === 'atomic' ? 'atomic-done' : ''}">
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
                          ${h.track_time && h.completed && h.loggedTimeToday ? `<span class="mono" style="color:#93c5fd">🕒 ${esc(h.loggedTimeToday)}</span>` : ''}
                          <span>Streak: ${h.currentStreak}d</span>
                        </div>
                      </div>
                    </div>
                    ${h.hasAtomicConfig ? `<button type="button" class="btn btn-ghost btn-sm" data-toggle-atomic="${h.id}" title="Log 2-minute atomic version">⚡</button>` : ''}
                  </div>`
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

      <div class="grid-2">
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
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.nav));
    });

    container.querySelectorAll('[data-toggle-habit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('.item-row');
        const wasChecked = btn.classList.contains('checked');
        btn.classList.toggle('checked', !wasChecked);
        btn.textContent = !wasChecked ? '✓' : '';
        if (row) {
          row.classList.toggle('completed', !wasChecked);
          row.classList.remove('atomic-done');
        }
        try {
          await api.toggleHabit(btn.dataset.toggleHabit, today, undefined, undefined, localTimeStr());
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
          await renderDashboard(container, { navigate });
        }
      });
    });

    container.querySelectorAll('[data-toggle-atomic]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('.item-row');
        const checkBtn = row?.querySelector('.check-btn');
        if (row && checkBtn) {
          const wasAtomic = row.classList.contains('atomic-done');
          checkBtn.classList.toggle('checked', !wasAtomic);
          checkBtn.textContent = !wasAtomic ? '✓' : '';
          row.classList.toggle('completed', !wasAtomic);
          row.classList.toggle('atomic-done', !wasAtomic);
        }
        try {
          await api.toggleHabit(btn.dataset.toggleAtomic, today, undefined, 'atomic', localTimeStr());
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
          await renderDashboard(container, { navigate });
        }
      });
    });

    container.querySelectorAll('[data-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.status === 'completed' ? 'pending' : 'completed';
        const row = btn.closest('.item-row');
        const isDone = nextStatus === 'completed';
        btn.classList.toggle('checked', isDone);
        btn.textContent = isDone ? '✓' : '';
        if (row) row.classList.toggle('completed', isDone);
        try {
          await api.updateTask(btn.dataset.toggleTask, {
            status: nextStatus,
            completed_date: isDone ? today : null,
          });
          await renderDashboard(container, { navigate });
        } catch (err) {
          showToast(err.message, 'error');
          await renderDashboard(container, { navigate });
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
