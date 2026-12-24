import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronLeft, ChevronRight, GripVertical, Plus } from 'lucide-react';
import { api } from '../api/client';
import { queries, useSave } from '../api/queries';
import { addDays, formatDate, indicatorColors, weekDates, weekdays } from '../utils/dates';
import HabitForm, { HabitInfo } from '../components/HabitForm';
import HabitRow, { useHabitToggle } from '../components/HabitRow';
import { ConfirmDialog, Empty, Field, Modal, PageHeader, QueryState, useToast } from '../components/ui';

function ArchiveToggle({ archived, all, setArchived, setAll }) {
  const hold = useRef(null);
  const suppressClick = useRef(false);
  const [countdown, setCountdown] = useState(null);
  const toast = useToast();
  useEffect(() => () => clearInterval(hold.current), []);
  function stop() {
    clearInterval(hold.current);
    hold.current = null;
    setCountdown(null);
  }
  function start(event) {
    if (all || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    suppressClick.current = false;
    const deadline = Date.now() + 5000;
    hold.current = setInterval(() => {
      const timeLeft = deadline - Date.now();
      if (timeLeft <= 0) {
        stop();
        suppressClick.current = true;
        setAll(true);
        toast('Showing all habits');
      } else if (timeLeft < 4600) {
        setCountdown(Math.ceil(timeLeft / 1000));
      }
    }, 100);
  }
  return <button type="button" className="button select-none" title="Hold for 5 seconds to show all habits"
    onPointerDown={start} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onContextMenu={(event) => event.preventDefault()}
    onClick={(event) => {
      if (suppressClick.current && event.detail > 0) { suppressClick.current = false; return; }
      if (all) setAll(false);
      else setArchived(!archived);
    }}>{countdown ? `Hold ${countdown}s…` : all ? 'Exit All Habits' : archived ? 'Hide Archived' : 'Show Archived'}</button>;
}

function SortableHabit({ habit, locked, ...props }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: habit.id, disabled: locked,
  });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, position: 'relative', zIndex: isDragging ? 10 : undefined }}>
    <HabitRow habit={habit} {...props} handle={<button ref={setActivatorNodeRef} type="button"
      className="button quiet touch-none cursor-grab px-1 text-muted active:cursor-grabbing aria-disabled:opacity-60"
      {...attributes} {...listeners} aria-label={`Reorder ${habit.name}`} tabIndex={0}><GripVertical size={16} /></button>} />
  </div>;
}

function SwapHabit({ habit, date, close }) {
  const query = useQuery(queries.tasks(date));
  const toast = useToast();
  const created = useRef(null);
  const candidates = query.data?.tasks.filter((task) => task.status === 'pending' || task.due_date === date) || [];
  const save = useSave(async ({ id, title }) => {
    let taskId = id;
    if (title) {
      if (created.current?.title !== title) {
        const { task } = await api.createTask({ title, priority: 'high', due_date: date, category: habit.category });
        created.current = task;
      }
      taskId = created.current.id;
    }
    return api.swapHabit(habit.id, date, taskId);
  }, { onSuccess: ({ swappedTask }) => { toast(swappedTask ? 'Habit swapped with ToDo' : 'Swap removed'); close(); } });
  return <Modal title={`Swap ${habit.name}`} close={close}>
    <div className="stack">
      <p className="text-sm text-muted">Completing the selected ToDo counts as completing this habit on {formatDate(date)}.</p>
      {habit.swappedTask && <div className="row justify-between">
        <span>Swapped with {habit.swappedTask.title}</span>
        <button className="button danger" disabled={save.isPending} onClick={() => save.mutate({ id: null })}>Remove swap</button>
      </div>}
      <QueryState query={query} pending="Loading ToDos…" />
      {candidates.length > 0 && <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ id: Number(new FormData(event.currentTarget).get('task')) });
      }}>
        <Field label="Choose an existing ToDo"><select name="task" defaultValue={habit.swappedTask?.id}>
          {candidates.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select></Field>
        <button className="button primary justify-self-start" disabled={save.isPending}>Swap with ToDo</button>
      </form>}
      <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        const title = new FormData(event.currentTarget).get('title').trim();
        if (title) save.mutate({ title });
      }}>
        <Field label="Create a replacement ToDo"><input name="title" required /></Field>
        <button className="button justify-self-start" disabled={save.isPending}>Create and swap</button>
      </form>
      {save.error && <p className="error" role="alert">{created.current ? 'The replacement ToDo was created. ' : ''}{save.error.message}</p>}
    </div>
  </Modal>;
}

