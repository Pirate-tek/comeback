import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getToken } from './client';

const query = (name, fetcher, ...args) => queryOptions({
  queryKey: [name, ...args],
  queryFn: ({ signal }) => fetcher(...args, signal),
});

export const queries = {
  me: () => query('me', api.me),
  dashboard: (date) => query('dashboard', api.dashboard, date),
  habits: (date, archived = false) => query('habits', api.habits, date, archived),
  habitHistory: (id, date) => query('habitHistory', api.habitHistory, id, date),
  tasks: (date) => query('tasks', api.tasks, date),
  goals: (date) => query('goals', api.goals, date),
  calendar: (month) => query('calendar', api.calendar, month),
  calendarDay: (date) => query('calendarDay', api.calendarDay, date),
  analytics: (date) => query('analytics', api.analytics, date),
};

export function useSave(mutationFn, options = {}) {
  const client = useQueryClient();
  const token = getToken();
  return useMutation({
    ...options,
    mutationFn,
    onSettled: async (...args) => {
      if (token !== getToken()) return;
      await options.onSettled?.(...args);
      await client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'me' });
    },
  });
}
