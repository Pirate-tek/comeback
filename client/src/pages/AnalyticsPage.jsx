import { useQuery } from '@tanstack/react-query';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { queries } from '../api/queries';
import { Empty, PageHeader, Panel, Progress, QueryState } from '../components/ui';
import { parseDate, weekdays } from '../utils/dates';

const axis = { fill: '#a2aec2', fontSize: 11 };
const grid = '#293448';
const blue = '#8ab7ff';
const green = '#6ee7b7';
const amber = '#fbbf24';
const red = '#f87171';
const shortDate = (value) => value.slice(5);
const percent = (value) => `${value}%`;
const tooltipStyle = { background: '#121823', border: '1px solid #293448', borderRadius: 8, color: '#eef2f7' };

function Metric({ label, value, detail }) {
  return <div className="min-w-0 rounded-lg border border-line bg-canvas p-2.5 sm:p-3">
    <div className="label">{label}</div>
    <div className="break-words text-lg font-semibold">{value ?? '—'}</div>
    {detail && <div className="text-xs text-muted">{detail}</div>}
  </div>;
}

function ChartFrame({ children }) {
  return <div className="h-56 min-w-0">
    <ResponsiveContainer width="100%" height="100%" debounce={50}>{children}</ResponsiveContainer>
  </div>;
}

function ConsistencyTrend({ data }) {
  if (!data.some((day) => day.hasSchedule)) return <Empty>No scheduled days in the last 30 days.</Empty>;
  const points = data.map((day) => ({ ...day, daily: day.hasSchedule ? day.percentage : null }));
  return <ChartFrame>
    <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
      <CartesianGrid stroke={grid} vertical={false} />
      <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={20} tick={axis} />
      <YAxis domain={[0, 100]} tickFormatter={percent} width={40} tick={axis} />
      <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#eef2f7' }} formatter={percent} />
      <Legend />
      <Line type="monotone" dataKey="daily" name="Daily" stroke={blue} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
      <Line type="monotone" dataKey="rollingAvg" name="7-day average" stroke={green} strokeWidth={2} dot={false} isAnimationActive={false} />
    </LineChart>
  </ChartFrame>;
}

function Breakdown({ data }) {
  if (!data.totalDays) return <Empty>No scheduled days in the last 30 days.</Empty>;
  const slices = [
    { name: 'Perfect', value: data.perfectDays, color: green },
    { name: 'Partial', value: data.partialDays, color: amber },
    { name: 'Missed', value: data.missedDays, color: red },
  ];
  return <>
    <ChartFrame>
      <PieChart>
        <Pie data={slices} nameKey="name" dataKey="value" innerRadius="46%" outerRadius="72%" stroke={grid} isAnimationActive={false}>
          {slices.map((slice) => <Cell key={slice.name} fill={slice.color} />)}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: '#eef2f7' }} formatter={(value, name) => [`${value} days`, name]} />
      </PieChart>
    </ChartFrame>
    <div className="grid grid-cols-3 gap-2">{slices.map(({ name, value, color }) => <Metric key={name}
      label={<span style={{ color }}>{name}</span>} value={`${value}d`} detail={percent(Math.round(value * 100 / data.totalDays))} />)}</div>
  </>;
}

function ExecutionBars({ data }) {
  return <ChartFrame>
    <BarChart data={data} margin={{ top: 8, right: 8, left: 0 }}>
      <CartesianGrid stroke={grid} vertical={false} />
      <XAxis dataKey="label" tick={axis} />
      <YAxis domain={[0, 100]} tickFormatter={percent} width={40} tick={axis} />
      <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#eef2f7' }}
        cursor={{ fill: grid, opacity: 0.4 }} formatter={(value, name) => [percent(value), name]} labelFormatter={(label, items) => items[0]?.payload?.date || label} />
      <Bar name="Execution" dataKey="percentage" fill={blue} radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={44} />
    </BarChart>
  </ChartFrame>;
}

function heatColor(day) {
  if (!day.hasSchedule) return 'bg-raised';
  if (day.percentage === 0) return 'bg-red-500/70';
  if (day.percentage < 50) return 'bg-amber-400/60';
  if (day.percentage < 100) return 'bg-emerald-400/60';
  return 'bg-emerald-400';
}

function Heatmap({ data }) {
  return <ol aria-label="Daily execution over 12 weeks" className="grid grid-cols-7 gap-1.5 sm:grid-cols-[repeat(14,minmax(0,1fr))]">
    {data.map((day) => {
      const label = `${day.date}: ${day.hasSchedule ? percent(day.percentage) : 'No schedule'}`;
      return <li key={day.date} title={label} className={`aspect-square rounded-sm border border-line ${heatColor(day)}`}>
        <span className="sr-only">{label}</span>
      </li>;
    })}
  </ol>;
}