function History({ habit, date, close }) {
  const history = useQuery(queries.habitHistory(habit.id, date));
  return <Modal title={`${habit.name} history`} close={close}>
    <QueryState query={history} pending="Loading history…" />
    {history.data && <div className="stack">
      <p className="text-sm text-muted">{history.data.streaks.currentStreak}d current streak · {history.data.streaks.longestStreak}d best</p>
      <h3 className="font-medium">Completion dates from the last 60 days</h3>
      {history.data.completedDates.length ? <ul className="grid max-h-64 gap-1 overflow-y-auto">
        {history.data.completedDates.map((day) => <li key={day} className="row min-h-8 text-sm">{formatDate(day)}</li>)}
      </ul> : <Empty>No completions recorded.</Empty>}
    </div>}
  </Modal>;
}

export default function HabitsPage({ today, create, clearCreate }) {
  const [selectedDate, setSelectedDate] = useState(null);
  const date = selectedDate || today;
  const [archived, setArchived] = useState(false);
  const [all, setAll] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState(null);
  const [dialog, setDialog] = useState(null);
  const query = useQuery(queries.habits(date, archived || all));
  const goalsQuery = useQuery(queries.goals(today));
  const week = weekDates(date);
  const firstMonth = useQuery(queries.calendar(week[0].slice(0, 7)));
  const lastMonth = useQuery({ ...queries.calendar(week[6].slice(0, 7)), enabled: week[0].slice(0, 7) !== week[6].slice(0, 7) });
  const indicators = new Map([...(firstMonth.data?.days || []), ...(lastMonth.data?.days || [])].map((day) => [day.date, day.indicator]));
  const toast = useToast();
  const client = useQueryClient();
  const toggle = useHabitToggle(date);
  const close = () => { setDialog(null); clearCreate(); };
  const currentDialog = dialog || (create ? { type: 'edit' } : null);
  const archive = useSave((habit) => api.updateHabit(habit.id, { status: habit.status === 'archived' ? 'active' : 'archived' }, date), {
    onSuccess: (_, habit) => toast(habit.status === 'archived' ? 'Habit restored' : 'Habit archived'),
    onError: (error) => toast(error.message, 'error'),
  });
  const remove = useSave(api.deleteHabit, { onSuccess: () => toast('Habit deleted') });
  const reorder = useSave(api.reorderHabits, {
    async onMutate(ids) {
      await client.cancelQueries({ queryKey: ['habits'] });
      const previous = client.getQueriesData({ queryKey: ['habits'] });
      const order = new Map(ids.map((id, index) => [id, index]));
      client.setQueriesData({ queryKey: ['habits'] }, (data) => data && ({
        ...data, habits: [...data.habits].sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity)),
      }));
      return previous;
    },
    onError(error, ids, previous) {
      if (error.status === 401) return;
      previous?.forEach(([key, data]) => client.setQueryData(key, data));
      toast(error.message, 'error');
    },
  });
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const goals = goalsQuery.data?.goals || [];
  const eligibleGoals = goals.filter((goal) => all || archived || (goal.status === 'active' && goal.start_date <= date));
  const source = query.data?.habits || [];
  const available = source.filter((habit) => all || habit.status === 'archived' || habit.scheduledToday);
  const eligibleIds = new Set(eligibleGoals.map((goal) => Number(goal.id)));
  const groupOf = (habit) => eligibleIds.has(Number(habit.goal_id)) ? String(habit.goal_id) : 'general';
  const groups = [{ id: 'general', title: 'General' }, ...eligibleGoals.map((goal) => ({ id: String(goal.id), title: goal.title }))];
  const counts = new Map();
  available.forEach((habit) => counts.set(groupOf(habit), (counts.get(groupOf(habit)) || 0) + 1));
  const group = groups.some((item) => item.id === selectedGoal) ? selectedGoal
    : groups.find((item) => counts.has(item.id))?.id || 'general';
  const visible = available.filter((habit) => groupOf(habit) === group);
  const sortable = visible.filter((habit) => habit.status !== 'archived').map((habit) => habit.id);

  function onDragEnd({ active, over }) {
    if (!over || active.id === over.id || reorder.isPending) return;
    const ids = source.filter((habit) => habit.status !== 'archived').map((habit) => habit.id);
    const next = arrayMove(sortable, sortable.indexOf(active.id), sortable.indexOf(over.id));
    const movable = new Set(sortable);
    let index = 0;
    reorder.mutate(ids.map((id) => movable.has(id) ? next[index++] : id));
  }

  function rowProps(habit) {
    const info = () => setDialog({ type: 'info', habit });
    return {
      info, toggle: toggle.mutate, pending: toggle.isPending,
      disabled: date < habit.start_date,
      actions: [
        { text: 'Habit info', action: info },
        ...(habit.status === 'active' ? [{ text: 'Swap', disabled: date < habit.start_date, action: () => setDialog({ type: 'swap', habit }) }] : []),
        { text: 'History', action: () => setDialog({ type: 'history', habit }) },
        { text: 'Edit', action: () => setDialog({ type: 'edit', habit }) },
        { text: habit.status === 'archived' ? 'Restore' : 'Archive', disabled: archive.isPending, action: () => archive.mutate(habit) },
        { text: 'Delete', danger: true, action: () => setDialog({ type: 'delete', habit }) },
      ],
    };
  }

  return <div className="stack">
    <PageHeader title="Habits" subtitle={all ? 'Showing all habits' : `Scheduled for ${formatDate(date)}`}>
      <ArchiveToggle archived={archived} all={all} setArchived={setArchived} setAll={setAll} />
      {!all && <button className="button quiet" onClick={() => setAll(true)}>All Habits</button>}
      <button className="button primary" onClick={() => setDialog({ type: 'edit' })}><Plus size={16} /> New habit</button>
    </PageHeader>
    <div className="panel p-0 sm:p-0">
      <div className="flex items-center gap-1 border-b border-line p-2 sm:gap-2 sm:p-3">
        <button className="button quiet px-1 sm:px-2" aria-label="Previous week" onClick={() => setSelectedDate(addDays(date, -7))}><ChevronLeft size={16} /></button>
        <div className="grid min-w-0 flex-1 grid-cols-7 gap-1">
          {week.map((day, index) => <button key={day} type="button" aria-label={formatDate(day)} aria-current={day === today ? 'date' : undefined}
            aria-pressed={day === date} onClick={() => setSelectedDate(day)}
            className={`grid justify-items-center rounded-lg py-1.5 text-xs hover:bg-raised ${day === date ? 'bg-raised text-accent' : 'text-muted'}`}>
            <span>{weekdays[index]}</span><span className="font-mono text-sm font-semibold">{Number(day.slice(-2))}</span>
            <span aria-hidden="true" className={`mt-1 h-1.5 w-1.5 rounded-full ${day > today ? 'bg-line' : indicatorColors[indicators.get(day)] || 'bg-line'}`} />
          </button>)}
        </div>
        <button className="button quiet px-1 sm:px-2" aria-label="Next week" onClick={() => setSelectedDate(addDays(date, 7))}><ChevronRight size={16} /></button>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_13rem]">
        <aside aria-label="Filter habits by goal" className="flex gap-2 overflow-x-auto border-b border-line p-3 lg:order-2 lg:flex-col lg:border-b-0 lg:border-l">
          <span className="label hidden lg:block">Goals</span>
          {groups.map((item) => <button type="button" key={item.id} aria-pressed={group === item.id}
            className={`button max-w-full justify-between ${group === item.id ? 'border-accent text-accent' : 'quiet'}`}
            onClick={() => setSelectedGoal(item.id)}><span className="truncate">{item.title}</span><span className="badge">{counts.get(item.id) || 0}</span></button>)}
        </aside>
        <div className="min-w-0 p-3">
          <QueryState query={goalsQuery} pending="Loading goals…" />
          <QueryState query={query} pending="Loading habits…" />
          {query.data && (visible.length ? <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={sortable} strategy={verticalListSortingStrategy}>
              <div className="grid gap-2">
                {visible.map((habit) => habit.status === 'archived'
                  ? <HabitRow key={habit.id} habit={habit} {...rowProps(habit)} />
                  : <SortableHabit key={habit.id} habit={habit} locked={reorder.isPending} {...rowProps(habit)} />)}
              </div>
            </SortableContext>
          </DndContext> : <Empty>No habits match this day and goal.</Empty>)}
        </div>
      </div>
    </div>
    {currentDialog?.type === 'edit' && goalsQuery.data && <HabitForm habit={currentDialog.habit} date={date} goals={goals}
      goalId={group === 'general' ? undefined : group} close={close} />}
    {currentDialog?.type === 'info' && <HabitInfo habit={currentDialog.habit} close={close} />}
    {currentDialog?.type === 'swap' && <SwapHabit habit={currentDialog.habit} date={date} close={close} />}
    {currentDialog?.type === 'history' && <History habit={currentDialog.habit} date={date} close={close} />}
    {currentDialog?.type === 'delete' && <ConfirmDialog title={`Delete ${currentDialog.habit.name}?`} close={close}
      action={() => remove.mutateAsync(currentDialog.habit.id)}>This permanently deletes the habit and its history.</ConfirmDialog>}
  </div>;
}
