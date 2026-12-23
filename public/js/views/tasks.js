import { api, swrLoad } from '../api.js';
import {
  localTodayStr,
  esc,
  showToast,
  openModal,
  closeModal,
  confirmAction,
  openActionMenu,
} from '../utils.js';

let statusFilter = 'all';

export function openSkipTaskModal(task, allTasks, today, onSaved) {
  const candidates = (allTasks || []).filter(
    (t) => t.id !== task.id && t.status === 'pending'
  );

  openModal(
    `Skip "${task.title}"`,
    `<div class="form-stack">
      <div class="card" style="padding:12px">
        <div style="font-weight:600;margin-bottom:4px">Option 1: Skip (Counts in Consistency Tracker)</div>
        <p class="muted" style="margin:0 0 10px;font-size:12.5px">
          Marks this ToDo as skipped for ${esc(task.due_date || today)} and records it as missed in your consistency score.
        </p>
        <button type="button" class="btn btn-danger btn-sm" id="skip-only-btn">Skip This ToDo</button>
      </div>

      <div class="card" style="padding:12px">
        <div style="font-weight:600;margin-bottom:4px">Option 2: Swap with Another ToDo (Reschedule to Backlog)</div>
        <p class="muted" style="margin:0 0 10px;font-size:12.5px">
          Replaces it with another ToDo for ${esc(task.due_date || today)} and moves this ToDo to an unscheduled date so you can pick when to do it later (does not hurt consistency).
        </p>

        ${
          candidates.length > 0
            ? `<form id="swap-existing-todo" class="form-stack" style="margin-bottom:10px">
                 <div class="form-group">
                   <label for="rep-todo-sel">Swap with Existing ToDo</label>
                   <select id="rep-todo-sel">
                     ${candidates
                       .map(
                         (c) =>
                           `<option value="${c.id}">${esc(c.title)}${c.due_date ? ` (${esc(c.due_date)})` : ' (Backlog)'}</option>`
                       )
                       .join('')}
                   </select>
                 </div>
                 <button type="submit" class="btn btn-primary btn-sm">Swap &amp; Reschedule Original</button>
               </form>`
            : ''
        }

        <form id="swap-new-todo" class="form-stack">
          <div class="form-group">
            <label for="rep-todo-title">Or Create Replacement ToDo</label>
            <input id="rep-todo-title" type="text" required placeholder="Replacement ToDo for ${esc(task.due_date || today)}" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn-sm" id="skip-cancel">Cancel</button>
            <button type="submit" class="btn btn-sm">Create &amp; Swap</button>
          </div>
        </form>
      </div>
    </div>`,
    (body) => {
      body.querySelector('#skip-cancel').addEventListener('click', closeModal);

      body.querySelector('#skip-only-btn').addEventListener('click', async () => {
        try {
          await api.skipTask(task.id, { mode: 'skip', date: today });
          showToast('ToDo skipped (recorded in consistency)', 'info');
          closeModal();
          await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      const existingForm = body.querySelector('#swap-existing-todo');
      if (existingForm) {
        existingForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const repId = Number(body.querySelector('#rep-todo-sel').value);
          try {
            await api.skipTask(task.id, {
              mode: 'swap',
              replacement_task_id: repId,
              date: today,
            });
            showToast('Swapped & moved original ToDo to Backlog', 'success');
            closeModal();
            await onSaved();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      }

      body.querySelector('#swap-new-todo').addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = body.querySelector('#rep-todo-title').value.trim();
        if (!title) return;
        try {
          await api.skipTask(task.id, {
            mode: 'swap',
            replacement_title: title,
            date: today,
          });
          showToast('Replacement created & original moved to Backlog', 'success');
          closeModal();
          await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  );
}

function openTaskModal(task, onSaved) {
  const isEdit = Boolean(task);
  const dueVal = isEdit ? task.due_date || '' : localTodayStr();

  openModal(
    isEdit ? 'Edit ToDo' : 'New ToDo',
    `<form id="task-form" class="form-stack">
      <div class="form-group">
        <label for="t-title">Title *</label>
        <input id="t-title" type="text" required value="${esc(task?.title || '')}" placeholder="Specific outcome to achieve" />
      </div>
      <div class="form-group">
        <label for="t-desc">Description</label>
        <textarea id="t-desc" placeholder="Optional notes">${esc(task?.description || '')}</textarea>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="t-priority">Priority</label>
          <select id="t-priority">
            <option value="high" ${task?.priority === 'high' ? 'selected' : ''}>Must Do (High)</option>
            <option value="medium" ${!task || task.priority === 'medium' ? 'selected' : ''}>Should Do (Medium)</option>
            <option value="low" ${task?.priority === 'low' ? 'selected' : ''}>Could Do (Low)</option>
          </select>
        </div>
        <div class="form-group">
          <label for="t-due">Due Date (leave empty for Backlog)</label>
          <input id="t-due" type="date" value="${esc(dueVal)}" />
        </div>
      </div>
      <div id="t-error" class="form-error hidden"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" id="t-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save ToDo' : 'Create ToDo'}</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#t-cancel').addEventListener('click', closeModal);
      body.querySelector('#task-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = body.querySelector('#t-error');
        errEl.classList.add('hidden');
        const payload = {
          title: body.querySelector('#t-title').value.trim(),
          description: body.querySelector('#t-desc').value.trim(),
          priority: body.querySelector('#t-priority').value,
          due_date: body.querySelector('#t-due').value || null,
        };
        try {
          if (isEdit) {
            await api.updateTask(task.id, payload);
            showToast('ToDo updated', 'success');
          } else {
            await api.createTask(payload);
            showToast('ToDo created', 'success');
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

export async function renderTasks(container) {
  const today = localTodayStr();
  try {
    await swrLoad(
      container,
      `/tasks?date=${encodeURIComponent(today)}`,
      () => api.tasks(today),
      (data) => {
        const filtered = data.tasks.filter((t) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'backlog') return !t.due_date && t.status === 'pending';
      return t.status === statusFilter;
    });

    const groups = [
      { key: 'high', label: 'Must Do (High Priority)' },
      { key: 'medium', label: 'Should Do (Medium Priority)' },
      { key: 'low', label: 'Could Do (Low Priority)' },
    ];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>ToDo</h1>
          <p class="page-subtitle">Specific outcomes organized by execution priority</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <select id="task-filter" style="width:auto">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All ToDos</option>
            <option value="pending" ${statusFilter === 'pending' ? 'selected' : ''}>Pending</option>
            <option value="completed" ${statusFilter === 'completed' ? 'selected' : ''}>Completed</option>
            <option value="skipped" ${statusFilter === 'skipped' ? 'selected' : ''}>Skipped</option>
            <option value="backlog" ${statusFilter === 'backlog' ? 'selected' : ''}>Backlog (No Date)</option>
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="add-task-btn">+ New ToDo</button>
        </div>
      </div>

      ${
        filtered.length === 0
          ? '<div class="empty-state">No tasks match the current filter.</div>'
          : groups
              .map((g) => {
                const items = filtered.filter((t) => t.priority === g.key);
                if (items.length === 0) return '';
                return `
                  <section class="card" style="margin-bottom:14px">
                    <div class="card-header">
                      <h2 class="card-title">${esc(g.label)}</h2>
                      <span class="badge">${items.length}</span>
                    </div>
                    <div class="item-list">
                      ${items
                        .map((t) => {
                          const isOverdue = Boolean(t.due_date) && t.due_date < today && t.status === 'pending';
                          const isSkipped = t.status === 'skipped';
                          return `
                            <div class="item-row ${t.status === 'completed' || isSkipped ? 'completed' : ''} ${g.key === 'high' && t.status === 'pending' ? 'high-priority' : isOverdue ? 'overdue' : ''}">
                              <div class="item-left">
                                <button type="button" class="check-btn ${t.status === 'completed' ? 'checked' : ''}" data-toggle="${t.id}" data-status="${t.status}">
                                  ${t.status === 'completed' ? '✓' : isSkipped ? '–' : ''}
                                </button>
                                <div class="item-text">
                                  <div class="item-title">
                                    ${esc(t.title)}
                                    ${isSkipped ? '<span class="badge badge-medium">Skipped</span>' : ''}
                                    ${!t.due_date && t.status === 'pending' ? '<span class="badge">Backlog</span>' : ''}
                                  </div>
                                  <div class="item-meta">
                                    <span class="mono" style="${isOverdue ? 'color:var(--amber)' : ''}">
                                      ${t.due_date ? `Due: ${esc(t.due_date)}${isOverdue ? ' (Overdue)' : ''}` : 'No date (Backlog)'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div class="item-actions">
                                ${t.status === 'pending' ? `<button type="button" class="btn btn-ghost btn-sm" data-skip="${t.id}">Skip</button>` : ''}
                                <button type="button" class="btn btn-ghost btn-sm" data-task-menu="${t.id}" aria-label="ToDo actions">⋯</button>
                              </div>
                            </div>`;
                        })
                        .join('')}
                    </div>
                  </section>`;
              })
              .join('')
      }
    `;

    container.querySelector('#task-filter').addEventListener('change', (e) => {
      statusFilter = e.target.value;
      renderTasks(container);
    });

    container.querySelector('#add-task-btn').addEventListener('click', () => {
      openTaskModal(null, () => renderTasks(container));
    });

    container.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.status === 'completed' ? 'pending' : 'completed';
        const isDone = nextStatus === 'completed';
        const row = btn.closest('.item-row');
        btn.classList.toggle('checked', isDone);
        btn.textContent = isDone ? '✓' : '';
        if (row) row.classList.toggle('completed', isDone);
        try {
          await api.updateTask(btn.dataset.toggle, {
            status: nextStatus,
            completed_date: isDone ? today : null,
          });
          await renderTasks(container);
        } catch (err) {
          showToast(err.message, 'error');
          await renderTasks(container);
        }
      });
    });

    container.querySelectorAll('[data-skip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = data.tasks.find((t) => String(t.id) === btn.dataset.skip);
        if (task) openSkipTaskModal(task, data.tasks, today, () => renderTasks(container));
      });
    });

    container.querySelectorAll('[data-task-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = data.tasks.find((t) => String(t.id) === btn.dataset.taskMenu);
        if (!task) return;
        openActionMenu(btn, [
          {
            label: 'Edit',
            onClick: () => openTaskModal(task, () => renderTasks(container)),
          },
          {
            label: 'Delete',
            danger: true,
            onClick: () =>
              confirmAction('Delete Task', 'Are you sure you want to delete this task?', async () => {
                await api.deleteTask(task.id);
                showToast('Task deleted', 'success');
                await renderTasks(container);
              }),
          },
        ]);
      });
    });
      },
      'Loading tasks…'
    );
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
