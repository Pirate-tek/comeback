import { api, getCached } from '../api.js';
import {
  localTodayStr,
  localTimeStr,
  esc,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  openActionMenu,
} from '../utils.js';

const DEFAULT_CATEGORIES = [
  'Learning',
  'Physical Fitness',
  'Career',
  'Personal Development',
  'Productivity',
  'General',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let selectedDate = localTodayStr();
let showArchived = false;
let showAllHabits = false;
let selectedGoalTab = null;
let goalRailScrollLeft = 0;

function getSunSatWeekDays(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const sunday = new Date(y, m - 1, d - dt.getDay());
  const days = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i);
    const yy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    days.push({
      date: `${yy}-${mm}-${dd}`,
      dayName: WEEKDAYS[cur.getDay()],
      dayNum: cur.getDate(),
    });
  }
  return days;
}

export function openHabitInfoModal(h) {
  const timeLabel = h.target_time
    ? `${h.target_time}${h.target_end_time ? `–${h.target_end_time}` : ''}`
    : 'Anytime';

  openModal(
    h.name,
    `<div class="form-stack">
      <div class="kpi-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));margin:0">
        <div class="kpi-card" style="padding:10px 12px">
          <div class="kpi-label">Frequency</div>
          <div style="font-weight:600">${esc(formatFreq(h))}</div>
        </div>
        <div class="kpi-card" style="padding:10px 12px">
          <div class="kpi-label">Time Slot</div>
          <div class="mono" style="font-weight:600">${esc(timeLabel)}</div>
        </div>
        <div class="kpi-card" style="padding:10px 12px">
          <div class="kpi-label">Current / Best Streak</div>
          <div class="mono" style="font-weight:600">${h.currentStreak || 0}d / ${h.longestStreak || 0}d</div>
        </div>
        <div class="kpi-card" style="padding:10px 12px">
          <div class="kpi-label">Week / Month Rate</div>
          <div class="mono" style="font-weight:600">${h.weeklyRate ?? 0}% / ${h.monthlyRate ?? 0}%</div>
        </div>
      </div>
      ${h.goal_title ? `<div><span class="muted">Linked Goal:</span> <strong>${esc(h.goal_title)}</strong></div>` : ''}
      ${h.anchor_cue ? `<div><span class="muted">Anchor Cue:</span> ${esc(h.anchor_cue)}</div>` : ''}
      ${h.atomic_version ? `<div><span class="muted">2-Min Atomic Version:</span> ${esc(h.atomic_version)}</div>` : ''}
      ${h.loggedTimeToday ? `<div><span class="muted">Logged Check-In Today:</span> <span class="mono">${esc(h.loggedTimeToday)}</span></div>` : ''}
      ${h.description ? `<div><span class="muted">Notes:</span> ${esc(h.description)}</div>` : ''}
    </div>`
  );
}

function formatFreq(habit) {
  if (habit.frequency_type === 'daily') return 'Daily';
  if (habit.frequency_type === 'weekdays') {
    const days = (habit.frequency_days || []).map((d) => WEEKDAYS[d]).join(', ');
    return days || 'Specific days';
  }
  if (habit.frequency_type === 'every_n_days') {
    return `Every ${habit.interval_days || 2} days`;
  }
  if (habit.frequency_type === 'custom_monthly') {
    return `${habit.monthly_target || 10}x / month`;
  }
  return `${habit.weekly_target}x / week`;
}

