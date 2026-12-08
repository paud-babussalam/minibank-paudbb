import { useEffect, useRef, useState, type ReactNode, type ChangeEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { angka, parseAngka } from '../lib/format';

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold' | 'success';

interface ButtonProps {
  children?: ReactNode;
  variant?: BtnVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  loading?: boolean;
  block?: boolean;
  title?: string;
  className?: string;
  id?: string;
}

export function Button({
  children, variant = 'primary', size = 'md', icon, onClick, type = 'button',
  disabled, loading, block, title, className, id,
}: ButtonProps) {
  const cls = ['btn'];
  if (variant !== 'primary') cls.push('btn-' + variant);
  if (size === 'sm') cls.push('btn-sm');
  if (size === 'lg') cls.push('btn-lg');
  if (!children) cls.push('btn-icon');
  if (block) cls.push('btn-block');
  if (className) cls.push(className);
  return (
    <button id={id} type={type} className={cls.join(' ')} onClick={onClick} disabled={disabled || loading} title={title} aria-label={title}>
      {loading ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className }: FieldProps) {
  return (
    <div className={'field' + (className ? ' ' + className : '')}>
      {label ? <label>{label}</label> : null}
      {children}
      {error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

interface InputProps {
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  maxLength?: number;
  inputMode?: 'text' | 'numeric' | 'tel' | 'email' | 'search' | 'decimal';
  onEnter?: () => void;
  name?: string;
  min?: string;
  max?: string;
  autoComplete?: string;
  id?: string;
}

export function Input({ value, onChange, className, onEnter, ...rest }: InputProps) {
  return (
    <input
      {...rest}
      className={'input' + (className ? ' ' + className : '')}
      value={value}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && onEnter) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

interface MoneyInputProps {
  value: number;
  onChange: (v: number) => void;
  autoFocus?: boolean;
  onEnter?: () => void;
  big?: boolean;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
}

/** Input nominal rupiah dengan pemisah ribuan otomatis */
export function MoneyInput({ value, onChange, autoFocus, onEnter, big = true, placeholder = '0', id, disabled }: MoneyInputProps) {
  return (
    <input
      id={id}
      className={'input ' + (big ? 'input-money' : 'right')}
      inputMode="numeric"
      autoFocus={autoFocus}
      disabled={disabled}
      placeholder={placeholder}
      value={value ? angka(value) : ''}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(Math.min(parseAngka(e.target.value), 999999999999))}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && onEnter) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

interface SelectProps {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}

export function Select({ value, onChange, options, placeholder, className, disabled, id }: SelectProps) {
  return (
    <select
      id={id}
      className={'select' + (className ? ' ' + className : '')}
      value={value}
      disabled={disabled}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
    >
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

export function Textarea({ value, onChange, placeholder, rows = 3 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <textarea
      className="textarea"
      rows={rows}
      value={value}
      placeholder={placeholder}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
    />
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Card({ children, title, actions, className, bodyClass, noBody }: {
  children?: ReactNode; title?: ReactNode; actions?: ReactNode; className?: string; bodyClass?: string; noBody?: boolean;
}) {
  return (
    <div className={'card' + (className ? ' ' + className : '')}>
      {title || actions ? (
        <div className="card-head">
          {typeof title === 'string' ? <h3>{title}</h3> : title}
          {actions ? <div className="row">{actions}</div> : null}
        </div>
      ) : null}
      {noBody ? children : <div className={'card-body' + (bodyClass ? ' ' + bodyClass : '')}>{children}</div>}
    </div>
  );
}

export function Stat({ label, value, icon, tone = 'primary', sub }: { label: string; value: ReactNode; icon: IconName; tone?: string; sub?: ReactNode }) {
  return (
    <div className="card stat">
      <div className={'stat-ico tone-' + tone}><Icon name={icon} /></div>
      <div className="grow">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub ? <div className="xs muted">{sub}</div> : null}
      </div>
    </div>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'green' | 'red' | 'gold' | 'gray' | 'sky' | 'primary' }) {
  return <span className={'badge badge-' + tone}>{children}</span>;
}

export function Spinner() {
  return <span className="spinner" />;
}

export function Loading({ text = 'Memuat data…' }: { text?: string }) {
  return (
    <div className="loading-block"><Spinner /> {text}</div>
  );
}

export function Empty({ text = 'Belum ada data', icon = 'database' }: { text?: string; icon?: IconName }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <div>{text}</div>
    </div>
  );
}

export function Alert({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'error' | 'success' }) {
  const ic: Record<string, IconName> = { info: 'info', warn: 'alert', error: 'alert', success: 'checkCircle' };
  return (
    <div className={'alert alert-' + tone}>
      <Icon name={ic[tone]} />
      <div className="grow">{children}</div>
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
}

export function Modal({ open, onClose, title, children, footer, size = 'md', closeOnBackdrop = true }: ModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const h = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className="modal-back"
      onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={'modal' + (size !== 'md' ? ' ' + size : '')} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <Button variant="ghost" size="sm" icon="x" onClick={onClose} title="Tutup" />
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Dialog konfirmasi berbasis Promise ---------- */
interface ConfirmOpts {
  title?: string;
  message: ReactNode;
  okText?: string;
  danger?: boolean;
  input?: { label: string; placeholder?: string; required?: boolean };
}
type ConfirmResult = { ok: boolean; value: string };
let openConfirm: ((o: ConfirmOpts) => Promise<ConfirmResult>) | null = null;

export function confirmDialog(o: ConfirmOpts): Promise<ConfirmResult> {
  if (!openConfirm) return Promise.resolve({ ok: window.confirm(String(o.message)), value: '' });
  return openConfirm(o);
}

export function ConfirmHost() {
  const [state, setState] = useState<{ o: ConfirmOpts; resolve: (r: ConfirmResult) => void } | null>(null);
  const [val, setVal] = useState('');
  useEffect(() => {
    openConfirm = (o) =>
      new Promise<ConfirmResult>((resolve) => {
        setVal('');
        setState({ o, resolve });
      });
    return () => {
      openConfirm = null;
    };
  }, []);
  if (!state) return null;
  const close = (ok: boolean) => {
    state.resolve({ ok, value: val });
    setState(null);
  };
  const needVal = !!state.o.input?.required && !val.trim();
  return (
    <Modal
      open
      onClose={() => close(false)}
      title={state.o.title || 'Konfirmasi'}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>Batal</Button>
          <Button variant={state.o.danger ? 'danger' : 'primary'} disabled={needVal} onClick={() => close(true)}>
            {state.o.okText || 'Ya, lanjutkan'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div>{state.o.message}</div>
        {state.o.input ? (
          <Field label={state.o.input.label}>
            <Input value={val} onChange={setVal} placeholder={state.o.input.placeholder} autoFocus />
          </Field>
        ) : null}
      </div>
    </Modal>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button key={it.value} type="button" role="tab" className={'tab' + (it.value === value ? ' active' : '')} onClick={() => onChange(it.value)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="seg">
      {items.map((it) => (
        <button key={it.value} type="button" className={it.value === value ? 'active' : ''} onClick={() => onChange(it.value)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function PageHead({ title, desc, actions }: { title: ReactNode; desc?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {desc ? <p>{desc}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </div>
  );
}

export function Avatar({ nama, src, size }: { nama: string; src?: string | null; size?: 'lg' }) {
  const parts = (nama || '?').trim().split(/\s+/);
  const ini = ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  return <div className={'avatar' + (size ? ' ' + size : '')}>{src ? <img src={src} alt={nama} /> : ini || '?'}</div>;
}
