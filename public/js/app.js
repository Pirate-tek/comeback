import { api, getToken, setToken, getCachedUser, setCachedUser, clearApiCache } from './api.js';
import { localTodayStr, formatDisplayDate, closeModal, showToast } from './utils.js';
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
  const pill = document.getElementById('user-pill');
  if (pill) pill.classList.toggle('active', view === 'settings');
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
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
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
