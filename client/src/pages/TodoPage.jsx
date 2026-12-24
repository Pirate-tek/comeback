import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '../api/client';
import { queries, useSave } from '../api/queries';
import { ActionMenu, CheckButton, ConfirmDialog, Empty, Field, FormActions, Modal, PageHeader, Panel, QueryState, useToast } from '../components/ui';

const priorities = { high: 'Must Do', medium: 'Should Do', low: 'Could Do' };
const filters = { all: 'All', pending: 'Pending', completed: 'Completed', skipped: 'Skipped', backlog: 'Backlog' };

export function TaskRow({ task, today, toggle, pending, actions, skip }) {
  const completed = task.status === 'completed';
  const skipped = task.status === 'skipped';
  return <div className="row">
    <CheckButton checked={completed} label={`${completed ? 'Reopen' : 'Complete'} ${task.title}`}
      disabled={skipped} busy={pending} onClick={() => toggle(task)} />
    <div className="min-w-0 flex-1">
      <div className={`break-words text-sm font-medium ${completed ? 'text-muted line-through' : ''}`}>{task.title}</div>
      {task.description && <p className="break-words text-xs text-muted">{task.description}</p>}
      <div className="mt-1 flex flex-wrap gap-1.5">
        <span className="badge">{priorities[task.priority]}</span>
        <span className={`badge ${task.due_date && task.due_date < today && task.status === 'pending' ? 'text-red-300' : ''}`}>
          {task.due_date || 'Backlog'}
        </span>
        {skipped && <span className="badge text-amber-300">Skipped</span>}
      </div>
    </div>
    {skip && task.status === 'pending' && <button className="button quiet" disabled={pending} onClick={() => skip(task)}>Skip / Swap</button>}
    {actions && <ActionMenu label={`Actions for ${task.title}`} items={actions} />}
  </div>;
}

export function useTaskToggle(today) {
  const toast = useToast();
  return useSave((task) => api.updateTask(task.id, {
    status: task.status === 'completed' ? 'pending' : 'completed',
    completed_date: today,
  }), { onError: (error) => toast(error.message, 'error') });
}

function TaskForm({ task, today, close }) {
  const toast = useToast();
  const save = useSave((body) => task ? api.updateTask(task.id, body) : api.createTask(body), {
    onSuccess: () => { toast(task ? 'ToDo updated' : 'ToDo created'); close(); },
  });
  function submit(event) {
    event.preventDefault();
    const { title, description, priority, due_date } = Object.fromEntries(new FormData(event.currentTarget));
    save.mutate({ title: title.trim(), description: description.trim(), priority, due_date: due_date || null });
  }
  return <Modal title={task ? 'Edit ToDo' : 'New ToDo'} close={close}>
    <form className="stack" onSubmit={submit}>
      <Field label="Title"><input name="title" defaultValue={task?.title} required data-initial-focus /></Field>
      <Field label="Description"><textarea name="description" defaultValue={task?.description} rows={3} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Priority"><select name="priority" defaultValue={task?.priority || 'medium'}>
          {Object.entries(priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Due date (optional)"><input name="due_date" type="date" defaultValue={task ? task.due_date || '' : today} /></Field>
      </div>
      <FormActions close={close} pending={save.isPending} error={save.error?.message} label={task ? 'Save ToDo' : 'Create ToDo'} />
    </form>
  </Modal>;
}

export function SkipTaskDialog({ task, today, close }) {
  const toast = useToast();
  const tasks = useQuery(queries.tasks(today));
  const candidates = tasks.data?.tasks.filter((item) => item.id !== task.id && item.status === 'pending') || [];
  const save = useSave((body) => api.skipTask(task.id, { ...body, date: today }), {
    onSuccess: ({ mode }) => {
      toast(mode === 'skip' ? 'ToDo skipped' : 'Swapped and moved original to Backlog');
      close();
    },
  });
  return <Modal title={`Skip ${task.title}`} close={close}>
    <div className="stack">
      <Panel title="Skip and record as missed">
        <p className="mb-3 text-sm text-muted">This counts as missed in your consistency score.</p>
        <button className="button danger" disabled={save.isPending} onClick={() => save.mutate({ mode: 'skip' })}>Skip this ToDo</button>
      </Panel>
      <Panel title="Swap and move to Backlog">
        <p className="mb-3 text-sm text-muted">The replacement takes the due date. The original moves to Backlog without counting as missed.</p>
        <div className="stack">
          <QueryState query={tasks} pending="Loading replacement ToDos…" />
          {candidates.length > 0 && <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            save.mutate({ mode: 'swap', replacement_task_id: Number(new FormData(event.currentTarget).get('replacement')) });
          }}>
            <Field label="Choose an existing ToDo"><select name="replacement">
              {candidates.map((item) => <option key={item.id} value={item.id}>{item.title} ({item.due_date || 'Backlog'})</option>)}
            </select></Field>
            <button className="button primary justify-self-start" disabled={save.isPending}>Swap and reschedule</button>
          </form>}
          <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            const title = new FormData(event.currentTarget).get('title').trim();
            if (title) save.mutate({ mode: 'swap', replacement_title: title });
          }}>
            <Field label="Create a replacement ToDo"><input name="title" required /></Field>
            <button className="button justify-self-start" disabled={save.isPending}>Create and swap</button>
          </form>
        </div>
      </Panel>
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
    </div>
  </Modal>;
}

