import { useId, useRef, useEffect, useState, createContext, useContext } from 'react';
import { Check, Ellipsis, X } from 'lucide-react';

export function PageHeader({ title, subtitle, children }) {
  return <header className="flex flex-wrap items-center justify-between gap-3">
    <div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}</div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </header>;
}

export function Panel({ title, actions, children, className = '' }) {
  return <section className={`panel ${className}`}>
    {(title || actions) && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      {title && <h2 className="font-semibold">{title}</h2>}{actions}
    </div>}
    {children}
  </section>;
}

export function Progress({ value, label }) {
  const percent = Math.max(0, Math.min(100, value || 0));
  return <div role="progressbar" aria-label={label} aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-full bg-line">
    <div className="h-full rounded-full bg-accent motion-safe:transition-[width]" style={{ width: `${percent}%` }} />
  </div>;
}

export function Ring({ value, label, size = 80 }) {
  const percent = Math.max(0, Math.min(100, value || 0));
  const color = percent === 100 ? '#6ee7b7' : percent >= 50 ? '#8ab7ff' : '#fbbf24';
  return <svg width={size} height={size} viewBox="0 0 80 80" className="shrink-0" role="img" aria-label={`${label}: ${percent}%`}>
    <circle cx="40" cy="40" r="33" fill="none" stroke="#293448" strokeWidth="6" />
    <circle cx="40" cy="40" r="33" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
      pathLength="100" strokeDasharray="100" strokeDashoffset={100 - percent} transform="rotate(-90 40 40)"
      className="motion-safe:transition-[stroke-dashoffset]" style={{ opacity: percent ? 1 : 0 }} />
    <text x="40" y="41" textAnchor="middle" dominantBaseline="middle" fill="currentColor" className="font-mono text-base font-bold">{percent}%</text>
  </svg>;
}

export function CheckButton({ checked, label, disabled, busy, onClick }) {
  return <button type="button" className={`button w-9 p-0 aria-disabled:opacity-60 ${checked ? 'done' : ''}`} aria-label={label}
    aria-pressed={Boolean(checked)} disabled={disabled} aria-disabled={busy || undefined}
    onClick={() => { if (!busy) onClick(); }}>{checked && <Check size={16} />}</button>;
}

export function Empty({ children }) {
  return <p className="py-3 text-sm text-muted">{children}</p>;
}

export function QueryState({ query, pending = 'Loading…' }) {
  if (query.isError) return <div className="error" role="alert">
    {query.error.message} <button className="button ml-2" onClick={() => query.refetch()}>Retry</button>
  </div>;
  if (query.isPending) return <p role="status" className="py-3 text-sm text-muted">{pending}</p>;
  return null;
}

export function Field({ label, children }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-medium">{label}{children}</label>;
}

export function Modal({ title, close, children }) {
  const heading = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const element = dialog.current;
    element.showModal();
    element.querySelector('[data-initial-focus]')?.focus();
    return () => {
      element.close();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} aria-labelledby={heading}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-line bg-panel p-0 text-ink backdrop:bg-black/70"
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="p-4 sm:p-5">
      <header className="mb-4 flex items-start justify-between gap-3">
        <h2 id={heading} className="text-lg font-semibold">{title}</h2>
        <button type="button" className="button quiet" aria-label="Close dialog" onClick={close}><X size={18} /></button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function ConfirmDialog({ title, close, children, action, label = 'Delete' }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    setPending(true);
    setError('');
    try { await action(); close(); }
    catch (failure) { setError(failure.message); setPending(false); }
  }
  return <Modal title={title} close={close}>
    <div className="stack">
      <p className="text-sm text-muted">{children}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="button" data-initial-focus onClick={close}>Cancel</button>
        <button type="button" className="button danger" disabled={pending} onClick={confirm}>{label}</button>
      </div>
    </div>
  </Modal>;
}

export function ActionMenu({ label, items }) {
  const [open, setOpen] = useState(false);
  const host = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const dismiss = (event) => { if (!host.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  return <div ref={host} className="relative shrink-0"
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && open) { setOpen(false); trigger.current.focus(); }
    }}>
    <button ref={trigger} type="button" className="button quiet" aria-label={label} aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}><Ellipsis size={18} /></button>
    {open && <div id={id} className="absolute right-0 top-full z-20 min-w-36 rounded-lg border border-line bg-panel p-1 shadow-xl">
      {items.map(({ text, action, danger, disabled }) => <button key={text} type="button" disabled={disabled}
        className={`block w-full whitespace-nowrap rounded px-3 py-2 text-left text-sm hover:bg-raised ${danger ? 'text-red-300' : ''}`}
        onClick={() => { trigger.current.focus(); setOpen(false); action(); }}>{text}</button>)}
    </div>}
  </div>;
}

const ToastContext = createContext(null);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [notices, setNotices] = useState([]);
  const nextId = useRef(0);
  const timers = useRef(new Map());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  function notify(message, level = 'success') {
    const id = nextId.current++;
    setNotices((current) => [...current, { id, message, level }]);
    timers.current.set(id, setTimeout(() => {
      setNotices((current) => current.filter((notice) => notice.id !== id));
      timers.current.delete(id);
    }, 4000));
  }
  return <ToastContext.Provider value={notify}>
    {children}
    <div role="status" className="pointer-events-none fixed inset-x-4 top-16 z-40 grid justify-items-end gap-2">
      {notices.map(({ id, message, level }) => <div key={id}
        className={level === 'error' ? 'error shadow-xl' : 'rounded-lg border border-line bg-raised px-4 py-2 text-sm shadow-xl'}>{message}</div>)}
    </div>
  </ToastContext.Provider>;
}

export function FormActions({ close, pending, label, error }) {
  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button className="button" type="button" onClick={close}>Cancel</button>
      <button className="button primary" disabled={pending}>{label}</button>
    </div>
  </>;
}
