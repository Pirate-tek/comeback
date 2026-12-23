import { api, getToken, setToken, getCachedUser, setCachedUser, clearApiCache, getCached } from './api.js';
import { localTodayStr, localTimeStr, formatDisplayDate, closeModal, showToast, esc } from './utils.js';
import { renderDashboard } from './views/dashboard.js';
import { renderHabits } from './views/habits.js';
import { renderTasks } from './views/tasks.js';
import { renderGoals } from './views/goals.js';
import { renderCalendar } from './views/calendar.js';
import { renderAnalytics } from './views/analytics.js';
import { renderSettings } from './views/settings.js';

const VIEWS = {
  dashboard: renderDashboard,
  habits: renderHabits,
  tasks: renderTasks,
  goals: renderGoals,
  calendar: renderCalendar,
  analytics: renderAnalytics,
  settings: renderSettings,
};

let currentUser = null;
let currentView = 'dashboard';
let authMode = 'login';

const authScreen = document.getElementById('auth-screen');
const appShell = document.getElementById('app-shell');
const viewContainer = document.getElementById('view-container');

function updateHeaderUser() {
  if (!currentUser) return;
  document.getElementById('user-name-label').textContent = currentUser.name;
  document.getElementById('user-avatar').textContent = (currentUser.name[0] || 'U').toUpperCase();
  document.getElementById('topbar-date').textContent = formatDisplayDate(localTodayStr());
}

function setActiveNav(view) {
  document.querySelectorAll('[data-view]').forEach((el) => {
    el.classList.toggle('active', el.dataset.view === view);
  });
}

async function navigate(view) {
  if (!VIEWS[view]) view = 'dashboard';
  currentView = view;
  setActiveNav(view);
  await VIEWS[view](viewContainer, {
    user: currentUser,
    navigate,
    onUserUpdated: (u) => {
      currentUser = u;
      updateHeaderUser();
    },
    onLogout: logout,
  });
}

function showAuth() {
  authScreen.classList.remove('hidden');
  appShell.classList.add('hidden');
}

function showApp() {
  authScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  updateHeaderUser();
}

function logout() {
  setToken(null);
  clearApiCache();
  currentUser = null;
  showAuth();
}

// Auth form handling
document.querySelectorAll('.auth-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    authMode = tab.dataset.authMode;
    document.querySelectorAll('.auth-tab').forEach((t) => t.classList.toggle('active', t === tab));
    document.getElementById('auth-name-group').classList.toggle('hidden', authMode === 'login');
    document.getElementById('auth-submit').textContent =
      authMode === 'login' ? 'Sign In' : 'Create Account';
    document.getElementById('auth-error').classList.add('hidden');
  });
});

document.getElementById('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('auth-error');
  errEl.classList.add('hidden');

  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const name = document.getElementById('auth-name').value.trim();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  try {
    const res =
      authMode === 'register'
        ? await api.register({ name, email, password, timezone })
        : await api.login({ email, password });

    setToken(res.token);
    setCachedUser(res.user);
    currentUser = res.user;
    showApp();
    await navigate('dashboard');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

// Navigation bindings
document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.view));
});

document.getElementById('user-pill').addEventListener('click', () => navigate('settings'));
document.getElementById('sync-btn').addEventListener('click', async () => {
  await navigate(currentView);
  showToast('Synced with server', 'success');
});

// Modal close bindings
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-backdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modal-backdrop') closeModal();
});

// Focus Mode
function toggleFocusMode() {
  const active = document.body.classList.toggle('focus-mode');
  document.getElementById('focus-btn')?.classList.toggle('active', active);
}
document.getElementById('focus-btn')?.addEventListener('click', toggleFocusMode);

// Command Palette (Ctrl+K / /)
const cmdkBackdrop = document.getElementById('cmdk-backdrop');
const cmdkInput = document.getElementById('cmdk-input');
const cmdkList = document.getElementById('cmdk-list');
let cmdkSelectedIdx = 0;
let cmdkItems = [];

