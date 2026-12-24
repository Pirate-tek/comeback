const TOKEN_KEY = 'comeback_token';
const USER_KEY = 'comeback_user';

/** @typedef {import('./types').User} User */
/** @typedef {import('./types').Habit} Habit */
/** @typedef {import('./types').Task} Task */
/** @typedef {{ token: string, user: User }} Session */
/** @typedef {{ method?: string, body?: object, signal?: AbortSignal, auth?: boolean }} RequestOptions */

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export function getCachedUser() {
  try {
    return getToken() ? JSON.parse(localStorage.getItem(USER_KEY)) : null;
  } catch {
    return null;
  }
}

export function cacheUser(user) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

export function saveSession(session) {
  if (session) localStorage.setItem(TOKEN_KEY, session.token);
  else localStorage.removeItem(TOKEN_KEY);
  cacheUser(session?.user);
}

export const sessionExpired = 'comeback:session-expired';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** @template T @param {string} path @param {RequestOptions} options @returns {Promise<T>} */
async function request(path, { auth = true, method = 'GET', body, signal } = {}) {
  const token = auth ? getToken() : null;
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`/api${path}`, {
    method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token && token === getToken()) {
      window.dispatchEvent(new Event(sessionExpired));
    }
    throw new ApiError(data?.error || `Request failed (${response.status})`, response.status);
  }
  if (data === null) throw new ApiError('Expected a JSON response from the server', response.status);
  return data;
}

const dateQuery = (date) => new URLSearchParams({ date });
/** @template T @param {string} path @param {string} method @param {object} [body] @returns {Promise<T>} */
const send = (path, method, body) => request(path, { method, body });

export const api = {
  /** @returns {Promise<Session>} */
  login: (body) => request('/auth/login', { auth: false, method: 'POST', body }),
  /** @returns {Promise<Session>} */
  register: (body) => request('/auth/register', { auth: false, method: 'POST', body }),
  /** @returns {Promise<{user: User}>} */
  me: (signal) => request('/auth/me', { signal }),
  /** @returns {Promise<{user: User}>} */
  updateMe: (body) => send('/auth/me', 'PATCH', body),
  exportData: () => request('/export'),
  /** @returns {Promise<import('./types').Dashboard>} */
  dashboard: (date, signal) => request(`/dashboard?${dateQuery(date)}`, { signal }),
  /** @returns {Promise<{date: string, habits: Habit[]}>} */
  habits: (date, archived, signal) => request(`/habits?${new URLSearchParams({ date, includeArchived: archived })}`, { signal }),
  /** @returns {Promise<{habit: Habit}>} */
  createHabit: (body) => send('/habits', 'POST', body),
  /** @returns {Promise<{habit: Habit}>} */
  updateHabit: (id, body, date) => send(`/habits/${id}?${dateQuery(date)}`, 'PATCH', body),
  deleteHabit: (id) => send(`/habits/${id}`, 'DELETE'),
  toggleHabit: (id, body) => send(`/habits/${id}/toggle`, 'POST', body),
  /** @returns {Promise<{date: string, swappedTask: Habit['swappedTask']}>} */
  swapHabit: (id, date, task_id) => send(`/habits/${id}/swap`, 'POST', { date, task_id }),
  reorderHabits: (ids) => send('/habits/reorder', 'POST', { ids }),
  /** @returns {Promise<{habit: Habit, streaks: import('./types').Streaks, completedDates: string[]}>} */
  habitHistory: (id, date, signal) => request(`/habits/${id}/history?${dateQuery(date)}`, { signal }),
  /** @returns {Promise<{date: string, tasks: Task[]}>} */
  tasks: (date, signal) => request(`/tasks?${dateQuery(date)}`, { signal }),
  /** @returns {Promise<{task: Task}>} */
  createTask: (body) => send('/tasks', 'POST', body),
  /** @returns {Promise<{task: Task}>} */
  updateTask: (id, body) => send(`/tasks/${id}`, 'PATCH', body),
  /** @returns {Promise<{mode: 'skip' | 'swap', task: Task, replacement?: Task}>} */
  skipTask: (id, body) => send(`/tasks/${id}/skip`, 'POST', body),
  deleteTask: (id) => send(`/tasks/${id}`, 'DELETE'),
  /** @returns {Promise<{goals: import('./types').Goal[]}>} */
  goals: (date, signal) => request(`/goals?${dateQuery(date)}`, { signal }),
  createGoal: (body) => send('/goals', 'POST', body),
  updateGoal: (id, body) => send(`/goals/${id}`, 'PATCH', body),
  deleteGoal: (id) => send(`/goals/${id}`, 'DELETE'),
  /** @returns {Promise<{month: string, days: import('./types').CalendarDay[]}>} */
  calendar: (month, signal) => request(`/calendar?${new URLSearchParams({ month })}`, { signal }),
  /** @returns {Promise<import('./types').DayBreakdown>} */
  calendarDay: (date, signal) => request(`/calendar/day?${dateQuery(date)}`, { signal }),
  /** @returns {Promise<import('./types').Analytics>} */
  analytics: (date, signal) => request(`/analytics?${dateQuery(date)}`, { signal }),
};
