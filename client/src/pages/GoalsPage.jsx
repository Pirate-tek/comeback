import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Unlink } from 'lucide-react';
import { api } from '../api/client';
import { queries, useSave } from '../api/queries';
import HabitForm, { habitFrequency } from '../components/HabitForm';
import { ActionMenu, ConfirmDialog, Empty, Field, FormActions, Modal, PageHeader, Panel, QueryState, Ring, useToast } from '../components/ui';

const categories = ['Career', 'Technical Skills', 'Education', 'Fitness', 'Financial', 'Personal Development'];
const statuses = { active: 'Active', completed: 'Completed', on_hold: 'On hold' };

function GoalForm({ goal, today, close }) {
  const toast = useToast();
  const save = useSave((body) => goal ? api.updateGoal(goal.id, body) : api.createGoal(body), {
    onSuccess: () => { toast(goal ? 'Goal updated' : 'Goal created'); close(); },
  });
  return <Modal title={goal ? 'Edit goal' : 'New goal'} close={close}>
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(event.currentTarget));
      save.mutate({ ...body, title: body.title.trim(), target_date: body.target_date || null });
    }}>
      <Field label="Goal title"><input name="title" defaultValue={goal?.title} required data-initial-focus /></Field>
      <Field label="Description"><textarea name="description" defaultValue={goal?.description} rows={3} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category"><select name="category" defaultValue={goal?.category || 'Career'}>
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select></Field>
        <Field label="Status"><select name="status" defaultValue={goal?.status || 'active'}>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <Field label="Start date"><input type="date" name="start_date" defaultValue={goal?.start_date || today} required /></Field>
        <Field label="Target date (optional)"><input type="date" name="target_date" defaultValue={goal?.target_date || ''} /></Field>
      </div>
      <FormActions close={close} pending={save.isPending} label={goal ? 'Save goal' : 'Create goal'} error={save.error?.message} />
    </form>
  </Modal>;
}

function LinkHabit({ goal, today, close, create }) {
  const habits = useQuery(queries.habits(today));
  const options = habits.data?.habits.filter((habit) => Number(habit.goal_id) !== Number(goal.id)) || [];
  const toast = useToast();
  const save = useSave((id) => api.updateHabit(id, { goal_id: goal.id }, today), {
    onSuccess: () => { toast('Habit linked'); close(); },
  });
  return <Modal title={`Link Habit to ${goal.title}`} close={close}>
    <div className="stack">
      <QueryState query={habits} pending="Loading habits…" />
      {options.length > 0 && <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        save.mutate(Number(new FormData(event.currentTarget).get('habit')));
      }}>
        <Field label="Choose an existing habit"><select name="habit">
          {options.map((habit) => <option key={habit.id} value={habit.id}>{habit.name}{habit.goal_title ? ` (move from ${habit.goal_title})` : ''}</option>)}
        </select></Field>
        <button className="button primary justify-self-start" disabled={save.isPending}>Link selected habit</button>
      </form>}
      {habits.data && !options.length && <Empty>No other active habits are available to link.</Empty>}
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
      <button className="button justify-self-start" disabled={save.isPending} onClick={create}><Plus size={16} /> Create a linked habit</button>
    </div>
  </Modal>;
}

function Pictograph({ data, dots }) {
  return <ol aria-label={dots ? 'Last 7 days' : '14-day execution pictograph'} className={dots
    ? 'flex gap-1' : 'grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1'}>
    {data.map((day) => {
      const color = dots
        ? day.completed ? 'bg-emerald-400' : day.scheduled ? 'bg-slate-600' : 'bg-transparent'
        : day.pct == null ? 'bg-raised' : day.pct === 100 ? 'bg-emerald-400' : day.pct > 0 ? 'bg-amber-400' : 'bg-red-400';
      const status = dots
        ? day.completed ? 'Done' : day.scheduled ? 'Missed' : 'Rest'
        : day.pct == null ? 'No schedule' : `${day.completed}/${day.scheduled} (${day.pct}%)`;
      return <li key={day.date} title={`${day.date}: ${status}`}
        className={`border border-line ${dots ? 'h-2.5 w-2.5 rounded-full' : 'h-4 rounded'} ${color}`}>
        <span className="sr-only">{day.date}: {status}</span>
      </li>;
    })}
  </ol>;
}

