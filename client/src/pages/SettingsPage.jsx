import { useMutation } from '@tanstack/react-query';
import { Download, LogOut } from 'lucide-react';
import { api } from '../api/client';
import { Field, PageHeader, Panel, useToast } from '../components/ui';

export default function SettingsPage({ user, onUserUpdated, logout, today }) {
  const toast = useToast();
  const save = useMutation({
    mutationFn: api.updateMe,
    onSuccess: ({ user: updated }) => { onUserUpdated(updated); toast('Profile saved'); },
  });
  const backup = useMutation({
    mutationFn: api.exportData,
    onError: (error) => toast(error.message, 'error'),
    onSuccess: (data) => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `comeback-backup-${today}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Backup downloaded');
    },
  });
  return <div className="stack">
    <PageHeader title="Settings" subtitle="Account, timezone and data" />
    <div className="split">
      <Panel title="Profile and timezone">
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          save.mutate({ name: form.get('name').trim(), timezone: form.get('timezone').trim() });
        }}>
          <Field label="Email"><input type="email" value={user.email} disabled /></Field>
          <Field label="Name"><input name="name" defaultValue={user.name} minLength={2} required /></Field>
          <Field label="Timezone"><input name="timezone" defaultValue={user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone} required /></Field>
          {save.error && <p className="error" role="alert">{save.error.message}</p>}
          <button className="button primary justify-self-start" disabled={save.isPending}>Save profile</button>
        </form>
      </Panel>
      <Panel title="Data and session">
        <div className="stack">
          <p className="text-sm text-muted">Download your habits, completion history, ToDos, and goals as a JSON backup.</p>
          <button className="button justify-self-start" disabled={backup.isPending} onClick={() => backup.mutate()}><Download size={16} /> Export JSON backup</button>
          <button className="button danger justify-self-start" onClick={logout}><LogOut size={16} /> Sign out</button>
        </div>
      </Panel>
    </div>
  </div>;
}