function openHabitModal(habit, { goals, existingCategories }, onSaved) {
  const isEdit = Boolean(habit);
  const freqType = habit?.frequency_type || 'daily';
  const freqDays = new Set(habit?.frequency_days || [1, 2, 3, 4, 5]);
  const isAnytime = isEdit ? !habit?.target_time : false;
  const categories = [...new Set([...DEFAULT_CATEGORIES, ...existingCategories])];

  openModal(
    isEdit ? 'Edit Habit' : 'New Habit',
    `<form id="habit-form" class="form-stack">
      <div class="form-group">
        <label for="h-name">Habit Name *</label>
        <input id="h-name" type="text" required value="${esc(habit?.name || '')}" placeholder="e.g. DSA Practice" />
      </div>
      <div class="form-group">
        <label for="h-desc">Description</label>
        <textarea id="h-desc" placeholder="Optional details">${esc(habit?.description || '')}</textarea>
      </div>
      <div class="form-group">
        <label for="h-start">Start Date</label>
        <input id="h-start" type="date" required value="${esc(habit?.start_date || localTodayStr())}" />
      </div>
      <div class="form-group">
        <label for="h-goal">Linked Long-Term Goal (optional)</label>
        <select id="h-goal">
          <option value="">None</option>
          ${goals
      .map(
        (g) =>
          `<option value="${g.id}" ${Number(habit?.goal_id) === Number(g.id) ? 'selected' : ''}>${esc(g.title)}</option>`
      )
      .join('')}
        </select>
      </div>
      <div class="form-group">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;font-weight:600">
          <input id="h-anytime" type="checkbox" ${isAnytime ? 'checked' : ''} style="width:auto;min-height:auto" />
          Anytime (no fixed time slot)
        </label>
      </div>
      <div id="h-time-range-row" class="form-row ${isAnytime ? 'hidden' : ''}">
        <div class="form-group">
          <label for="h-target-time">Start Time *</label>
          <input id="h-target-time" type="time" ${isAnytime ? '' : 'required'} value="${esc(habit?.target_time || '09:00')}" />
        </div>
        <div class="form-group">
          <label for="h-target-end-time">End Time *</label>
          <input id="h-target-end-time" type="time" ${isAnytime ? '' : 'required'} value="${esc(habit?.target_end_time || '10:00')}" />
        </div>
      </div>
      <div class="form-group">
        <label for="h-freq">Frequency</label>
        <select id="h-freq">
          <option value="daily" ${freqType === 'daily' ? 'selected' : ''}>Daily (Every Day)</option>
          <option value="weekdays" ${freqType === 'weekdays' ? 'selected' : ''}>Custom Days (Pick Specific Days)</option>
          <option value="every_n_days" ${freqType === 'every_n_days' ? 'selected' : ''}>Every N Days</option>
          <option value="custom_weekly" ${freqType === 'custom_weekly' ? 'selected' : ''}>Flexible Weekly Target</option>
          <option value="custom_monthly" ${freqType === 'custom_monthly' ? 'selected' : ''}>Flexible Monthly Target</option>
        </select>
      </div>
      <div id="h-weekdays-wrap" class="form-group ${freqType === 'weekdays' ? '' : 'hidden'}">
        <label>Select Particular Days (e.g. Mon, Wed, Thu)</label>
        <div class="weekday-pills">
          ${[1, 2, 3, 4, 5, 6, 0]
      .map(
        (idx) =>
          `<button type="button" class="day-pill ${freqDays.has(idx) ? 'active' : ''}" data-day="${idx}">${WEEKDAYS[idx]}</button>`
      )
      .join('')}
        </div>
      </div>
      <div id="h-interval-wrap" class="form-group ${freqType === 'every_n_days' ? '' : 'hidden'}">
        <label for="h-interval">Repeat every N days (2–30)</label>
        <input id="h-interval" type="number" min="2" max="30" value="${habit?.interval_days || 2}" />
      </div>
      <div id="h-weekly-wrap" class="form-group ${freqType === 'custom_weekly' ? '' : 'hidden'}">
        <label for="h-target">Times per week (1–7)</label>
        <input id="h-target" type="number" min="1" max="7" value="${habit?.weekly_target || 4}" />
      </div>
      <div id="h-monthly-wrap" class="form-group ${freqType === 'custom_monthly' ? '' : 'hidden'}">
        <label for="h-monthly">Times per month (1–31)</label>
        <input id="h-monthly" type="number" min="1" max="31" value="${habit?.monthly_target || 10}" />
      </div>
      <div class="card" style="padding:12px;background:var(--bg)">
        <div style="font-size:12.5px;font-weight:600;margin-bottom:8px">Atomic System Evaluation (Optional)</div>
        <div class="form-stack" style="gap:10px">
          <div class="form-group">
            <label for="h-atomic">2-Minute Atomic Version</label>
            <input id="h-atomic" type="text" value="${esc(habit?.atomic_version || '')}" placeholder="e.g. Open book and read 1 page" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="h-cue">Anchor Cue</label>
              <input id="h-cue" type="text" value="${esc(habit?.anchor_cue || '')}" placeholder="e.g. after morning coffee" />
            </div>
            <div class="form-group">
              <label for="h-halflife">Momentum Half-Life (days)</label>
              <input id="h-halflife" type="number" min="1" max="14" value="${habit?.half_life_days || 3}" />
            </div>
          </div>
        </div>
      </div>
      <div class="card" style="padding:12px;background:var(--bg)">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;font-weight:600">
          <input id="h-track-time" type="checkbox" ${habit?.track_time ? 'checked' : ''} style="width:auto;min-height:auto" />
          Log exact check-in timestamp (e.g. Wake-Up Time)
        </label>
      </div>
      <div id="h-error" class="form-error hidden"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" id="h-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Habit'}</button>
      </div>
    </form>`,
    (body) => {
      const freqSel = body.querySelector('#h-freq');
      const wdWrap = body.querySelector('#h-weekdays-wrap');
      const intWrap = body.querySelector('#h-interval-wrap');
      const wkWrap = body.querySelector('#h-weekly-wrap');
      const moWrap = body.querySelector('#h-monthly-wrap');

      freqSel.addEventListener('change', () => {
        wdWrap.classList.toggle('hidden', freqSel.value !== 'weekdays');
        intWrap.classList.toggle('hidden', freqSel.value !== 'every_n_days');
        wkWrap.classList.toggle('hidden', freqSel.value !== 'custom_weekly');
        moWrap.classList.toggle('hidden', freqSel.value !== 'custom_monthly');
      });

      body.querySelectorAll('.day-pill').forEach((pill) => {
        pill.addEventListener('click', () => pill.classList.toggle('active'));
      });

      const anytimeCb = body.querySelector('#h-anytime');
      const timeRangeRow = body.querySelector('#h-time-range-row');
      const tStartEl = body.querySelector('#h-target-time');
      const tEndEl = body.querySelector('#h-target-end-time');
      anytimeCb.addEventListener('change', () => {
        const checked = anytimeCb.checked;
        timeRangeRow.classList.toggle('hidden', checked);
        tStartEl.required = !checked;
        tEndEl.required = !checked;
      });

      body.querySelector('#h-cancel').addEventListener('click', closeModal);
      body.querySelector('#habit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = body.querySelector('#h-error');
        errEl.classList.add('hidden');

        const selectedDays = [...body.querySelectorAll('.day-pill.active')].map((p) =>
          Number(p.dataset.day)
        );
        const goalVal = body.querySelector('#h-goal').value;

        const payload = {
          name: body.querySelector('#h-name').value.trim(),
          description: body.querySelector('#h-desc').value.trim(),
          goal_id: goalVal ? Number(goalVal) : null,
          start_date: body.querySelector('#h-start').value,
          frequency_type: freqSel.value,
          frequency_days: selectedDays,
          interval_days: Number(body.querySelector('#h-interval').value) || 2,
          weekly_target: Number(body.querySelector('#h-target').value) || 4,
          monthly_target: Number(body.querySelector('#h-monthly').value) || 10,
          atomic_version: body.querySelector('#h-atomic').value.trim(),
          anchor_cue: body.querySelector('#h-cue').value.trim(),
          half_life_days: Number(body.querySelector('#h-halflife').value) || 3,
          track_time: body.querySelector('#h-track-time').checked,
          anytime: anytimeCb.checked,
          target_time: anytimeCb.checked ? '' : tStartEl.value,
          target_end_time: anytimeCb.checked ? '' : tEndEl.value,
        };

        try {
          if (isEdit) {
            await api.updateHabit(habit.id, payload, selectedDate);
            showToast('Habit updated', 'success');
          } else {
            await api.createHabit(payload);
            showToast('Habit created', 'success');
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

async function openSwapModal(habit, dateStr, onSaved) {
  try {
    const tasksRes = await api.tasks(dateStr);
    const availableTasks = (tasksRes.tasks || []).filter(
      (t) => t.status === 'pending' || t.due_date === dateStr
    );

    openModal(
      `Swap "${habit.name}" (${dateStr})`,
      `<div class="form-stack">
        <p class="muted" style="margin:0;font-size:13px">
          Replace this habit for <strong>${esc(dateStr)}</strong> with a ToDo item. Completing that ToDo will automatically count this habit as completed for the day.
        </p>
        ${
          habit.swappedTask
            ? `<div class="item-row" style="justify-content:space-between">
                 <span>Currently swapped with: <strong>${esc(habit.swappedTask.title)}</strong></span>
                 <button type="button" class="btn btn-danger btn-sm" id="unswap-btn">Remove Swap</button>
               </div>`
            : ''
        }
        ${
          availableTasks.length > 0
            ? `<form id="swap-existing-form" class="form-stack">
                 <div class="form-group">
                   <label for="swap-task-sel">Choose Existing ToDo</label>
                   <select id="swap-task-sel">
                     ${availableTasks
                       .map(
                         (t) =>
                           `<option value="${t.id}" ${habit.swappedTask?.id === t.id ? 'selected' : ''}>${esc(t.title)} (${esc(t.priority)})</option>`
                       )
                       .join('')}
                   </select>
                 </div>
                 <button type="submit" class="btn btn-primary">Swap with Selected ToDo</button>
               </form>
               <hr style="border:none;border-top:1px solid var(--border);margin:4px 0" />`
            : ''
        }
        <form id="swap-new-form" class="form-stack">
          <div class="form-group">
            <label for="swap-new-title">Or Create New ToDo for ${esc(dateStr)}</label>
            <input id="swap-new-title" type="text" required placeholder="e.g. Urgent assignment / deployment" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn" id="swap-cancel">Cancel</button>
            <button type="submit" class="btn">Create ToDo &amp; Swap</button>
          </div>
        </form>
      </div>`,
      (body) => {
        body.querySelector('#swap-cancel').addEventListener('click', closeModal);

        const unswapBtn = body.querySelector('#unswap-btn');
        if (unswapBtn) {
          unswapBtn.addEventListener('click', async () => {
            try {
              await api.swapHabit(habit.id, dateStr, null);
              showToast('Swap removed', 'success');
              closeModal();
              await onSaved();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        }

        const existingForm = body.querySelector('#swap-existing-form');
        if (existingForm) {
          existingForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const taskId = Number(body.querySelector('#swap-task-sel').value);
            try {
              await api.swapHabit(habit.id, dateStr, taskId);
              showToast('Habit swapped with ToDo', 'success');
              closeModal();
              await onSaved();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        }

        body.querySelector('#swap-new-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const title = body.querySelector('#swap-new-title').value.trim();
          if (!title) return;
          try {
            const created = await api.createTask({
              title,
              priority: 'high',
              due_date: dateStr,
              category: habit.category || 'General',
            });
            await api.swapHabit(habit.id, dateStr, created.task.id);
            showToast('ToDo created & swapped', 'success');
            closeModal();
            await onSaved();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      }
    );
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openHistoryModal(habitId) {
  try {
    const data = await api.habitHistory(habitId, selectedDate);
    openModal(
      `${data.habit.name} — History`,
      `<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px">
         <div class="kpi-card">
           <div class="kpi-label">Current Streak</div>
           <div class="kpi-value num">${data.streaks.currentStreak}</div>
         </div>
         <div class="kpi-card">
           <div class="kpi-label">Longest Streak</div>
           <div class="kpi-value num">${data.streaks.longestStreak}</div>
         </div>
         <div class="kpi-card">
           <div class="kpi-label">Monthly Rate</div>
           <div class="kpi-value num">${data.habit.monthlyRate ?? 0}%</div>
         </div>
       </div>
       <div class="form-group">
         <label>Recent Completions (Last 60 Days)</label>
         ${data.completedDates.length === 0
        ? '<p class="muted">No completions recorded yet.</p>'
        : `<div style="display:flex;flex-wrap:wrap;gap:6px">${data.completedDates
          .map((d) => `<span class="badge badge-green mono">${esc(d)}</span>`)
          .join('')}</div>`
      }
       </div>`
    );
  } catch (err) {
    showToast(err.message, 'error');
  }
}

export async function renderHabits(container) {
  const inc = showArchived || showAllHabits;
  const hKey = `/habits?date=${encodeURIComponent(selectedDate)}&includeArchived=${inc}`;
  const cachedH = getCached(hKey);
  const cachedG = getCached('/goals');

  const draw = ([data, goalsData]) => {
    const existingRail = container.querySelector('.habits-split-rail');
    if (existingRail) goalRailScrollLeft = existingRail.scrollLeft;

    const goals = (goalsData.goals || []).filter(
      (g) => g.status === 'active' && (!g.start_date || g.start_date <= selectedDate)
    );
    const existingCategories = data.habits.map((h) => h.category).filter(Boolean);

    const dayFiltered = showAllHabits
      ? data.habits
      : data.habits.filter((h) => h.status === 'archived' || h.scheduledToday);

    const unlinkedCount = dayFiltered.filter((h) => !h.goal_id).length;

    if (
      !selectedGoalTab ||
      (selectedGoalTab !== 'unlinked' && !goals.some((g) => String(g.id) === selectedGoalTab))
    ) {
      selectedGoalTab =
        unlinkedCount > 0 || goals.length === 0 ? 'unlinked' : String(goals[0].id);
    }

    const visibleHabits = dayFiltered.filter((h) => {
      if (selectedGoalTab === 'unlinked') return !h.goal_id;
      return String(h.goal_id) === selectedGoalTab;
    });

    const renderHabitRow = (h) => `
      <div class="item-row ${h.completedToday ? 'completed' : ''} ${h.hasAtomicConfig ? 'atomic-habit' : ''} ${h.completionTypeToday === 'atomic' ? 'atomic-done' : ''}"
           ${h.status !== 'archived' ? `${window.matchMedia('(pointer: fine)').matches ? 'draggable="true"' : ''} data-habit-id="${h.id}"` : ''}>
        <div class="item-left">
          <button type="button"
            class="check-btn ${h.completedToday ? 'checked' : ''}"
            data-toggle="${h.id}"
            ${h.status === 'archived' || selectedDate < h.start_date ? 'disabled' : ''}
            title="${selectedDate < h.start_date ? 'Before habit start date' : 'Toggle completion'}">
            ${h.completedToday ? '✓' : ''}
          </button>
          <div class="item-text">
            <div class="item-title">
              ${esc(h.name)}
              ${h.status === 'archived' ? '<span class="badge">Archived</span>' : ''}
              ${h.swappedTask ? `<span class="badge badge-medium">⇄ ${esc(h.swappedTask.title)}</span>` : ''}
            </div>
            <div class="item-meta">
              <span>Streak: <strong class="num">${h.currentStreak}d</strong></span>
            </div>
          </div>
        </div>
        <div class="item-actions">
          ${h.status !== 'archived' && h.hasAtomicConfig ? `<button type="button" class="btn btn-ghost btn-sm" data-atomic="${h.id}" title="${esc(h.atomic_version || 'Log 2-minute atomic version')}">⚡</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" data-habit-menu="${h.id}" aria-label="Habit actions">⋯</button>
        </div>
      </div>`;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Habits</h1>
          <p class="page-subtitle">
            ${showAllHabits
        ? 'Showing all habits (unfiltered)'
        : `Scheduled for ${esc(selectedDate)}`
      }
          </p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" id="toggle-archived-btn" title="Tap: toggle archived · Hold 5s: show all habits">
            ${showAllHabits ? 'Exit All Habits' : showArchived ? 'Hide Archived' : 'Show Archived'}
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="add-habit-btn">+ New Habit</button>
        </div>
      </div>

      <div class="habits-unified-card">
        <div class="habits-week-bar">
          ${(() => {
            const today = localTodayStr();
            const calCache = getCached(`/calendar?month=${encodeURIComponent(selectedDate.slice(0, 7))}`);
            const calMap = new Map((calCache?.days || []).map((c) => [c.date, c.indicator]));
            return getSunSatWeekDays(selectedDate)
              .map((w) => {
                const ind = w.date > today ? '' : calMap.get(w.date) || '';
                return `
                  <button type="button"
                    class="week-pill ${w.date === selectedDate ? 'active' : ''} ${w.date === today ? 'is-today' : ''}"
                    data-week-date="${w.date}">
                    <span class="week-pill-day">${w.dayName}</span>
                    <span class="week-pill-num">${w.dayNum}</span>
                    <span class="week-pill-dot ${ind}"></span>
                  </button>`;
              })
              .join('');
          })()}
        </div>

        <div class="habits-split">
          <div class="habits-split-main">
            <div class="item-list" id="habits-list">
              ${
                visibleHabits.length === 0
                  ? '<div class="empty-state">No habits scheduled for this goal today.</div>'
                  : visibleHabits.map(renderHabitRow).join('')
              }
            </div>
          </div>

          <aside class="habits-split-rail" aria-label="Goals">
            <div class="rail-heading">Goals</div>
            ${
              unlinkedCount > 0 || goals.length === 0
                ? `<button type="button" class="rail-item ${selectedGoalTab === 'unlinked' ? 'active' : ''}" data-goal-tab="unlinked">
                     <span class="rail-item-label">• General</span>
                     <span class="rail-count">${unlinkedCount}</span>
                   </button>`
                : ''
            }
            ${goals
              .map((g) => {
                const cnt = dayFiltered.filter((h) => Number(h.goal_id) === Number(g.id)).length;
                return `<button type="button" class="rail-item ${selectedGoalTab === String(g.id) ? 'active' : ''}" data-goal-tab="${g.id}">
                  <span class="rail-item-label">${esc(g.title)}</span>
                  <span class="rail-count">${cnt}</span>
                </button>`;
              })
              .join('')}
          </aside>
        </div>
      </div>
    `;

    const railEl = container.querySelector('.habits-split-rail');
    if (railEl) {
      railEl.scrollLeft = goalRailScrollLeft;
      railEl.addEventListener(
        'scroll',
        () => {
          goalRailScrollLeft = railEl.scrollLeft;
        },
        { passive: true }
      );
    }

    container.querySelectorAll('[data-goal-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedGoalTab = btn.dataset.goalTab;
        renderHabits(container);
      });
    });

    container.querySelectorAll('[data-week-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDate = btn.dataset.weekDate;
        renderHabits(container);
      });
    });

    const archBtn = container.querySelector('#toggle-archived-btn');
    let holdTimer = null;
    let holdProgressTimer = null;
    let longPressTriggered = false;
    const defaultLabel = archBtn.textContent.trim();

    const startHold = () => {
      if (showAllHabits) return;
      longPressTriggered = false;
      const startedAt = Date.now();
      holdProgressTimer = setInterval(() => {
        const elapsed = Date.now() - startedAt;
        if (elapsed >= 400) {
          const left = Math.max(1, Math.ceil((5000 - elapsed) / 1000));
          archBtn.textContent = `Hold ${left}s…`;
        }
      }, 200);
      holdTimer = setTimeout(() => {
        clearInterval(holdProgressTimer);
        longPressTriggered = true;
        showAllHabits = true;
        showToast('Showing all habits', 'success');
        renderHabits(container);
      }, 5000);
    };

    const cancelHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (holdProgressTimer) {
        clearInterval(holdProgressTimer);
        holdProgressTimer = null;
      }
      if (!longPressTriggered) {
        archBtn.textContent = defaultLabel;
      }
    };

    archBtn.addEventListener('mousedown', startHold);
    archBtn.addEventListener('touchstart', startHold, { passive: true });
    archBtn.addEventListener('mouseup', cancelHold);
    archBtn.addEventListener('mouseleave', cancelHold);
    archBtn.addEventListener('touchend', cancelHold);
    archBtn.addEventListener('touchcancel', cancelHold);

    archBtn.addEventListener('click', () => {
      if (longPressTriggered) {
        longPressTriggered = false;
        return;
      }
      if (showAllHabits) {
        showAllHabits = false;
      } else {
        showArchived = !showArchived;
      }
      renderHabits(container);
    });

    container.querySelector('#add-habit-btn').addEventListener('click', () => {
      openHabitModal(null, { goals, existingCategories }, () => renderHabits(container));
    });

    container.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.toggleHabit(btn.dataset.toggle, selectedDate, undefined, undefined, localTimeStr());
          await renderHabits(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-atomic]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.toggleHabit(btn.dataset.atomic, selectedDate, undefined, 'atomic', localTimeStr());
          await renderHabits(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-habit-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habit = data.habits.find((h) => String(h.id) === btn.dataset.habitMenu);
        if (!habit) return;
        const items = [];
        if (habit.status !== 'archived') {
          items.push({
            label: 'Swap with ToDo',
            onClick: () => openSwapModal(habit, selectedDate, () => renderHabits(container)),
          });
        }
        items.push(
          { label: 'History', onClick: () => openHistoryModal(habit.id) },
          {
            label: 'Edit',
            onClick: () =>
              openHabitModal(habit, { goals, existingCategories }, () => renderHabits(container)),
          },
          {
            label: habit.status === 'archived' ? 'Restore' : 'Archive',
            onClick: async () => {
              const next = habit.status === 'archived' ? 'active' : 'archived';
              try {
                await api.updateHabit(habit.id, { status: next }, selectedDate);
                showToast(next === 'archived' ? 'Habit archived' : 'Habit restored', 'success');
                await renderHabits(container);
              } catch (err) {
                showToast(err.message, 'error');
              }
            },
          },
          {
            label: 'Delete',
            danger: true,
            onClick: () =>
              confirmAction(
                'Delete Habit',
                'Permanently delete this habit and all its completion history?',
                async () => {
                  await api.deleteHabit(habit.id);
                  showToast('Habit deleted', 'success');
                  await renderHabits(container);
                }
              ),
          }
        );
        openActionMenu(btn, items);
      });
    });

    // Triple-tap on habit row to open Info Card
    container.querySelectorAll('[data-habit-id]').forEach((row) => {
      let tapCount = 0;
      let tapTimer = null;
      row.addEventListener('click', (e) => {
        if (e.target.closest('button, input')) return;
        tapCount++;
        clearTimeout(tapTimer);
        if (tapCount >= 3) {
          tapCount = 0;
          const habit = data.habits.find((h) => String(h.id) === row.dataset.habitId);
          if (habit) openHabitInfoModal(habit);
        } else {
          tapTimer = setTimeout(() => {
            tapCount = 0;
          }, 650);
        }
      });
    });

    // Invisible drag-and-drop reordering (desktop + touch)
    const listEl = container.querySelector('#habits-list');
    if (listEl) {
      let draggedEl = null;

      const persistOrder = async () => {
        const ids = [...listEl.querySelectorAll('[data-habit-id]')].map((el) =>
          Number(el.dataset.habitId)
        );
        if (ids.length > 1) {
          try {
            await api.reorderHabits(ids);
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      };

      listEl.querySelectorAll('[data-habit-id]').forEach((row) => {
          row.addEventListener('dragstart', (e) => {
            if (e.target.closest('button, input')) {
              e.preventDefault();
              return;
            }
            draggedEl = row;
            row.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
          });

          row.addEventListener('dragover', (e) => {
            if (!draggedEl || draggedEl === row) return;
            e.preventDefault();
            const rect = row.getBoundingClientRect();
            const after = e.clientY > rect.top + rect.height / 2;
            listEl.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
            if (after) {
              row.after(draggedEl);
            } else {
              row.classList.add('drag-over');
              row.before(draggedEl);
            }
          });

          row.addEventListener('drop', (e) => {
            e.preventDefault();
          });

          row.addEventListener('dragend', () => {
            if (draggedEl) draggedEl.classList.remove('dragging');
            listEl.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
            draggedEl = null;
            persistOrder();
          });

          // Touch hold-and-drag with smooth free-flowing movement & FLIP sibling glide
          let touchTimer = null;
          let touchDragging = false;
          let startX = 0;
          let startY = 0;
          let dragOriginY = 0;

          const animateSwap = (sibling, moveFn) => {
            const sibBefore = sibling.getBoundingClientRect().top;
            const selfBefore = row.getBoundingClientRect().top;
            moveFn();
            const sibAfter = sibling.getBoundingClientRect().top;
            const selfAfter = row.getBoundingClientRect().top;

            dragOriginY += selfAfter - selfBefore;

            const sibDelta = sibBefore - sibAfter;
            if (sibDelta !== 0) {
              sibling.style.transition = 'none';
              sibling.style.transform = `translate3d(0, ${sibDelta}px, 0)`;
              requestAnimationFrame(() => {
                sibling.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
                sibling.style.transform = 'translate3d(0, 0, 0)';
              });
            }
          };

          row.addEventListener('contextmenu', (e) => {
            if (touchDragging || touchTimer) e.preventDefault();
          });

          row.addEventListener(
            'touchstart',
            (e) => {
              if (e.target.closest('button, input') || e.touches.length !== 1) return;
              startX = e.touches[0].clientX;
              startY = e.touches[0].clientY;
              touchTimer = setTimeout(() => {
                touchDragging = true;
                draggedEl = row;
                dragOriginY = startY;
                row.style.transition = 'none';
                row.style.transform = 'translate3d(0, 0, 0) scale(1.02)';
                row.classList.add('dragging');
                if (navigator.vibrate) navigator.vibrate(20);
              }, 300);
            },
            { passive: true }
          );

          row.addEventListener(
            'touchmove',
            (e) => {
              if (!touchDragging) {
                if (touchTimer && e.touches.length === 1) {
                  const dx = Math.abs(e.touches[0].clientX - startX);
                  const dy = Math.abs(e.touches[0].clientY - startY);
                  if (dx > 10 || dy > 10) {
                    clearTimeout(touchTimer);
                    touchTimer = null;
                  }
                }
                return;
              }
              e.preventDefault();
              const touchY = e.touches[0].clientY;
              const dy = touchY - dragOriginY;
              row.style.transform = `translate3d(0, ${dy}px, 0) scale(1.02)`;

              const siblings = [...listEl.querySelectorAll('[data-habit-id]')].filter(
                (el) => el !== draggedEl
              );
              for (const sib of siblings) {
                const rect = sib.getBoundingClientRect();
                const mid = rect.top + rect.height / 2;
                const isBefore = sib.compareDocumentPosition(draggedEl) & Node.DOCUMENT_POSITION_FOLLOWING;
                if (isBefore && touchY < mid) {
                  animateSwap(sib, () => sib.before(draggedEl));
                  break;
                }
                if (!isBefore && touchY > mid) {
                  animateSwap(sib, () => sib.after(draggedEl));
                  break;
                }
              }
              const updatedDy = touchY - dragOriginY;
              row.style.transform = `translate3d(0, ${updatedDy}px, 0) scale(1.02)`;
            },
            { passive: false }
          );

          const endTouch = () => {
            clearTimeout(touchTimer);
            touchTimer = null;
            if (touchDragging) {
              touchDragging = false;
              row.style.transition = 'transform 160ms cubic-bezier(0.2, 0, 0, 1)';
              row.style.transform = 'translate3d(0, 0, 0)';
              setTimeout(() => {
                row.classList.remove('dragging');
                row.style.transition = '';
                row.style.transform = '';
              }, 170);
              draggedEl = null;
              persistOrder();
            }
          };
          row.addEventListener('touchend', endTouch);
          row.addEventListener('touchcancel', endTouch);
        });
    }
  };

  if (cachedH && cachedG) {
    draw([cachedH, cachedG]);
  } else if (!container.firstElementChild || container.querySelector('.loading-state')) {
    container.innerHTML = '<div class="loading-state">Loading habits…</div>';
  }

  try {
    const fresh = await Promise.all([api.habits(selectedDate, inc), api.goals()]);
    draw(fresh);
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
