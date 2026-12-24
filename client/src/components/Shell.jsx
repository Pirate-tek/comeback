import { useEffect, useRef, useState } from 'react';
import { Activity, CalendarDays, CircleDot, Command, Focus, LayoutDashboard, ListTodo, RefreshCw, Settings, Target } from 'lucide-react';
import { useQuery, useIsFetching, useQueryClient } from '@tanstack/react-query';
import { queries } from '../api/queries';
import { formatDate } from '../utils/dates';
import { Modal, useToast } from './ui';

export const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'habits', label: 'Habits', icon: CircleDot },
  { id: 'tasks', label: 'ToDo', icon: ListTodo },
  { id: 'goals', label: 'My Goals', mobile: 'Goals', icon: Target },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', mobile: 'Stats', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function CommandPalette({ today, navigate, close, toggleFocus, logHabit, focusMode }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(0);
  const list = useRef(null);
  const dashboard = useQuery(queries.dashboard(today));
  const commands = [
    ...navigation.map(({ id, label }) => ({ id, label: `Go to ${label}`, group: 'View', run: () => navigate(id) })),
    { id: 'focus', label: focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode', group: 'Mode', run: toggleFocus },
    ...(dashboard.data?.habits || []).map((habit) => ({
      id: `habit-${habit.id}`, label: `${habit.completed ? 'Uncheck' : 'Complete'} ${habit.name}`,
      group: 'Habit', run: () => logHabit(habit),
    })),
  ].filter(({ label }) => label.toLowerCase().includes(search.trim().toLowerCase()));
  const active = Math.min(selected, Math.max(0, commands.length - 1));
  useEffect(() => {
    list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  function run(command) {
    if (!command) return;
    close();
    command.run();
  }
  return <Modal title="Command palette" close={close}>
    <input className="mb-3 w-full" aria-label="Search commands" placeholder="Search views or habits…" data-initial-focus
      value={search} onChange={(event) => { setSearch(event.target.value); setSelected(0); }}
      onKeyDown={(event) => {
        const count = commands.length;
        if (event.key === 'Enter') { event.preventDefault(); run(commands[active]); }
        if (count && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
          event.preventDefault();
          setSelected((active + count + (event.key === 'ArrowDown' ? 1 : -1)) % count);
        }
      }} />
    <ul ref={list} className="max-h-72 overflow-y-auto">
      {commands.map((command, index) => <li key={command.id}>
        <button type="button" data-active={index === active} onClick={() => run(command)}
          className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-raised data-[active=true]:bg-raised">
          <span>{command.label}</span><span className="badge">{command.group}</span>
        </button>
      </li>)}
      {!commands.length && <li className="p-3 text-sm text-muted">No matching commands.</li>}
    </ul>
  </Modal>;
}

export default function Shell({ user, view, navigate, children, today, logHabit }) {
  const [focus, setFocus] = useState(false);
  const [palette, setPalette] = useState(false);
  const fetching = useIsFetching();
  const client = useQueryClient();
  const toast = useToast();
  const main = useRef(null);
  const previousView = useRef(view);
  const toggleFocus = () => setFocus((value) => !value);

  useEffect(() => {
    if (previousView.current !== view) main.current?.focus();
    previousView.current = view;
  }, [view]);

  useEffect(() => {
    function shortcut(event) {
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        if (!palette && document.querySelector('dialog[open]')) return;
        event.preventDefault();
        setPalette(!palette);
      } else if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.target.closest?.('input, textarea, select, [contenteditable], dialog') &&
        !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setPalette(true);
      }
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [palette]);

  async function sync() {
    try {
      await client.refetchQueries({ type: 'active' }, { throwOnError: true });
      toast('Synced with server');
    } catch (error) {
      if (error.status !== 401) toast(error.message, 'error');
    }
  }

  function navLinks(mobile = false) {
    return navigation.filter(({ id }) => !mobile || id !== 'settings').map(({ id, label, mobile: shortLabel, icon: Icon }) =>
      <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}
        className={mobile ? 'nav-link min-w-0 flex-1 flex-col gap-1 px-0.5 text-[10px]' : 'nav-link w-full'}>
        <Icon size={17} aria-hidden="true" /><span>{mobile ? shortLabel || label : label}</span>
      </button>);
  }

  return <>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-panel focus:p-2">Skip to content</a>
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-line bg-canvas/90 px-3 backdrop-blur sm:px-6">
      <button type="button" className="flex min-w-0 items-center gap-2" onClick={() => navigate('overview')}>
        <span className="rounded-md bg-accent px-2 py-1 font-mono text-sm font-bold text-slate-950">CB</span>
        <span className="text-xs font-bold tracking-wider sm:text-sm">COMEBACK</span>
      </button>
      <span className="mr-auto hidden pl-4 text-sm text-muted md:inline">{formatDate(today)}</span>
      <div className="flex items-center gap-0.5 sm:gap-1">
        <button className="button quiet px-2" aria-label="Command palette (Ctrl+K)" onClick={() => setPalette(true)}><Command size={16} /><span className="hidden sm:inline">K</span></button>
        <button className={`button quiet px-2 ${focus ? 'text-accent' : ''}`} aria-label="Focus Mode" aria-pressed={focus} onClick={toggleFocus}>
          <Focus size={16} /><span className="hidden sm:inline">Focus</span>
        </button>
        <button className="button quiet px-2" aria-label={fetching ? 'Syncing' : 'Sync now'} disabled={Boolean(fetching)} onClick={sync}>
          <RefreshCw size={16} className={fetching ? 'motion-safe:animate-spin' : ''} />
        </button>
        <button className="button quiet px-2" aria-label="Account settings" onClick={() => navigate('settings')}>
          <span className="grid h-6 w-6 place-items-center rounded-full bg-raised text-xs text-accent">{user.name?.[0]?.toUpperCase() || 'U'}</span>
          <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
        </button>
      </div>
    </header>
    <div className="mx-auto flex max-w-[1600px]">
      {!focus && <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-52 shrink-0 self-start border-r border-line p-3 md:block">
        <nav aria-label="Primary navigation" className="grid gap-1">{navLinks()}</nav>
      </aside>}
      <main ref={main} id="main-content" tabIndex={-1}
        className={`group/main mx-auto min-w-0 flex-1 px-3 pt-5 sm:px-6 sm:pt-7 ${focus ? 'max-w-5xl pb-8' : 'pb-28 md:pb-8'}`}
        data-focus={focus}>
        {children}
      </main>
    </div>
    {!focus && <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-canvas/95 px-1 pt-1 backdrop-blur md:hidden"
      style={{ paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom))' }}>{navLinks(true)}</nav>}
    {palette && <CommandPalette today={today} navigate={navigate} close={() => setPalette(false)}
      focusMode={focus} toggleFocus={toggleFocus} logHabit={logHabit} />}
  </>;
}
