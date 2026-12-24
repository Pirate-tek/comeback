import { useRef } from 'react';
import { ArrowLeftRight, Zap } from 'lucide-react';
import { api } from '../api/client';
import { useSave } from '../api/queries';
import { localTimeStr } from '../utils/dates';
import { ActionMenu, CheckButton, useToast } from './ui';
import { habitWindow } from './HabitForm';

export function useHabitToggle(date) {
  const toast = useToast();
  return useSave(({ habit, atomic }) => {
    const completed = habit.completedToday ?? habit.completed;
    return api.toggleHabit(habit.id, {
      date,
      completed: atomic ? !completed || habit.completionTypeToday !== 'atomic' : !completed,
      completion_type: atomic ? 'atomic' : 'full',
      logged_time: localTimeStr(),
    });
  }, { onError: (error) => toast(error.message, 'error') });
}

export default function HabitRow({ habit, toggle, pending, disabled, info, actions, handle, passed }) {
  const taps = useRef({ count: 0, when: 0 });
  const checked = habit.completedToday ?? habit.completed;
  const archived = habit.status === 'archived';
  const openInfo = (event) => {
    if (!actions || event.detail === 0) { info(); return; }
    const when = Date.now();
    const count = when - taps.current.when < 450 ? taps.current.count + 1 : 1;
    taps.current = { count: count === 3 ? 0 : count, when };
    if (count === 3) info();
  };
  return <div className={`row min-h-[4.25rem] ${habit.hasAtomicConfig ? 'atomic' : ''}`}>
    {handle}
    <CheckButton checked={checked} label={`${checked ? 'Uncheck' : 'Complete'} ${habit.name}`}
      onClick={() => toggle({ habit })} disabled={disabled || archived} busy={pending} />
    <div className="min-w-0 flex-1">
      <button type="button" className={`block max-w-full break-words text-left text-sm font-medium ${checked ? 'text-muted line-through' : ''}`}
        onClick={openInfo} aria-label={`Details for ${habit.name}`} title={actions ? 'Triple-tap for habit details' : 'Habit details'}>{habit.name}</button>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className={passed ? 'text-amber-300' : ''}>{habitWindow(habit)}</span>
        <span>{habit.currentStreak || 0}d streak</span>
        {habit.completionTypeToday === 'atomic' && <span className="text-amber-300">Atomic</span>}
        {habit.loggedTimeToday && <span>{habit.loggedTimeToday}</span>}
        {archived && <span className="badge">Archived</span>}
        {habit.swappedTask && <span className="badge gap-1"><ArrowLeftRight size={12} /> {habit.swappedTask.title}</span>}
      </div>
    </div>
    {habit.hasAtomicConfig && !archived && <button className="button quiet px-2 text-amber-300 aria-disabled:opacity-60"
      title={habit.atomic_version || 'Log atomic version'} aria-label={`Log atomic version of ${habit.name}`}
      aria-pressed={habit.completionTypeToday === 'atomic'} disabled={disabled} aria-disabled={pending || undefined}
      onClick={() => { if (!pending) toggle({ habit, atomic: true }); }}><Zap size={17} /></button>}
    {actions && <ActionMenu label={`Actions for ${habit.name}`} items={actions} />}
  </div>;
}
