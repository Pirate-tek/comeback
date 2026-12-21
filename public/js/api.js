const TOKEN_KEY = 'comeback_token';
const USER_KEY = 'comeback_user';
const CACHE_PREFIX = 'cb_cache_';
const memCache = new Map();

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
}

export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

export function getCached(key) {
  if (memCache.has(key)) return memCache.get(key);
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    memCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function setCached(key, data) {
  memCache.set(key, data);
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function clearApiCache() {
  memCache.clear();
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore
  }
}

async function request(path, options = {}) {
  const dot = document.querySelector('.sync-dot');
  if (dot) dot.classList.add('syncing');

  try {
    const method = (options.method || 'GET').toUpperCase();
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

    if (method === 'GET') {
      setCached(path, data);
    } else {
      clearApiCache();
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
  reorderHabits: (ids) => request('/habits/reorder', { method: 'POST', body: { ids } }),
  habitHistory: (id, date) =>
    request(`/habits/${id}/history?date=${encodeURIComponent(date)}`),

  tasks: (date) => request(`/tasks?date=${encodeURIComponent(date)}`),
  createTask: (body) => request('/tasks', { method: 'POST', body }),
  updateTask: (id, body) => request(`/tasks/${id}`, { method: 'PATCH', body }),
  skipTask: (id, body) => request(`/tasks/${id}/skip`, { method: 'POST', body }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),

  goals: (date = '') => request(date ? `/goals?date=${encodeURIComponent(date)}` : '/goals'),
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

let renderSeq = 0;
export async function swrLoad(container, cacheKey, fetcher, renderFn, loadingText = 'Loading…') {
  const seq = String(++renderSeq);
  container.dataset.renderSeq = seq;

  const cached = cacheKey ? getCached(cacheKey) : null;
  if (cached) {
    renderFn(cached);
  } else if (!container.firstElementChild || container.querySelector('.loading-state')) {
    container.innerHTML = `<div class="loading-state">${loadingText}</div>`;
  }

  const fresh = await fetcher();
  if (container.dataset.renderSeq === seq) {
    renderFn(fresh);
  }
}
