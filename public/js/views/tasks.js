import { api } from '../api.js';
import {
  localTodayStr,
  esc,
  showToast,
  openModal,
  closeModal,
  confirmAction,
} from '../utils.js';

let statusFilter = 'all';

function openTaskModal(task, onSaved) {
  const isEdit = Boolean(task);
  openModal(
    isEdit ? 'Edit Task' : 'New Daily Task',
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
          <label for="t-due">Due Date</label>
          <input id="t-due" type="date" required value="${esc(task?.due_date || localTodayStr())}" />
        </div>
      </div>
      <div class="form-group">
        <label for="t-cat">Category</label>
        <input id="t-cat" type="text" value="${esc(task?.category || 'General')}" placeholder="General, Career, Study…" />
      </div>
      <div id="t-error" class="form-error hidden"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn" id="t-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Task' : 'Create Task'}</button>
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
          due_date: body.querySelector('#t-due').value,
          category: body.querySelector('#t-cat').value.trim() || 'General',
        };
        try {
          if (isEdit) {
            await api.updateTask(task.id, payload);
            showToast('Task updated', 'success');
          } else {
            await api.createTask(payload);
            showToast('Task created', 'success');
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
  container.innerHTML = '<div class="loading-state">Loading tasks…</div>';

  try {
    const data = await api.tasks(today);
    const filtered =
      statusFilter === 'all'
        ? data.tasks
        : data.tasks.filter((t) => t.status === statusFilter);

    const groups = [
      { key: 'high', label: 'Must Do (High Priority)' },
      { key: 'medium', label: 'Should Do (Medium Priority)' },
      { key: 'low', label: 'Could Do (Low Priority)' },
    ];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Daily Tasks</h1>
          <p class="page-subtitle">Specific outcomes organized by execution priority</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <select id="task-filter" style="width:auto">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Tasks</option>
            <option value="pending" ${statusFilter === 'pending' ? 'selected' : ''}>Pending</option>
            <option value="completed" ${statusFilter === 'completed' ? 'selected' : ''}>Completed</option>
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="add-task-btn">+ New Task</button>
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
                          const isOverdue = t.due_date < today && t.status === 'pending';
                          return `
                            <div class="item-row ${t.status === 'completed' ? 'completed' : ''} ${g.key === 'high' && t.status === 'pending' ? 'high-priority' : isOverdue ? 'overdue' : ''}">
                              <div class="item-left">
                                <button type="button" class="check-btn ${t.status === 'completed' ? 'checked' : ''}" data-toggle="${t.id}" data-status="${t.status}">
                                  ${t.status === 'completed' ? '✓' : ''}
                                </button>
                                <div class="item-text">
                                  <div class="item-title">${esc(t.title)}</div>
                                  <div class="item-meta">
                                    <span>${esc(t.category)}</span>
                                    <span class="mono" style="${isOverdue ? 'color:var(--amber)' : ''}">
                                      Due: ${esc(t.due_date)}${isOverdue ? ' (Overdue)' : ''}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div style="display:flex;gap:4px;flex-shrink:0">
                                <button type="button" class="btn btn-ghost btn-sm" data-edit="${t.id}">Edit</button>
                                <button type="button" class="btn btn-ghost btn-sm" data-delete="${t.id}">Delete</button>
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
        try {
          await api.updateTask(btn.dataset.toggle, { status: nextStatus });
          await renderTasks(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = data.tasks.find((t) => String(t.id) === btn.dataset.edit);
        if (task) openTaskModal(task, () => renderTasks(container));
      });
    });

    container.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        confirmAction('Delete Task', 'Are you sure you want to delete this task?', async () => {
          await api.deleteTask(btn.dataset.delete);
          showToast('Task deleted', 'success');
          await renderTasks(container);
        });
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
  }
}
