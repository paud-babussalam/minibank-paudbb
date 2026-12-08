import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';

type Tone = 'success' | 'error' | 'info';
interface T { id: number; text: string; tone: Tone }

let push: ((t: Omit<T, 'id'>) => void) | null = null;
let seq = 0;

function show(text: string, tone: Tone) {
  if (push) push({ text, tone });
  else console.log(`[${tone}] ${text}`);
}

export const toast = {
  success: (t: string) => show(t, 'success'),
  error: (t: string) => show(t, 'error'),
  info: (t: string) => show(t, 'info'),
};

export function ToastHost() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    push = (t) => {
      const id = ++seq;
      setItems((s) => [...s, { ...t, id }].slice(-3));
      window.setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), t.tone === 'error' ? 6000 : 3500);
    };
    return () => {
      push = null;
    };
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={'toast ' + t.tone}>
          <Icon name={t.tone === 'success' ? 'checkCircle' : t.tone === 'error' ? 'alert' : 'info'} />
          <div>{t.text}</div>
        </div>
      ))}
    </div>
  );
}
