import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { queries } from '../api/queries';
import { Empty, PageHeader, Panel, QueryState } from '../components/ui';
import { formatDate, indicatorColors, parseDate, shiftMonth, weekdays } from '../utils/dates';

function DayDetails({ date, today }) {
  const day = useQuery(queries.calendarDay(date));
  const data = day.data;
  const future = date > today;
  const lists = data ? [
    ['Habits completed', data.habitsCompleted, 'text-emerald-300'],
    [future ? 'Habits scheduled' : 'Habits missed', data.habitsMissed, future ? '' : 'text-red-300'],
    ['ToDos completed on time', data.tasksCompleted, 'text-emerald-300'],
    [future ? 'ToDos scheduled' : 'ToDos missed or late', data.tasksPending, future ? '' : 'text-red-300'],
  ] : [];
  return <Panel title={formatDate(date)} actions={data && <span className="badge">
    {future ? 'Upcoming' : data.completionPercentage == null ? 'No schedule' : `${data.completionPercentage}%`}
  </span>}>
    <QueryState query={day} pending="Loading daily breakdown…" />
    {data && <div className="stack">{lists.map(([title, items, color]) => <section key={title}>
      <h3 className="label">{title} ({items.length})</h3>
      {items.length ? <ul className="mt-1 flex flex-wrap gap-1.5">
        {items.map((item) => <li key={item.id} className={`badge ${color}`}>{item.name || item.title}</li>)}
      </ul> : <p className="mt-1 text-sm text-muted">None</p>}
    </section>)}</div>}
  </Panel>;
}

export default function CalendarPage({ today }) {
  const [selected, setSelected] = useState(null);
  const date = selected || today;
  const month = date.slice(0, 7);
  const first = parseDate(`${month}-01`);
  const monthLabel = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const query = useQuery(queries.calendar(month));
  function changeMonth(amount) {
    const next = shiftMonth(month, amount);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  }
  return <div className="stack">
    <PageHeader title="Calendar & History">
      <button className="button" aria-label="Previous month" onClick={() => changeMonth(-1)}><ChevronLeft size={16} /></button>
      <span className="min-w-28 text-center text-sm font-medium">{monthLabel}</span>
      <button className="button" aria-label="Next month" onClick={() => changeMonth(1)}><ChevronRight size={16} /></button>
      <button className="button quiet" onClick={() => setSelected(today)}>Today</button>
    </PageHeader>
    <div className="split items-start">
      <Panel title="Monthly overview">
        <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted">
          {Object.entries({ all: 'All done', partial: 'Partial', none: 'Missed' }).map(([status, label]) => <span key={status} className="inline-flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${indicatorColors[status]}`} />{label}</span>)}
        </div>
        <QueryState query={query} pending="Loading month…" />
        {query.data && <div className="grid grid-cols-7 gap-1">
          {weekdays.map((name) => <span key={name} className="pb-1 text-center text-xs text-muted">{name}</span>)}
          {Array.from({ length: first.getDay() }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
          {query.data.days.map((day) => {
            const future = day.date > today;
            return <button key={day.date} type="button" aria-pressed={day.date === date} aria-current={day.date === today ? 'date' : undefined}
              aria-label={`${formatDate(day.date)}, ${future ? 'upcoming' : `${day.completed} of ${day.total} completed`}`}
              className={`grid min-h-11 place-content-center justify-items-center gap-1 rounded-lg border text-sm hover:bg-raised
                ${day.date === date ? 'border-accent bg-raised text-accent' : 'border-transparent'} ${future ? 'text-muted' : ''}`}
              onClick={() => setSelected(day.date)}>
              <span className="font-mono">{Number(day.date.slice(-2))}</span>
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${indicatorColors[future ? 'future' : day.indicator]}`} />
            </button>;
          })}
        </div>}
        {query.data?.days.length === 0 && <Empty>No calendar entries for this month.</Empty>}
      </Panel>
      <DayDetails date={date} today={today} />
    </div>
  </div>;
}