export default function GoalsPage({ today }) {
  const query = useQuery(queries.goals(today));
  const [dialog, setDialog] = useState(null);
  const toast = useToast();
  const close = () => setDialog(null);
  const remove = useSave(api.deleteGoal, { onSuccess: () => toast('Goal deleted') });
  const unlink = useSave((id) => api.updateHabit(id, { goal_id: null }, today), {
    onSuccess: () => toast('Habit unlinked'),
    onError: (error) => toast(error.message, 'error'),
  });
  const goals = query.data?.goals || [];
  return <div className="stack">
    <PageHeader title="My Goals">
      <button className="button primary" onClick={() => setDialog({ type: 'edit' })}><Plus size={16} /> New goal</button>
    </PageHeader>
    <QueryState query={query} pending="Loading goals…" />
    {query.data && !goals.length && <Panel><Empty>No goals yet. Create one and link habits to track execution.</Empty></Panel>}
    {goals.map((goal) => <Panel key={goal.id}>
      <div className="stack">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Ring size={66} label={`${goal.title} progress`} value={goal.progress} />
            <div className="min-w-0">
              <h2 className="break-words text-lg font-semibold">{goal.title}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="badge">{statuses[goal.status]}</span><span>{goal.category}</span><span>{goal.totalReps} total reps</span>
                {goal.target_date && <span>Target {goal.target_date} · {goal.daysRemaining >= 0 ? `${goal.daysRemaining}d left` : 'Past target'}</span>}
              </div>
            </div>
          </div>
          <div className="flex gap-1">
            <button className="button" onClick={() => setDialog({ type: 'link', goal })}><Plus size={16} /> Link Habit</button>
            <ActionMenu label={`Actions for ${goal.title}`} items={[
              { text: 'Edit', action: () => setDialog({ type: 'edit', goal }) },
              { text: 'Delete', danger: true, action: () => setDialog({ type: 'delete', goal }) },
            ]} />
          </div>
        </div>
        {goal.description && <p className="break-words text-sm text-muted">{goal.description}</p>}
        {goal.linkedHabits.length > 0 && <div><h3 className="label mb-1.5">14-day execution pictograph</h3><Pictograph data={goal.heatmap14} /></div>}
        <div>
          <h3 className="label mb-2">Linked habits ({goal.linkedHabits.length})</h3>
          {goal.linkedHabits.length ? <div className="grid gap-2">
            {goal.linkedHabits.map((habit) => <div key={habit.id} className="row flex-wrap">
              <div className="min-w-0 flex-1 basis-32">
                <p className="break-words text-sm font-medium">{habit.name}</p><p className="text-xs text-muted">{habitFrequency(habit)}</p>
              </div>
              <Pictograph data={habit.last7} dots />
              <span className="text-xs text-muted">{habit.rate30}% · {habit.currentStreak}d</span>
              <button className="button quiet px-2" aria-label={`Unlink ${habit.name}`} title="Unlink habit" disabled={unlink.isPending}
                onClick={() => unlink.mutate(habit.id)}><Unlink size={15} /></button>
            </div>)}
          </div> : <Empty>No linked habits yet.</Empty>}
        </div>
      </div>
    </Panel>)}
    {dialog?.type === 'edit' && <GoalForm goal={dialog.goal} today={today} close={close} />}
    {dialog?.type === 'link' && <LinkHabit goal={dialog.goal} today={today} close={close}
      create={() => setDialog({ type: 'new-habit', goal: dialog.goal })} />}
    {dialog?.type === 'new-habit' && <HabitForm date={today} goals={goals} goalId={dialog.goal.id} close={close} />}
    {dialog?.type === 'delete' && <ConfirmDialog title={`Delete ${dialog.goal.title}?`} close={close}
      action={() => remove.mutateAsync(dialog.goal.id)}>This permanently deletes the goal.</ConfirmDialog>}
  </div>;
}
