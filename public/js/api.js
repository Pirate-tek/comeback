const TOKEN_KEY = 'comeback_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const dot = document.querySelector('.sync-dot');
  if (dot) dot.classList.add('syncing');

  try {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`/api${path}`, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    if (dot) dot.classList.remove('syncing');
  }
}

export const api = {
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  me: () => request('/auth/me'),
  updateMe: (body) => request('/auth/me', { method: 'PATCH', body }),
  exportData: () => request('/export'),

  dashboard: (date) => request(`/dashboard?date=${encodeURIComponent(date)}`),

  habits: (date, includeArchived = false) =>
    request(`/habits?date=${encodeURIComponent(date)}&includeArchived=${includeArchived}`),
  createHabit: (body) => request('/habits', { method: 'POST', body }),
  updateHabit: (id, body, date) =>
    request(`/habits/${id}?date=${encodeURIComponent(date)}`, { method: 'PATCH', body }),
  deleteHabit: (id) => request(`/habits/${id}`, { method: 'DELETE' }),
  toggleHabit: (id, date, completed, completion_type, logged_time) =>
    request(`/habits/${id}/toggle`, {
      method: 'POST',
      body: { date, completed, completion_type, logged_time },
    }),
  swapHabit: (id, date, task_id) =>
    request(`/habits/${id}/swap`, { method: 'POST', body: { date, task_id } }),
  habitHistory: (id, date) =>
    request(`/habits/${id}/history?date=${encodeURIComponent(date)}`),

  tasks: (date) => request(`/tasks?date=${encodeURIComponent(date)}`),
  createTask: (body) => request('/tasks', { method: 'POST', body }),
  updateTask: (id, body) => request(`/tasks/${id}`, { method: 'PATCH', body }),
  skipTask: (id, body) => request(`/tasks/${id}/skip`, { method: 'POST', body }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),

  goals: () => request('/goals'),
  createGoal: (body) => request('/goals', { method: 'POST', body }),
  updateGoal: (id, body) => request(`/goals/${id}`, { method: 'PATCH', body }),
  deleteGoal: (id) => request(`/goals/${id}`, { method: 'DELETE' }),
  addMilestone: (goalId, body) =>
    request(`/goals/${goalId}/milestones`, { method: 'POST', body }),
  updateMilestone: (goalId, milestoneId, body) =>
    request(`/goals/${goalId}/milestones/${milestoneId}`, { method: 'PATCH', body }),
  deleteMilestone: (goalId, milestoneId) =>
    request(`/goals/${goalId}/milestones/${milestoneId}`, { method: 'DELETE' }),

  calendar: (month) => request(`/calendar?month=${encodeURIComponent(month)}`),
  calendarDay: (date) => request(`/calendar/day?date=${encodeURIComponent(date)}`),
  analytics: (date) => request(`/analytics?date=${encodeURIComponent(date)}`),
};
