import { api, getCached } from '../api.js';
import {
  localTodayStr,
  esc,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  openActionMenu,
} from '../utils.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatHabitFreq(h) {
  if (h.frequency_type === 'daily') return 'Daily';
  if (h.frequency_type === 'weekdays') {
    let days = h.frequency_days;
    if (typeof days === 'string') {
      try {
        days = JSON.parse(days);
      } catch {
        days = [];
      }
    }
    if (Array.isArray(days) && days.length > 0) {
      return days
        .map((d) => WEEKDAYS[Number(d)])
        .filter(Boolean)
        .join(', ');
    }
    return 'Custom Days';
  }
  if (h.frequency_type === 'every_n_days') return `Every ${h.interval_days || 2}d`;
  if (h.frequency_type === 'custom_monthly') return `${h.monthly_target || 10}x/mo`;
  return `${h.weekly_target || 3}x/wk`;
}

function renderProgressRing(pct) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
  const color = pct >= 80 ? '#22c55e' : pct >= 40 ? '#3b82f6' : '#f59e0b';
  return `
    <svg width="62" height="62" viewBox="0 0 62 62" style="flex-shrink:0">
      <circle cx="31" cy="31" r="${r}" fill="none" stroke="#1e2738" stroke-width="6" />
      <circle cx="31" cy="31" r="${r}" fill="none" stroke="${color}" stroke-width="6"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 31 31)" />
      <text x="31" y="35" text-anchor="middle" fill="#e6edf3" font-size="12.5" font-weight="700" font-family="ui-monospace, monospace">${pct}%</text>
    </svg>`;
}

function heatBlockColor(d) {
  if (d.pct === null) return 'background:var(--bg);border:1px solid var(--border);opacity:0.45';
  if (d.pct === 100) return 'background:#22c55e';
  if (d.pct > 0) return 'background:#f59e0b';
  return 'background:rgba(239,68,68,0.45)';
}

