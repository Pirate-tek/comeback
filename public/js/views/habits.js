import { api } from '../api.js';
import {
  localTodayStr,
  esc,
  showToast,
  openModal,
  closeModal,
  confirmAction,
} from '../utils.js';

const CATEGORIES = [
  'Learning',
  'Physical Fitness',
  'Career',
  'Personal Development',
  'Productivity',
  'Other',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let selectedDate = localTodayStr();
let showArchived = false;

function formatFreq(habit) {
  if (habit.frequency_type === 'daily') return 'Daily';
  if (habit.frequency_type === 'weekdays') {
    const days = (habit.frequency_days || []).map((d) => WEEKDAYS[d]).join(', ');
    return days || 'Specific days';
  }
  return `${habit.weekly_target}x / week`;
}

function openHabitModal(habit, onSaved) {
  const isEdit = Boolean(habit);
  const freqType = habit?.frequency_type || 'daily';
  const freqDays = new Set(habit?.frequency_days || [1, 2, 3, 4, 5]);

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
      <div class="form-row">
        <div class="form-group">
          <label for="h-cat">Category</label>
          <select id="h-cat">
            ${CATEGORIES.map(
              (c) => `<option value="${esc(c)}" ${habit?.category === c ? 'selected' : ''}>${esc(c)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="h-start">Start Date</label>
          <input id="h-start" type="date" required value="${esc(habit?.start_date || localTodayStr())}" />
        </div>
      </div>
      <div class="form-group">
        <label for="h-freq">Frequency</label>
        <select id="h-freq">
          <option value="daily" ${freqType === 'daily' ? 'selected' : ''}>Daily</option>
          <option value="weekdays" ${freqType === 'weekdays' ? 'selected' : ''}>Specific Weekdays</option>
          <option value="custom_weekly" ${freqType === 'custom_weekly' ? 'selected' : ''}>Custom Weekly Target</option>
        </select>
      </div>
      <div id="h-weekdays-wrap" class="form-group ${freqType === 'weekdays' ? '' : 'hidden'}">
        <label>Select Days</label>
        <div class="weekday-pills">
          ${WEEKDAYS.map(
            (lbl, idx) =>
              `<button type="button" class="day-pill ${freqDays.has(idx) ? 'active' : ''}" data-day="${idx}">${lbl}</button>`
          ).join('')}
        </div>
      </div>
      <div id="h-weekly-wrap" class="form-group ${freqType === 'custom_weekly' ? '' : 'hidden'}">
        <label for="h-target">Times per week (1–7)</label>
        <input id="h-target" type="number" min="1" max="7" value="${habit?.weekly_target || 4}" />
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
      const wkWrap = body.querySelector('#h-weekly-wrap');

      freqSel.addEventListener('change', () => {
        wdWrap.classList.toggle('hidden', freqSel.value !== 'weekdays');
        wkWrap.classList.toggle('hidden', freqSel.value !== 'custom_weekly');
      });

      body.querySelectorAll('.day-pill').forEach((pill) => {
        pill.addEventListener('click', () => pill.classList.toggle('active'));
      });

      body.querySelector('#h-cancel').addEventListener('click', closeModal);
      body.querySelector('#habit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = body.querySelector('#h-error');
        errEl.classList.add('hidden');

        const selectedDays = [...body.querySelectorAll('.day-pill.active')].map((p) =>
          Number(p.dataset.day)
        );

        const payload = {
          name: body.querySelector('#h-name').value.trim(),
          description: body.querySelector('#h-desc').value.trim(),
          category: body.querySelector('#h-cat').value,
          start_date: body.querySelector('#h-start').value,
          frequency_type: freqSel.value,
          frequency_days: selectedDays,
          weekly_target: Number(body.querySelector('#h-target').value) || 4,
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

async function openHistoryModal(habitId) {
  try {
    const data = await api.habitHistory(habitId, selectedDate);
    openModal(
      `${data.habit.name} — History`,
      `<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px">
         <div class="kpi-card">
           <div class="kpi-label">Current Streak</div>
           <div class="kpi-value num">${data.streaks.currentStreak}d</div>
         </div>
         <div class="kpi-card">
           <div class="kpi-label">Longest Streak</div>
           <div class="kpi-value num">${data.streaks.longestStreak}d</div>
         </div>
         <div class="kpi-card">
           <div class="kpi-label">Monthly Rate</div>
           <div class="kpi-value num">${data.habit.monthlyRate ?? 0}%</div>
         </div>
       </div>
       <div class="form-group">
         <label>Recent Completions (Last 60 Days)</label>
         ${
           data.completedDates.length === 0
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
  container.innerHTML = '<div class="loading-state">Loading habits…</div>';
  try {
    const data = await api.habits(selectedDate, showArchived);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Habits</h1>
          <p class="page-subtitle">Date-specific tracking &amp; streak accountability</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <input id="habit-date-picker" type="date" value="${esc(selectedDate)}" style="width:auto" />
          <button type="button" class="btn btn-sm" id="toggle-archived-btn">
            ${showArchived ? 'Hide Archived' : 'Show Archived'}
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="add-habit-btn">+ New Habit</button>
        </div>
      </div>

      <div class="item-list">
        ${
          data.habits.length === 0
            ? '<div class="empty-state">No habits found. Create your first habit to start tracking consistency.</div>'
            : data.habits
                .map(
                  (h) => `
              <div class="item-row ${h.completedToday ? 'completed' : ''}">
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
                    </div>
                    <div class="item-meta">
                      <span>${esc(h.category)}</span>
                      <span>${esc(formatFreq(h))}</span>
                      <span>Streak: <strong class="num">${h.currentStreak}</strong> (Best: ${h.longestStreak})</span>
                      <span>Week: ${h.weeklyRate ?? 0}%</span>
                    </div>
                  </div>
                </div>
                <div style="display:flex;gap:4px;flex-shrink:0">
                  <button type="button" class="btn btn-ghost btn-sm" data-history="${h.id}">History</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-edit="${h.id}">Edit</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-archive="${h.id}" data-status="${h.status}">
                    ${h.status === 'archived' ? 'Restore' : 'Archive'}
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" data-delete="${h.id}">Delete</button>
                </div>
              </div>`
                )
                .join('')
        }
      </div>
    `;

    container.querySelector('#habit-date-picker').addEventListener('change', (e) => {
      if (e.target.value) {
        selectedDate = e.target.value;
        renderHabits(container);
      }
    });

    container.querySelector('#toggle-archived-btn').addEventListener('click', () => {
      showArchived = !showArchived;
      renderHabits(container);
    });

    container.querySelector('#add-habit-btn').addEventListener('click', () => {
      openHabitModal(null, () => renderHabits(container));
    });

    container.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.toggleHabit(btn.dataset.toggle, selectedDate);
          await renderHabits(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-history]').forEach((btn) => {
      btn.addEventListener('click', () => openHistoryModal(btn.dataset.history));
    });

    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habit = data.habits.find((h) => String(h.id) === btn.dataset.edit);
        if (habit) openHabitModal(habit, () => renderHabits(container));
      });
    });

    container.querySelectorAll('[data-archive]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const next = btn.dataset.status === 'archived' ? 'active' : 'archived';
        try {
          await api.updateHabit(btn.dataset.archive, { status: next }, selectedDate);
          showToast(next === 'archived' ? 'Habit archived' : 'Habit restored', 'success');
          await renderHabits(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        confirmAction(
          'Delete Habit',
          'Permanently delete this habit and all its completion history?',
          async () => {
            await api.deleteHabit(btn.dataset.delete);
            showToast('Habit deleted', 'success');
            await renderHabits(container);
          }
        );
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