function getCommandActions() {
  const today = localTodayStr();
  const dash = getCached(`/dashboard?date=${encodeURIComponent(today)}`);
  const actions = [
    { label: 'Go to Overview', hint: 'View', run: () => navigate('dashboard') },
    { label: 'Go to Habits', hint: 'View', run: () => navigate('habits') },
    { label: 'Go to ToDo', hint: 'View', run: () => navigate('tasks') },
    { label: 'Go to My Goals', hint: 'View', run: () => navigate('goals') },
    { label: 'Go to Calendar', hint: 'View', run: () => navigate('calendar') },
    { label: 'Go to Analytics', hint: 'View', run: () => navigate('analytics') },
    { label: 'Go to Settings', hint: 'View', run: () => navigate('settings') },
    { label: 'Toggle Focus Mode', hint: 'Mode', run: toggleFocusMode },
  ];
  if (dash?.habits) {
    for (const h of dash.habits) {
      actions.push({
        label: `${h.completed ? 'Uncheck' : 'Complete'} "${h.name}"`,
        hint: 'Habit',
        run: async () => {
          await api.toggleHabit(h.id, today, undefined, undefined, localTimeStr());
          showToast(`${h.name} updated`, 'success');
          await navigate(currentView);
        },
      });
    }
  }
  return actions;
}

function renderCmdkList() {
  const q = cmdkInput.value.trim().toLowerCase();
  const all = getCommandActions();
  cmdkItems = q ? all.filter((a) => a.label.toLowerCase().includes(q)) : all;
  cmdkSelectedIdx = Math.min(cmdkSelectedIdx, Math.max(0, cmdkItems.length - 1));

  cmdkList.innerHTML =
    cmdkItems.length === 0
      ? '<div class="muted" style="padding:12px;text-align:center">No matching commands</div>'
      : cmdkItems
          .map(
            (item, idx) => `
          <button type="button" class="cmdk-item ${idx === cmdkSelectedIdx ? 'selected' : ''}" data-cmdk-idx="${idx}">
            <span>${esc(item.label)}</span>
            <span class="cmdk-hint">${esc(item.hint)}</span>
          </button>`
          )
          .join('');

  cmdkList.querySelectorAll('[data-cmdk-idx]').forEach((btn) => {
    btn.addEventListener('click', () => runCmdkItem(Number(btn.dataset.cmdkIdx)));
  });
}

function openCmdk() {
  if (!currentUser) return;
  cmdkInput.value = '';
  cmdkSelectedIdx = 0;
  cmdkBackdrop.classList.remove('hidden');
  renderCmdkList();
  cmdkInput.focus();
}

function closeCmdk() {
  cmdkBackdrop.classList.add('hidden');
}

async function runCmdkItem(idx) {
  const item = cmdkItems[idx];
  closeCmdk();
  if (item) await item.run();
}

document.getElementById('cmdk-btn')?.addEventListener('click', openCmdk);
cmdkBackdrop.addEventListener('click', (e) => {
  if (e.target === cmdkBackdrop) closeCmdk();
});
cmdkInput.addEventListener('input', () => {
  cmdkSelectedIdx = 0;
  renderCmdkList();
});
cmdkInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    cmdkSelectedIdx = (cmdkSelectedIdx + 1) % Math.max(1, cmdkItems.length);
    renderCmdkList();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    cmdkSelectedIdx = (cmdkSelectedIdx - 1 + Math.max(1, cmdkItems.length)) % Math.max(1, cmdkItems.length);
    renderCmdkList();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    runCmdkItem(cmdkSelectedIdx);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal();
    closeCmdk();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (cmdkBackdrop.classList.contains('hidden')) openCmdk();
    else closeCmdk();
  } else if (
    e.key === '/' &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
  ) {
    e.preventDefault();
    openCmdk();
  }
});

// Periodic background refresh for cross-device sync (every 60s when tab is active)
setInterval(() => {
  if (currentUser && document.visibilityState === 'visible') {
    document.getElementById('topbar-date').textContent = formatDisplayDate(localTodayStr());
  }
}, 60000);

// Boot
async function boot() {
  const token = getToken();
  if (!token) {
    showAuth();
    return;
  }

  const cachedUser = getCachedUser();
  if (cachedUser) {
    currentUser = cachedUser;
    showApp();
    navigate('dashboard');
    api
      .me()
      .then((res) => {
        currentUser = res.user;
        setCachedUser(res.user);
        updateHeaderUser();
      })
      .catch((err) => {
        if (err.status === 401) {
          logout();
        }
      });
    return;
  }

  try {
    const res = await api.me();
    currentUser = res.user;
    setCachedUser(res.user);
    showApp();
    await navigate('dashboard');
  } catch {
    logout();
  }
}

boot();
