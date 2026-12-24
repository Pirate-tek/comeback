import { useState } from 'react';
import { api } from '../api/client';
import { useSave } from '../api/queries';
import { weekdays } from '../utils/dates';
import { Field, FormActions, Modal, useToast } from './ui';

const frequencies = {
  daily: 'Daily',
  weekdays: 'Custom days',
  every_n_days: 'Every N days',
  custom_weekly: 'Flexible weekly target',
  custom_monthly: 'Flexible monthly target',
};

export function habitFrequency(habit) {
  switch (habit.frequency_type) {
    case 'weekdays': {
      let days = habit.frequency_days;
      if (typeof days === 'string') {
        try { days = JSON.parse(days); }
        catch { days = []; }
      }
      return (Array.isArray(days) && days.map((day) => weekdays[day]).filter(Boolean).join(', ')) || 'Custom days';
    }
    case 'every_n_days': return `Every ${habit.interval_days || 2} days`;
    case 'custom_weekly': return `${habit.weekly_target}× per week`;
    case 'custom_monthly': return `${habit.monthly_target}× per month`;
    default: return 'Daily';
  }
}

export function habitWindow(habit) {
  if (!habit.target_time) return 'Anytime';
  return [habit.target_time, habit.target_end_time].filter(Boolean).join('–');
}

export function HabitInfo({ habit, close }) {
  const metrics = [
    ['Frequency', habitFrequency(habit)],
    ['Time slot', habitWindow(habit)],
    ['Current streak', `${habit.currentStreak || 0}d`],
    ['Best streak', habit.longestStreak == null ? null : `${habit.longestStreak}d`],
    ['Weekly rate', habit.weeklyRate == null ? null : `${habit.weeklyRate}%`],
    ['Monthly rate', habit.monthlyRate == null ? null : `${habit.monthlyRate}%`],
    ['Linked goal', habit.goal_title],
    ['Anchor cue', habit.anchor_cue],
    ['2-minute version', habit.atomic_version],
    ['Logged check-in', habit.loggedTimeToday],
    ['Notes', habit.description],
  ];
  return <Modal title={habit.name} close={close}>
    <dl className="grid grid-cols-2 gap-3">
      {metrics.filter(([, value]) => value).map(([label, value]) => <div key={label} className="row block p-3">
        <dt className="label">{label}</dt><dd className="break-words text-sm">{value}</dd>
      </div>)}
    </dl>
  </Modal>;
}

export default function HabitForm({ habit, date, goals, goalId, close }) {
  const toast = useToast();
  const [frequency, setFrequency] = useState(habit?.frequency_type || 'daily');
  const [anytime, setAnytime] = useState(Boolean(habit && !habit.target_time));
  const [days, setDays] = useState(habit?.frequency_days?.length ? habit.frequency_days : [1, 2, 3, 4, 5]);
  const [validation, setValidation] = useState('');
  const save = useSave((body) => habit ? api.updateHabit(habit.id, body, date) : api.createHabit(body), {
    onSuccess: () => { toast(habit ? 'Habit updated' : goalId ? 'Habit created and linked' : 'Habit created'); close(); },
  });
  const goalOptions = goals.filter((goal) => goal.status === 'active' || Number(goal.id) === Number(habit?.goal_id ?? goalId));
  function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setValidation('');
    if (frequency === 'weekdays' && !days.length) {
      setValidation('Select at least one weekday.');
      return;
    }
    if (!anytime && form.target_end_time <= form.target_time) {
      setValidation('End time must be after start time.');
      return;
    }
    save.mutate({
      ...form,
      name: form.name.trim(),
      goal_id: form.goal_id ? Number(form.goal_id) : null,
      frequency_days: days,
      track_time: Boolean(form.track_time),
      anytime,
      target_time: anytime ? '' : form.target_time,
      target_end_time: anytime ? '' : form.target_end_time,
    });
  }
  return <Modal title={habit ? 'Edit Habit' : 'New Habit'} close={close}>
    <form className="stack" onSubmit={submit}>
      <Field label="Habit name"><input name="name" required defaultValue={habit?.name} data-initial-focus /></Field>
      <Field label="Description"><textarea name="description" rows={2} defaultValue={habit?.description} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start date"><input name="start_date" type="date" required defaultValue={habit?.start_date || date} /></Field>
        <Field label="Linked goal (optional)"><select name="goal_id" defaultValue={habit?.goal_id ?? goalId ?? ''}>
          <option value="">None</option>
          {goalOptions.map((goal) => <option value={goal.id} key={goal.id}>{goal.title}</option>)}
        </select></Field>
      </div>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={anytime} onChange={(event) => setAnytime(event.target.checked)} /> Anytime</label>
      <div className={anytime ? 'hidden' : 'grid grid-cols-2 gap-3'}>
        <Field label="Start time"><input name="target_time" type="time" required={!anytime} defaultValue={habit?.target_time || '09:00'} /></Field>
        <Field label="End time"><input name="target_end_time" type="time" required={!anytime} defaultValue={habit?.target_end_time || '10:00'} /></Field>
      </div>
      <Field label="Frequency"><select name="frequency_type" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
        {Object.entries(frequencies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
      {frequency === 'weekdays' && <fieldset>
        <legend className="mb-2 text-sm font-medium">Days of the week</legend>
        <div className="flex flex-wrap gap-2">{weekdays.map((day, index) => <button key={day} type="button"
          className={`button ${days.includes(index) ? 'primary' : ''}`} aria-pressed={days.includes(index)}
          onClick={() => setDays((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index])}>{day}</button>)}</div>
      </fieldset>}
      <div hidden={frequency !== 'every_n_days'}><Field label="Repeat every N days">
        <input name="interval_days" type="number" min={2} max={30} defaultValue={habit?.interval_days || 2} disabled={frequency !== 'every_n_days'} />
      </Field></div>
      <div hidden={frequency !== 'custom_weekly'}><Field label="Times per week">
        <input name="weekly_target" type="number" min={1} max={7} defaultValue={habit?.weekly_target || 4} disabled={frequency !== 'custom_weekly'} />
      </Field></div>
      <div hidden={frequency !== 'custom_monthly'}><Field label="Times per month">
        <input name="monthly_target" type="number" min={1} max={31} defaultValue={habit?.monthly_target || 10} disabled={frequency !== 'custom_monthly'} />
      </Field></div>
      <fieldset className="rounded-lg border border-line px-3 pb-3">
        <legend className="px-1 text-sm font-medium">Atomic system (optional)</legend>
        <div className="stack">
          <Field label="2-minute version"><input name="atomic_version" defaultValue={habit?.atomic_version} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Anchor cue"><input name="anchor_cue" defaultValue={habit?.anchor_cue} /></Field>
            <Field label="Momentum half-life (days)"><input name="half_life_days" type="number" min={1} max={14} defaultValue={habit?.half_life_days || 3} /></Field>
          </div>
        </div>
      </fieldset>
      <label className="flex gap-2 text-sm"><input type="checkbox" name="track_time" defaultChecked={habit?.track_time} /> Record check-in time</label>
      <FormActions close={close} pending={save.isPending} error={validation || save.error?.message} label={habit ? 'Save changes' : 'Create habit'} />
    </form>
  </Modal>;
}