export default function TodoPage({ today, create, clearCreate }) {
  const query = useQuery(queries.tasks(today));
  const [filter, setFilter] = useState('all');
  const [dialog, setDialog] = useState(null);
  const toast = useToast();
  const toggle = useTaskToggle(today);
  const restore = useSave((id) => api.updateTask(id, { status: 'pending' }), {
    onSuccess: () => toast('ToDo restored'),
    onError: (error) => toast(error.message, 'error'),
  });
  const remove = useSave(api.deleteTask, { onSuccess: () => toast('ToDo deleted') });
  const selectedDialog = dialog || (create ? { type: 'edit' } : null);
  const close = () => { setDialog(null); clearCreate(); };
  const tasks = query.data?.tasks.filter((task) => {
    if (filter === 'all') return true;
    if (filter === 'backlog') return !task.due_date && task.status === 'pending';
    return task.status === filter;
  }) || [];

  return <div className="stack">
    <PageHeader title="ToDo" subtitle="Organize your work by execution priority">
      <select aria-label="Filter ToDos" value={filter} onChange={(event) => setFilter(event.target.value)}>
        {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <button className="button primary" onClick={() => setDialog({ type: 'edit' })}><Plus size={16} /> ToDo</button>
    </PageHeader>
    <QueryState query={query} pending="Loading ToDos…" />
    {query.data && Object.entries(priorities).map(([priority, label]) => {
      const group = tasks.filter((task) => task.priority === priority);
      return <Panel key={priority} title={label} actions={<span className="badge">{group.length}</span>}>
        {group.length === 0 ? <Empty>No ToDos in this group.</Empty> : <div className="grid gap-2">
          {group.map((task) => <TaskRow key={task.id} task={task} today={today} toggle={toggle.mutate}
            pending={toggle.isPending} actions={[
              { text: 'Edit', action: () => setDialog({ type: 'edit', task }) },
              ...(task.status === 'pending' ? [{ text: 'Skip / Swap', action: () => setDialog({ type: 'skip', task }) }] : []),
              ...(task.status === 'skipped' ? [{ text: 'Restore to pending', action: () => restore.mutate(task.id), disabled: restore.isPending }] : []),
              { text: 'Delete', danger: true, action: () => setDialog({ type: 'delete', task }) },
            ]} />)}
        </div>}
      </Panel>;
    })}
    {selectedDialog?.type === 'edit' && <TaskForm task={selectedDialog.task} today={today} close={close} />}
    {selectedDialog?.type === 'skip' && <SkipTaskDialog task={selectedDialog.task} today={today} close={close} />}
    {selectedDialog?.type === 'delete' && <ConfirmDialog title={`Delete ${selectedDialog.task.title}?`} close={close}
      action={() => remove.mutateAsync(selectedDialog.task.id)}>This permanently deletes the ToDo.</ConfirmDialog>}
  </div>;
}
