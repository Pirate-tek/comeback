import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { cacheUser, getCachedUser, getToken, saveSession, sessionExpired } from './api/client';
import { queries } from './api/queries';
import { useHabitToggle } from './components/HabitRow';
import Shell, { navigation } from './components/Shell';
import { QueryState, ToastProvider } from './components/ui';
import AuthPage from './pages/AuthPage';
import CalendarPage from './pages/CalendarPage';
import GoalsPage from './pages/GoalsPage';
import HabitsPage from './pages/HabitsPage';
import OverviewPage from './pages/OverviewPage';
import SettingsPage from './pages/SettingsPage';
import TodoPage from './pages/TodoPage';
import { localTodayStr } from './utils/dates';
import './styles.css';

const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const pages = {
  overview: OverviewPage, habits: HabitsPage, tasks: TodoPage, goals: GoalsPage,
  calendar: CalendarPage, analytics: AnalyticsPage, settings: SettingsPage,
};
const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchInterval: 60_000,
      retry: (count, error) => count < 1 && (!error.status || error.status >= 500),
    },
  },
});

function currentView() {
  const route = window.location.hash.slice(1);
  return navigation.some(({ id }) => id === route) ? route : 'overview';
}

function Workspace({ user, onUserUpdated, logout }) {
  const [view, setView] = useState(currentView);
  const [create, setCreate] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const today = localTodayStr(now);
  const habitToggle = useHabitToggle(today);
  useEffect(() => {
    const updateNow = () => setNow(new Date());
    const clock = setInterval(updateNow, 15_000);
    document.addEventListener('visibilitychange', updateNow);
    return () => {
      clearInterval(clock);
      document.removeEventListener('visibilitychange', updateNow);
    };
  }, []);
  useEffect(() => {
    const onNavigation = () => { setView(currentView()); setCreate(false); };
    window.addEventListener('popstate', onNavigation);
    window.addEventListener('hashchange', onNavigation);
    return () => {
      window.removeEventListener('popstate', onNavigation);
      window.removeEventListener('hashchange', onNavigation);
    };
  }, []);
  function navigate(next, newItem = false) {
    if (currentView() !== next) window.history.pushState(null, '', `#${next}`);
    setView(next);
    setCreate(newItem);
  }
  const Page = pages[view];
  return <Shell user={user} view={view} navigate={navigate} today={today} logHabit={(habit) => {
    if (!habitToggle.isPending) habitToggle.mutate({ habit });
  }}>
    <Suspense fallback={<p role="status" className="text-muted">Loading analytics…</p>}>
      <Page today={today} now={now} user={user} onUserUpdated={onUserUpdated} logout={logout}
        habitToggle={habitToggle} navigate={navigate} create={create} clearCreate={() => setCreate(false)} />
    </Suspense>
  </Shell>;
}

function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(getToken);
  const [user, setUser] = useState(getCachedUser);
  const me = useQuery({ ...queries.me(), enabled: Boolean(token), refetchInterval: false });

  function updateUser(updated) {
    if (!token || token !== getToken()) return;
    cacheUser(updated);
    queryClient.setQueryData(queries.me().queryKey, { user: updated });
    setUser(updated);
  }

  function startSession(session) {
    queryClient.clear();
    saveSession(session);
    setToken(session.token);
    setUser(session.user);
    queryClient.setQueryData(queries.me().queryKey, { user: session.user });
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function logout() {
    saveSession(null);
    queryClient.clear();
    setToken(null);
    setUser(null);
  }

  useEffect(() => {
    function expiry() {
      saveSession(null);
      queryClient.clear();
      setToken(null);
      setUser(null);
    }
    function syncSession(event) {
      if (event.storageArea !== localStorage || getToken() === token) return;
      queryClient.clear();
      setToken(getToken());
      setUser(getCachedUser());
    }
    window.addEventListener(sessionExpired, expiry);
    window.addEventListener('storage', syncSession);
    return () => {
      window.removeEventListener(sessionExpired, expiry);
      window.removeEventListener('storage', syncSession);
    };
  }, [queryClient, token]);

  useEffect(() => {
    if (!token || token !== getToken()) return;
    if (me.data?.user) {
      cacheUser(me.data.user);
      setUser(me.data.user);
    } else if (me.error?.status === 404) {
      window.dispatchEvent(new Event(sessionExpired));
    }
  }, [token, me.data, me.error]);

  if (!token) return <AuthPage onSession={startSession} />;
  if (!user) return <main className="mx-auto mt-12 max-w-md space-y-3 p-4">
    <QueryState query={me} pending="Loading your workspace…" />
    <button className="button" onClick={logout}>Sign out</button>
  </main>;
  return <Workspace key={user.id} user={user} onUserUpdated={updateUser} logout={logout} />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={client}><ToastProvider><App /></ToastProvider></QueryClientProvider>
  </StrictMode>,
);