function minutesToTime(minutes) {
  const total = Math.max(0, Math.min(1439, Math.round(minutes)));
  return [Math.floor(total / 60), total % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

function TimeChart({ habit }) {
  const hasTarget = habit.targetMinutes != null;
  return <div className="rounded-lg border border-line p-3">
    <h3 className="mb-2 font-semibold">{habit.name}{hasTarget && <span className="badge ml-2">Target {habit.target_time}</span>}</h3>
    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Metric label="Average" value={habit.avgTime} />
      <Metric label="Earliest" value={habit.earliestTime} />
      <Metric label="Latest" value={habit.latestTime} />
      <Metric label="On target" value={habit.onTimeRate == null ? null : percent(habit.onTimeRate)} />
    </div>
    {habit.logs.length ? <ChartFrame>
      <LineChart data={habit.logs} margin={{ top: 8, right: 14, left: 0 }}>
        <CartesianGrid stroke={grid} vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={18} tick={axis} />
        <YAxis width={48} tick={axis} tickFormatter={minutesToTime} domain={[
          (min) => Math.max(0, Math.floor((Math.min(min, habit.targetMinutes ?? min) - 15) / 30) * 30),
          (max) => Math.min(1439, Math.ceil((Math.max(max, habit.targetMinutes ?? max) + 15) / 30) * 30),
        ]} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#eef2f7' }} formatter={minutesToTime} />
        {hasTarget && <ReferenceLine y={habit.targetMinutes} stroke={amber} strokeDasharray="4 4" />}
        <Line name="Check-in" dataKey="minutes" stroke={blue} strokeWidth={2} isAnimationActive={false} />
      </LineChart>
    </ChartFrame> : <Empty>No check-in times recorded.</Empty>}
  </div>;
}

function Evaluation({ data }) {
  return <div className="rounded-lg border border-line p-3">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{data.habit_name}</h3>
      <span className="badge capitalize text-accent">{data.systemHealthState}</span>
    </div>
    {data.anchor_cue && <p className="mb-3 text-sm text-muted">Anchor cue: {data.anchor_cue}</p>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Metric label="Momentum" value={data.momentum} detail={`Half-life ${data.half_life_days}d`} />
      <Metric label="Consistency" value={data.consistency == null ? null : percent(data.consistency)} />
      <Metric label="Initiation rate" value={percent(data.initiationRate)} detail={`Full ${percent(data.fullRate)}`} />
      <Metric label="Identity votes" value={data.identitySignal.totalVotes} detail={data.identitySignal.trend} />
    </div>
    <p className="mt-3 text-sm"><span className="text-muted">Diagnosis:</span> {data.diagnosis}</p>
    <p className="mt-1 text-sm"><span className="text-accent">Recovery action:</span> {data.recoveryAction}</p>
  </div>;
}

export default function AnalyticsPage({ today }) {
  const query = useQuery(queries.analytics(today));
  const data = query.data;
  return <div className="stack">
    <PageHeader title="Analytics & Performance" subtitle="Consistency and execution over the last 30 days" />
    <QueryState query={query} pending="Calculating analytics…" />
    {data && <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Metric label="Overall consistency" value={percent(data.overallConsistency)}
          detail={`ToDos on time ${data.todoOnTimeRate == null ? '—' : percent(data.todoOnTimeRate)}`} />
        <Metric label="Best performing" value={data.bestHabit?.name} detail={data.bestHabit && `${data.bestHabit.rate}% completion`} />
        <Metric label="Weakest habit" value={data.weakestHabit?.name} detail={data.weakestHabit && `${data.weakestHabit.rate}% completion`} />
        <Metric label="ToDos done this week" value={data.tasksCompletedThisWeek} detail={`Streak ${data.currentStreak}d · Best ${data.longestStreak}d`} />
      </div>
      <div className="split">
        <Panel title="30-Day Consistency Trend"><ConsistencyTrend data={data.dailyTrend30} /></Panel>
        <Panel title="30-Day Execution Breakdown" actions={<span className="badge">{data.consistencyBreakdown.totalDays} scheduled days</span>}>
          <Breakdown data={data.consistencyBreakdown} />
        </Panel>
        <Panel title="Weekly completion"><ExecutionBars data={data.weeklyChart.map((day) => ({
          ...day, label: weekdays[parseDate(day.date).getDay()], percentage: day.date > today ? null : day.percentage,
        }))} /></Panel>
        <Panel title="4-week consistency"><ExecutionBars data={data.monthlyWeeksChart} /></Panel>
        <Panel title="Individual Habit Performance (30d)">
          <div className="stack max-h-[19rem] overflow-y-auto pr-1">
            {!data.habitPerformance.length && <Empty>No active habits to analyze.</Empty>}
            {data.habitPerformance.map((habit) => <div key={habit.id}>
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                <span>{habit.name}</span><span className="text-xs text-muted">{habit.rate}% · {habit.completed}/{habit.scheduled} · {habit.currentStreak}d streak</span>
              </div>
              <Progress label={habit.name} value={habit.rate} />
            </div>)}
          </div>
        </Panel>
        <Panel title="12-Week Execution Heatmap"><Heatmap data={data.heatmap} /></Panel>
      </div>
      <Panel title="Time-tracked habits">
        {data.timeTrackedHabits.length ? <div className="stack">
          {data.timeTrackedHabits.map((habit) => <TimeChart key={habit.id} habit={habit} />)}
        </div> : <Empty>Enable check-in time on a habit such as Wake Up to chart when you log it.</Empty>}
      </Panel>
      <Panel title="Atomic Habit System Evaluations">
        {data.habitEvaluations.length ? <div className="stack">
          {data.habitEvaluations.map((habit) => <Evaluation key={habit.habit_id} data={habit} />)}
        </div> : <Empty>Add a 2-minute version or anchor cue to a habit to see its evaluation.</Empty>}
      </Panel>
      <Panel title="Goal habit execution (30d)">
        {!data.goals.length && <Empty>No goals to analyze.</Empty>}
        <div className="stack">{data.goals.map((goal) => <div key={goal.id}>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span>{goal.title}</span><span className="text-muted">{goal.progress}% · {goal.linkedHabitsCount} habits</span>
          </div>
          <Progress label={goal.title} value={goal.progress} />
        </div>)}</div>
      </Panel>
    </>}
  </div>;
}
