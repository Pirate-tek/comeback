import { api } from '../api.js';
import {
  localTodayStr,
  esc,
  showToast,
  openModal,
  closeModal,
  confirmAction,
} from '../utils.js';

const GOAL_CATEGORIES = [
  'Career',
  'Technical Skills',
  'Education',
  'Fitness',
  'Financial',
  'Personal Development',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatHabitFreq(h) {
  if (h.frequency_type === 'daily') return 'Daily';
  if (h.frequency_type === 'weekdays') {
    let days = h.frequency_days;
    if (typeof days === 'string') {
      try { days = JSON.parse(days); } catch { days = []; }
    }
    if (Array.isArray(days) && days.length > 0) {
      return days.map((d) => WEEKDAYS[Number(d)]).filter(Boolean).join(', ');
    }
    return 'Custom Days';
  }
  if (h.frequency_type === 'every_n_days') return `Every ${h.interval_days || 2}d`;
  if (h.frequency_type === 'custom_monthly') return `${h.monthly_target || 10}x/mo`;
  return `${h.weekly_target || 3}x/wk`;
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
      <div class="form-row">
        <div class="form-group">
          <label for="g-cat">Category</label>
          <select id="g-cat">
            ${GOAL_CATEGORIES.map(
              (c) => `<option value="${esc(c)}" ${goal?.category === c ? 'selected' : ''}>${esc(c)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="g-status">Status</label>
          <select id="g-status">
            <option value="active" ${!goal || goal.status === 'active' ? 'selected' : ''}>Active</option>
            <option value="on_hold" ${goal?.status === 'on_hold' ? 'selected' : ''}>On Hold</option>
            <option value="completed" ${goal?.status === 'completed' ? 'selected' : ''}>Completed</option>
          </select>
        </div>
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
          category: body.querySelector('#g-cat').value,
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

function openMilestoneModal(goalId, onSaved) {
  openModal(
    'Add Milestone',
    `<form id="ms-form" class="form-stack">
      <div class="form-group">
        <label for="ms-title">Milestone Title *</label>
        <input id="ms-title" type="text" required placeholder="e.g. Complete C++ DSA preparation" />
      </div>
      <div class="form-group">
        <label for="ms-desc">Description</label>
        <textarea id="ms-desc" placeholder="Optional details"></textarea>
      </div>
      <div class="form-group">
        <label for="ms-target">Target Date</label>
        <input id="ms-target" type="date" />
      </div>
      <div id="ms-error" class="form-error hidden"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" id="ms-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Add Milestone</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#ms-cancel').addEventListener('click', closeModal);
      body.querySelector('#ms-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = body.querySelector('#ms-error');
        errEl.classList.add('hidden');
        try {
          await api.addMilestone(goalId, {
            title: body.querySelector('#ms-title').value.trim(),
            description: body.querySelector('#ms-desc').value.trim(),
            target_date: body.querySelector('#ms-target').value || null,
          });
          showToast('Milestone added', 'success');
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
                   ${unlinked
                     .map((h) => `<option value="${h.id}">${esc(h.name)} (${esc(h.category)})</option>`)
                     .join('')}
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
        <div class="form-row">
          <div class="form-group">
            <label for="nh-cat">Category</label>
            <input id="nh-cat" type="text" value="${esc(goal.category)}" />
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
            category: body.querySelector('#nh-cat').value.trim() || 'General',
            frequency_type: freq,
            frequency_days: freq === 'weekdays' ? selectedDays : [],
            interval_days: 2,
            weekly_target: 3,
            monthly_target: 10,
            goal_id: goal.id,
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
  container.innerHTML = '<div class="loading-state">Loading long-term goals…</div>';
  try {
    const today = localTodayStr();
    const [data, habitsData] = await Promise.all([api.goals(), api.habits(today, false)]);
    const allHabits = habitsData.habits || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>My Goals</h1>
          <p class="page-subtitle">Long-term ambitions with milestones &amp; linked execution habits</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="add-goal-btn">+ New Goal</button>
      </div>

      ${
        data.goals.length === 0
          ? '<div class="empty-state">No long-term goals yet. Create one and break it into milestones &amp; habits.</div>'
          : `<div class="item-list" style="gap:14px">
              ${data.goals
                .map(
                  (g) => `
                <section class="card">
                  <div class="card-header">
                    <div>
                      <h2 class="card-title">${esc(g.title)}</h2>
                      <div class="item-meta" style="margin-top:4px">
                        <span class="badge">${esc(g.category)}</span>
                        <span class="badge ${g.status === 'completed' ? 'badge-green' : ''}">${esc(g.status)}</span>
                        ${g.target_date ? `<span class="mono">Target: ${esc(g.target_date)}</span>` : ''}
                      </div>
                    </div>
                    <div style="display:flex;gap:4px;flex-wrap:wrap">
                      <button type="button" class="btn btn-sm" data-add-ms="${g.id}">+ Milestone</button>
                      <button type="button" class="btn btn-sm" data-link-habit="${g.id}">+ Link Habit</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-edit-goal="${g.id}">Edit</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-del-goal="${g.id}">Delete</button>
                    </div>
                  </div>
                  ${g.description ? `<p class="muted" style="margin:0 0 12px">${esc(g.description)}</p>` : ''}
                  <div style="margin-bottom:12px">
                    <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px">
                      <span>Milestone Progress</span>
                      <span class="mono">${g.progress}% (${g.completedMilestones}/${g.totalMilestones} milestones)</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${g.progress === 100 ? '' : 'accent'}" style="width:${g.progress}%"></div>
                    </div>
                  </div>

                  <div class="kpi-label" style="margin-bottom:6px">Milestones</div>
                  <div class="item-list" style="margin-bottom:12px">
                    ${
                      g.milestones.length === 0
                        ? '<div class="muted" style="font-size:12.5px">No milestones added yet.</div>'
                        : g.milestones
                            .map(
                              (m) => `
                          <div class="item-row ${m.completed ? 'completed' : ''}">
                            <div class="item-left">
                              <button type="button" class="check-btn ${m.completed ? 'checked' : ''}" data-toggle-ms="${g.id}:${m.id}" data-done="${m.completed}">
                                ${m.completed ? '✓' : ''}
                              </button>
                              <div class="item-text">
                                <div class="item-title">${esc(m.title)}</div>
                                ${m.target_date ? `<div class="item-meta mono">Target: ${esc(m.target_date)}</div>` : ''}
                              </div>
                            </div>
                            <button type="button" class="btn btn-ghost btn-sm" data-del-ms="${g.id}:${m.id}">✕</button>
                          </div>`
                            )
                            .join('')
                    }
                  </div>

                  <div class="kpi-label" style="margin-bottom:6px">Linked Habits (${(g.linkedHabits || []).length})</div>
                  <div style="display:flex;flex-wrap:wrap;gap:8px">
                    ${
                      !g.linkedHabits || g.linkedHabits.length === 0
                        ? '<div class="muted" style="font-size:12.5px">No habits linked to this goal yet.</div>'
                        : g.linkedHabits
                            .map(
                              (lh) => `
                          <div class="badge badge-low" style="gap:6px;padding:4px 9px;font-size:12px">
                            <span>${esc(lh.name)} · ${esc(formatHabitFreq(lh))}</span>
                            <button type="button" data-unlink-habit="${lh.id}" title="Unlink habit" style="border:none;background:transparent;cursor:pointer;padding:0 2px;color:inherit">✕</button>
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

    container.querySelectorAll('[data-edit-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const goal = data.goals.find((g) => String(g.id) === btn.dataset.editGoal);
        if (goal) openGoalModal(goal, () => renderGoals(container));
      });
    });

    container.querySelectorAll('[data-del-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        confirmAction('Delete Goal', 'Delete this goal and all its milestones?', async () => {
          await api.deleteGoal(btn.dataset.delGoal);
          showToast('Goal deleted', 'success');
          await renderGoals(container);
        });
      });
    });

    container.querySelectorAll('[data-add-ms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openMilestoneModal(btn.dataset.addMs, () => renderGoals(container));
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

    container.querySelectorAll('[data-toggle-ms]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const [goalId, msId] = btn.dataset.toggleMs.split(':');
        const nextDone = btn.dataset.done !== 'true';
        try {
          await api.updateMilestone(goalId, msId, { completed: nextDone });
          await renderGoals(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-del-ms]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const [goalId, msId] = btn.dataset.delMs.split(':');
        try {
          await api.deleteMilestone(goalId, msId);
          await renderGoals(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