function openGoalModal(goal, onSaved) {
  const isEdit = Boolean(goal);
  openModal(
    isEdit ? 'Edit Long-Term Goal' : 'New Long-Term Goal',
    `<form id="goal-form" class="form-stack">
      <div class="form-group">
        <label for="g-title">Goal Title *</label>
        <input id="g-title" type="text" required value="${esc(goal?.title || '')}" placeholder="e.g. Become a Robotics Software Engineer" />
      </div>
      <div class="form-group">
        <label for="g-desc">Description</label>
        <textarea id="g-desc" placeholder="Why this matters &amp; definition of done">${esc(goal?.description || '')}</textarea>
      </div>
      <div class="form-group">
        <label for="g-status">Status</label>
        <select id="g-status">
          <option value="active" ${!goal || goal.status === 'active' ? 'selected' : ''}>Active</option>
          <option value="on_hold" ${goal?.status === 'on_hold' ? 'selected' : ''}>On Hold</option>
          <option value="completed" ${goal?.status === 'completed' ? 'selected' : ''}>Completed</option>
        </select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="g-start">Start Date</label>
          <input id="g-start" type="date" required value="${esc(goal?.start_date || localTodayStr())}" />
        </div>
        <div class="form-group">
          <label for="g-target">Target Date</label>
          <input id="g-target" type="date" value="${esc(goal?.target_date || '')}" />
        </div>
      </div>
      <div id="g-error" class="form-error hidden"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" id="g-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Goal' : 'Create Goal'}</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#g-cancel').addEventListener('click', closeModal);
      body.querySelector('#goal-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = body.querySelector('#g-error');
        errEl.classList.add('hidden');
        const payload = {
          title: body.querySelector('#g-title').value.trim(),
          description: body.querySelector('#g-desc').value.trim(),
          status: body.querySelector('#g-status').value,
          start_date: body.querySelector('#g-start').value,
          target_date: body.querySelector('#g-target').value || null,
        };
        try {
          if (isEdit) {
            await api.updateGoal(goal.id, payload);
            showToast('Goal updated', 'success');
          } else {
            await api.createGoal(payload);
            showToast('Goal created', 'success');
          }
          closeModal();
          await onSaved();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        }
      });
    }
  );
}

function openLinkHabitModal(goal, allHabits, onSaved) {
  const unlinked = allHabits.filter((h) => Number(h.goal_id) !== Number(goal.id));
  openModal(
    `Link Habit to "${goal.title}"`,
    `<div class="form-stack">
      ${
        unlinked.length > 0
          ? `<form id="link-existing-form" class="form-stack">
               <div class="form-group">
                 <label for="lh-select">Select Existing Habit</label>
                 <select id="lh-select">
                   ${unlinked.map((h) => `<option value="${h.id}">${esc(h.name)}</option>`).join('')}
                 </select>
               </div>
               <button type="submit" class="btn btn-primary">Link Selected Habit</button>
             </form>
             <hr style="border:none;border-top:1px solid var(--border);margin:4px 0" />`
          : ''
      }
      <form id="link-new-form" class="form-stack">
        <div class="form-group">
          <label for="nh-name">Or Create New Habit for This Goal</label>
          <input id="nh-name" type="text" required placeholder="e.g. Solve 2 C++ problems daily" />
        </div>
        <div class="form-group">
          <label for="nh-freq">Frequency</label>
          <select id="nh-freq">
            <option value="daily">Daily</option>
            <option value="weekdays">Custom Days (Pick Days)</option>
            <option value="every_n_days">Every 2 Days</option>
            <option value="custom_weekly">3x / Week</option>
            <option value="custom_monthly">10x / Month</option>
          </select>
        </div>
        <div class="form-group">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;font-weight:600">
            <input id="nh-anytime" type="checkbox" style="width:auto;min-height:auto" />
            Anytime (no fixed time slot)
          </label>
        </div>
        <div id="nh-time-row" class="form-row">
          <div class="form-group">
            <label for="nh-start-time">Start Time *</label>
            <input id="nh-start-time" type="time" required value="09:00" />
          </div>
          <div class="form-group">
            <label for="nh-end-time">End Time *</label>
            <input id="nh-end-time" type="time" required value="10:00" />
          </div>
        </div>
        <div id="nh-weekdays-wrap" class="form-group hidden">
          <label>Select Particular Days</label>
          <div class="weekday-pills">
            ${[1, 2, 3, 4, 5, 6, 0]
              .map(
                (idx) =>
                  `<button type="button" class="day-pill ${idx >= 1 && idx <= 5 ? 'active' : ''}" data-day="${idx}">${WEEKDAYS[idx]}</button>`
              )
              .join('')}
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn" id="lh-cancel">Cancel</button>
          <button type="submit" class="btn">Create &amp; Link Habit</button>
        </div>
      </form>
    </div>`,
    (body) => {
      body.querySelector('#lh-cancel').addEventListener('click', closeModal);
      const existingForm = body.querySelector('#link-existing-form');
      if (existingForm) {
        existingForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const habitId = body.querySelector('#lh-select').value;
          try {
            await api.updateHabit(habitId, { goal_id: goal.id }, localTodayStr());
            showToast('Habit linked to goal', 'success');
            closeModal();
            await onSaved();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      }

      const nhAnytime = body.querySelector('#nh-anytime');
      const nhTimeRow = body.querySelector('#nh-time-row');
      const nhStart = body.querySelector('#nh-start-time');
      const nhEnd = body.querySelector('#nh-end-time');
      nhAnytime.addEventListener('change', () => {
        const c = nhAnytime.checked;
        nhTimeRow.classList.toggle('hidden', c);
        nhStart.required = !c;
        nhEnd.required = !c;
      });

      const nhFreqSel = body.querySelector('#nh-freq');
      const nhWdWrap = body.querySelector('#nh-weekdays-wrap');
      nhFreqSel.addEventListener('change', () => {
        nhWdWrap.classList.toggle('hidden', nhFreqSel.value !== 'weekdays');
      });
      body.querySelectorAll('#nh-weekdays-wrap .day-pill').forEach((pill) => {
        pill.addEventListener('click', () => pill.classList.toggle('active'));
      });

      body.querySelector('#link-new-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const freq = nhFreqSel.value;
        const selectedDays = [...body.querySelectorAll('#nh-weekdays-wrap .day-pill.active')].map(
          (p) => Number(p.dataset.day)
        );
        try {
          await api.createHabit({
            name: body.querySelector('#nh-name').value.trim(),
            frequency_type: freq,
            frequency_days: freq === 'weekdays' ? selectedDays : [],
            interval_days: 2,
            weekly_target: 3,
            monthly_target: 10,
            goal_id: goal.id,
            anytime: nhAnytime.checked,
            target_time: nhAnytime.checked ? '' : nhStart.value,
            target_end_time: nhAnytime.checked ? '' : nhEnd.value,
            start_date: localTodayStr(),
          });
          showToast('Habit created & linked', 'success');
          closeModal();
          await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  );
}

export async function renderGoals(container) {
  const today = localTodayStr();
  const gKey = `/goals?date=${encodeURIComponent(today)}`;
  const hKey = `/habits?date=${encodeURIComponent(today)}&includeArchived=false`;
  const cachedG = getCached(gKey);
  const cachedH = getCached(hKey);

  const draw = ([data, habitsData]) => {
    const allHabits = habitsData.habits || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>My Goals</h1>
          <p class="page-subtitle">Long-term ambitions powered by daily habit execution</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="add-goal-btn">+ New Goal</button>
      </div>

      ${
        data.goals.length === 0
          ? '<div class="empty-state">No long-term goals yet. Create one and link daily habits to track momentum.</div>'
          : `<div class="item-list" style="gap:16px">
              ${data.goals
                .map(
                  (g) => `
                <section class="card">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px">
                    <div style="display:flex;align-items:center;gap:14px;min-width:0;flex:1">
                      ${renderProgressRing(g.progress)}
                      <div style="min-width:0">
                        <h2 class="card-title" style="font-size:16px">${esc(g.title)}</h2>
                        <div class="item-meta" style="margin-top:4px">
                          <span class="badge ${g.status === 'completed' ? 'badge-green' : ''}">${esc(g.status)}</span>
                          <span class="mono">${g.totalReps || 0} total reps</span>
                          ${
                            g.target_date
                              ? `<span class="mono">Target: ${esc(g.target_date)}${
                                  g.daysRemaining !== null
                                    ? g.daysRemaining >= 0
                                      ? ` (${g.daysRemaining}d left)`
                                      : ' (Past target)'
                                    : ''
                                }</span>`
                              : ''
                          }
                        </div>
                      </div>
                    </div>
                    <div style="display:flex;gap:4px;flex-wrap:wrap">
                      <button type="button" class="btn btn-sm" data-link-habit="${g.id}">+ Link Habit</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-goal-menu="${g.id}" aria-label="Goal actions">⋯</button>
                    </div>
                  </div>

                  ${g.description ? `<p class="muted" style="margin:0 0 12px">${esc(g.description)}</p>` : ''}

                  ${
                    (g.linkedHabits || []).length > 0
                      ? `<div style="margin-bottom:14px">
                           <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-bottom:6px">
                             <span>14-Day Execution Pictograph</span>
                             <span class="mono">30d Avg: ${g.progress}%</span>
                           </div>
                           <div style="display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:4px">
                             ${(g.heatmap14 || [])
                               .map(
                                 (d) =>
                                   `<div style="height:14px;border-radius:3px;${heatBlockColor(d)}" title="${d.date}: ${d.pct !== null ? `${d.completed}/${d.scheduled} (${d.pct}%)` : 'No schedule'}"></div>`
                               )
                               .join('')}
                           </div>
                         </div>`
                      : ''
                  }

                  <div class="kpi-label" style="margin-bottom:8px">Linked Habits (${(g.linkedHabits || []).length})</div>
                  <div class="item-list" style="gap:8px">
                    ${
                      !g.linkedHabits || g.linkedHabits.length === 0
                        ? '<div class="muted" style="font-size:12.5px">No habits linked yet. Click "+ Link Habit" to connect habits to this goal.</div>'
                        : g.linkedHabits
                            .map(
                              (lh) => `
                          <div class="item-row" style="padding:10px 12px">
                            <div style="min-width:0;flex:1">
                              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                                <div>
                                  <span style="font-weight:500">${esc(lh.name)}</span>
                                  <span class="muted" style="font-size:12px;margin-left:6px">${esc(formatHabitFreq(lh))}</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:10px">
                                  <div style="display:flex;gap:4px;align-items:center" title="Last 7 days">
                                    ${(lh.last7 || [])
                                      .map((d) => {
                                        const col = d.completed
                                          ? '#22c55e'
                                          : d.scheduled
                                          ? '#334155'
                                          : 'transparent';
                                        const bdr = d.completed || d.scheduled ? col : '#252f42';
                                        return `<span style="width:9px;height:9px;border-radius:50%;background:${col};border:1px solid ${bdr};display:inline-block" title="${d.date}: ${d.completed ? 'Done' : d.scheduled ? 'Missed' : 'Rest'}"></span>`;
                                      })
                                      .join('')}
                                  </div>
                                  <span class="mono muted" style="font-size:12px">${lh.rate30}% · ${lh.currentStreak}d</span>
                                  <button type="button" class="btn-icon" data-unlink-habit="${lh.id}" title="Unlink habit" style="width:24px;height:24px;font-size:12px">✕</button>
                                </div>
                              </div>
                            </div>
                          </div>`
                            )
                            .join('')
                    }
                  </div>
                </section>`
                )
                .join('')
            }</div>`
      }
    `;

    container.querySelector('#add-goal-btn').addEventListener('click', () => {
      openGoalModal(null, () => renderGoals(container));
    });

    container.querySelectorAll('[data-goal-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const goal = data.goals.find((g) => String(g.id) === btn.dataset.goalMenu);
        if (!goal) return;
        openActionMenu(btn, [
          {
            label: 'Edit',
            onClick: () => openGoalModal(goal, () => renderGoals(container)),
          },
          {
            label: 'Delete',
            danger: true,
            onClick: () =>
              confirmAction('Delete Goal', 'Delete this goal?', async () => {
                await api.deleteGoal(goal.id);
                showToast('Goal deleted', 'success');
                await renderGoals(container);
              }),
          },
        ]);
      });
    });

    container.querySelectorAll('[data-link-habit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const goal = data.goals.find((g) => String(g.id) === btn.dataset.linkHabit);
        if (goal) openLinkHabitModal(goal, allHabits, () => renderGoals(container));
      });
    });

    container.querySelectorAll('[data-unlink-habit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.updateHabit(btn.dataset.unlinkHabit, { goal_id: null }, today);
          showToast('Habit unlinked', 'success');
          await renderGoals(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  if (cachedG && cachedH) {
    draw([cachedG, cachedH]);
  } else if (!container.firstElementChild || container.querySelector('.loading-state')) {
    container.innerHTML = '<div class="loading-state">Loading long-term goals…</div>';
  }

  try {
    const fresh = await Promise.all([api.goals(today), api.habits(today, false)]);
    draw(fresh);
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
