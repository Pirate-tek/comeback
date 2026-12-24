import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../api/client';
import { Field } from '../components/ui';

export default function AuthPage({ onSession }) {
  const [register, setRegister] = useState(false);
  const auth = useMutation({
    mutationFn: (body) => register ? api.register(body) : api.login(body),
    onSuccess: onSession,
  });
  const submit = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { email: form.get('email').trim(), password: form.get('password') };
    if (register) {
      body.name = form.get('name').trim();
      body.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    }
    auth.mutate(body);
  };
  return <main className="grid min-h-dvh place-items-center p-4">
    <section className="panel w-full max-w-md sm:p-7">
      <div className="mb-6 flex items-center gap-3">
        <span className="rounded-xl bg-accent p-2.5 font-mono font-bold text-slate-950">CB</span>
        <div><h1 className="text-xl font-bold tracking-wide">COMEBACK</h1>
          <p className="text-sm text-muted">Measure execution, not ambition.</p></div>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2">
        {[false, true].map((mode) => <button key={String(mode)} type="button"
          className={`button ${register === mode ? 'primary' : ''}`} aria-pressed={register === mode}
          disabled={auth.isPending} onClick={() => { setRegister(mode); auth.reset(); }}>
          {mode ? 'Create Account' : 'Sign In'}</button>)}
      </div>
      <form className="stack" onSubmit={submit}>
        {register && <Field label="Name"><input name="name" autoComplete="name" minLength={2} required /></Field>}
        <Field label="Email"><input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Password"><input name="password" type="password" minLength={register ? 6 : undefined}
          autoComplete={register ? 'new-password' : 'current-password'} required /></Field>
        {auth.error && <p className="error" role="alert">{auth.error.message}</p>}
        <button className="button primary" disabled={auth.isPending}>{auth.isPending ? 'Please wait…' : register ? 'Create Account' : 'Sign In'}</button>
      </form>
    </section>
  </main>;
}
