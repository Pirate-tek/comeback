import { api, getCached } from '../api.js';
import { localTodayStr, formatDisplayDate, esc } from '../utils.js';

let currentMonth = localTodayStr().slice(0, 7);
let selectedDay = localTodayStr();

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export async function renderCalendar(container, { onlyDay = false } = {}) {
  const today = localTodayStr();
  const cKey = `/calendar?month=${encodeURIComponent(currentMonth)}`;
  const dKey = `/calendar/day?date=${encodeURIComponent(selectedDay)}`;
  const cachedC = getCached(cKey);
  const cachedD = getCached(dKey);

  const draw = ([calData, dayData]) => {

    const [y, m] = currentMonth.split('-').map(Number);
    const firstWeekday = new Date(y, m - 1, 1).getDay(); // 0=Sun..6=Sat
    const leadingBlanks = Array.from({ length: firstWeekday }, () => '<div class="cal-cell empty"></div>').join('');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Calendar &amp; History</h1>
          <p class="page-subtitle">Inspect daily execution across time</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <button type="button" class="btn btn-sm" id="cal-prev">← Prev</button>
          <span class="mono" style="min-width:130px;text-align:center;font-weight:600">${esc(monthLabel(currentMonth))}</span>
          <button type="button" class="btn btn-sm" id="cal-next">Next →</button>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Monthly Overview</h2>
            <div style="display:flex;gap:10px;font-size:11px;color:var(--muted)">
              <span><span style="color:var(--green)">●</span> All</span>
              <span><span style="color:var(--amber)">●</span> Partial</span>
              <span><span style="color:var(--red)">●</span> None</span>
            </div>
          </div>
          <div class="calendar-grid">
            ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
              .map((w) => `<div class="cal-weekday">${w}</div>`)
              .join('')}
            ${leadingBlanks}
            ${calData.days
              .map((d) => {
                const dayNum = Number(d.date.slice(8));
                const dotClass = d.date > today ? 'future' : d.indicator;
                return `
                  <button type="button"
                    class="cal-cell ${d.date === today ? 'today' : ''} ${d.date === selectedDay ? 'selected' : ''}"
                    data-day="${d.date}"
                    title="${d.date}: ${d.completed}/${d.total}">
                    <span class="cal-day-num mono">${dayNum}</span>
                    <span class="cal-dot ${dotClass}"></span>
                  </button>`;
              })
              .join('')}
          </div>
        </section>

        <section class="card" id="cal-day-panel">
          <div class="card-header">
            <h2 class="card-title">${esc(formatDisplayDate(dayData.date))}</h2>
            <span class="badge mono">${dayData.completionPercentage !== null ? `${dayData.completionPercentage}%` : 'No schedule'}</span>
          </div>

          <div class="form-stack">
            <div>
              <div class="kpi-label">Habits Completed (${dayData.habitsCompleted.length})</div>
              ${
                dayData.habitsCompleted.length === 0
                  ? '<div class="muted">None</div>'
                  : `<div style="display:flex;flex-wrap:wrap;gap:6px">${dayData.habitsCompleted
                      .map((h) => `<span class="badge badge-green">${esc(h.name)}</span>`)
                      .join('')}</div>`
              }
            </div>

            <div>
              <div class="kpi-label">Habits Missed (${dayData.habitsMissed.length})</div>
              ${
                dayData.habitsMissed.length === 0
                  ? '<div class="muted">None</div>'
                  : `<div style="display:flex;flex-wrap:wrap;gap:6px">${dayData.habitsMissed
                      .map((h) => `<span class="badge badge-high">${esc(h.name)}</span>`)
                      .join('')}</div>`
              }
            </div>

            <div>
              <div class="kpi-label">ToDos Completed On Time (${dayData.tasksCompleted.length})</div>
              ${
                dayData.tasksCompleted.length === 0
                  ? '<div class="muted">None</div>'
                  : `<ul style="margin:4px 0;padding-left:18px">${dayData.tasksCompleted
                      .map((t) => `<li>${esc(t.title)}</li>`)
                      .join('')}</ul>`
              }
            </div>

            <div>
              <div class="kpi-label">ToDos Missed / Late (${dayData.tasksPending.length})</div>
              ${
                dayData.tasksPending.length === 0
                  ? '<div class="muted">None</div>'
                  : `<ul style="margin:4px 0;padding-left:18px">${dayData.tasksPending
                      .map((t) => `<li>${esc(t.title)}</li>`)
                      .join('')}</ul>`
              }
            </div>
          </div>
        </section>
      </div>
    `;

    container.querySelector('#cal-prev').addEventListener('click', () => {
      currentMonth = shiftMonth(currentMonth, -1);
      renderCalendar(container);
    });
    container.querySelector('#cal-next').addEventListener('click', () => {
      currentMonth = shiftMonth(currentMonth, 1);
      renderCalendar(container);
    });
    container.querySelectorAll('[data-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDay = btn.dataset.day;
        renderCalendar(container, { onlyDay: true });
      });
    });
  };

  if (cachedC && cachedD) {
    draw([cachedC, cachedD]);
  } else if (!container.querySelector('.calendar-grid')) {
    container.innerHTML = '<div class="loading-state">Loading calendar…</div>';
  } else if (onlyDay) {
    const dayPanel = container.querySelector('#cal-day-panel');
    if (dayPanel) dayPanel.style.opacity = '0.6';
  }

  try {
    const fresh = await Promise.all([
      api.calendar(currentMonth),
      api.calendarDay(selectedDay),
    ]);
    draw(fresh);
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
