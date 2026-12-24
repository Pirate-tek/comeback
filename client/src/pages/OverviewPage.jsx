import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { queries } from '../api/queries';
import HabitRow from '../components/HabitRow';
import { HabitInfo, habitWindow } from '../components/HabitForm';
import { Empty, PageHeader, Panel, Progress, QueryState, Ring } from '../components/ui';
import { formatDate, localTimeStr, weekdays } from '../utils/dates';
import { SkipTaskDialog, TaskRow, useTaskToggle } from './TodoPage';

function passed(habit, time) {
  const end = habit.target_end_time || habit.target_time;
  return Boolean(end && end < time);
}

function orderedHabits(habits, time) {
  function group(habit) {
    if (habit.completed) return 3;
    if (!habit.target_time) return 2;
    return passed(habit, time) ? 1 : 0;
  }
  return [...habits].sort((a, b) => group(a) - group(b) || (a.target_time || '99:99').localeCompare(b.target_time || '99:99'));
}

function nextFocus(tasks, habits, time) {
  const pending = tasks.filter((task) => task.status === 'pending');
  const high = pending.find((task) => task.priority === 'high');
  if (high) return { task: high, label: 'Must Do' };
  const next = habits.find((habit) => !habit.completed && !passed(habit, time));
  if (next) return { habit: next, label: habitWindow(next) };
  if (pending.length) return { task: pending[0], label: 'Pending ToDo' };
  const late = habits.find((habit) => !habit.completed);
  return late ? { habit: late, label: `Catch up · ${habitWindow(late)}` } : null;
}

function Manage({ onClick, children }) {
  return <button className="button quiet" onClick={onClick}>{children}<ArrowRight size={14} /></button>;
}

export default function OverviewPage({ today, now, navigate, habitToggle }) {
  const query = useQuery(queries.dashboard(today));
  const taskToggle = useTaskToggle(today);
  const [info, setInfo] = useState(null);
  const [skip, setSkip] = useState(null);
  const data = query.data;
  const time = localTimeStr(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const dayPercent = Math.round(minutes / 1440 * 100);
  const left = 1440 - minutes;
  const habits = data ? orderedHabits(data.habits, time) : [];
  const focus = data ? nextFocus(data.tasks, habits, time) : null;
  const busy = habitToggle.isPending || taskToggle.isPending;

  return <div className="stack">
    <PageHeader title="Overview" subtitle={formatDate(today)}>
      <button className="button" onClick={() => navigate('habits', true)}><Plus size={16} /> Habit</button>
      <button className="button primary" onClick={() => navigate('tasks', true)}><Plus size={16} /> ToDo</button>
    </PageHeader>
    <QueryState query={query} pending="Loading overview…" />
    {data && <>
      <div className="split">
        <Panel>
          <div className="mb-4 flex items-center gap-4">
            <Ring value={data.dailyCompletionPct} label="Daily execution" />
            <div>
              <h2 className="label uppercase">Daily execution</h2>
              <p className="mt-1 text-base font-semibold sm:text-lg">{data.completedToday}/{data.totalTodayHabits} Habits · {data.completedTodayTodos}/{data.totalTodayTodos} ToDos</p>
            </div>
          </div>
          <div className="mb-2 flex flex-wrap justify-between gap-1 font-mono text-xs text-muted">
            <span>{time} · {dayPercent}% of day</span><span>{Math.floor(left / 60)}h {left % 60}m left</span>
          </div>
          <Progress value={dayPercent} label="Day elapsed" />
        </Panel>
        <div className="stack">
          <section className={`panel flex items-center justify-between gap-3 ${focus ? 'border-amber-700/60' : 'border-emerald-800'}`}>
            <div className="min-w-0">
              <h2 className={`label uppercase ${focus ? 'text-amber-300' : 'text-emerald-300'}`}>Focus now {focus && `· ${focus.label}`}</h2>
              <p className="mt-1 break-words font-semibold">{focus?.task?.title || focus?.habit?.name || 'All habits and ToDos cleared for today'}</p>
            </div>
            {focus && <button className="button primary" disabled={busy}
              onClick={() => focus.task ? taskToggle.mutate(focus.task) : habitToggle.mutate({ habit: focus.habit })}>Done <Check size={16} /></button>}
          </section>
          <div className="grid grid-cols-3 gap-2">
            {[
              ['Streak', `${data.currentStreak}d`, `Best ${data.longestStreak}d`],
              ['Week score', `${data.weeklyScore}%`, 'Sun–Sat average'],
              ['Goals', data.goals.length, `${data.tasks.filter((task) => task.status === 'pending').length} pending ToDos`],
            ].map(([label, value, detail]) => <div key={label} className="panel p-2.5 sm:p-3">
              <div className="label">{label}</div><div className="font-mono text-xl font-semibold">{value}</div>
              <div className="text-xs text-muted">{detail}</div>
            </div>)}
          </div>
        </div>
      </div>
      <div className="split">
        <Panel title="Today's Habits" actions={<Manage onClick={() => navigate('habits')}>Manage</Manage>}>
          <div className="grid max-h-[18.5rem] auto-rows-max gap-2 overflow-y-auto p-0.5">
            {habits.length ? habits.map((habit) => <HabitRow key={habit.id} habit={habit} pending={busy}
              toggle={habitToggle.mutate} passed={!habit.completed && passed(habit, time)} info={() => setInfo(habit)} />) : <Empty>No habits scheduled today.</Empty>}
          </div>
        </Panel>
        <Panel title="Today's ToDo & Overdue" actions={<Manage onClick={() => navigate('tasks')}>Manage</Manage>}>
          <div className="grid max-h-[18.5rem] auto-rows-max gap-2 overflow-y-auto p-0.5">
            {data.tasks.length ? data.tasks.map((task) => <TaskRow key={task.id} task={task} today={today}
              pending={busy} toggle={taskToggle.mutate} skip={setSkip} />) : <Empty>No ToDos scheduled today.</Empty>}
          </div>
        </Panel>
      </div>
      <div className="split group-data-[focus=true]/main:hidden">
        <Panel title="Weekly performance" actions={<Manage onClick={() => navigate('analytics')}>Analytics</Manage>}>
          <div className="grid grid-cols-7 gap-2">
            {data.weekDays.map((day, index) => <div key={day.date} className="min-w-0"
              title={`${day.date}: ${day.completed}/${day.total} (${day.percentage}%)`}>
              <div className="flex h-20 items-end overflow-hidden rounded bg-raised">
                <div className="w-full rounded bg-accent" style={{ height: `${day.isFuture ? 0 : day.percentage}%` }} />
              </div>
              <div className="pt-1 text-center text-xs text-muted">{weekdays[index]}</div>
            </div>)}
          </div>
        </Panel>
        <Panel title="Long-term goal progress" actions={<Manage onClick={() => navigate('goals')}>Goals</Manage>}>
          {!data.goals.length && <Empty>No active goals yet.</Empty>}
          <div className="stack">{data.goals.map((goal) => <div key={goal.id}>
            <div className="mb-1 flex justify-between gap-2 text-sm"><span>{goal.title}</span><span className="text-muted">{goal.progress}%</span></div>
            <Progress value={goal.progress} label={goal.title} />
          </div>)}</div>
        </Panel>
      </div>
    </>}
    {info && <HabitInfo habit={info} close={() => setInfo(null)} />}
    {skip && <SkipTaskDialog task={skip} today={today} close={() => setSkip(null)} />}
  </div>;
}
