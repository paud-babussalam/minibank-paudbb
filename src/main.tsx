import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import './styles/print.css';
import { App } from './App';
import { siapkanPasang } from './lib/pasang';

siapkanPasang();

try {
  document.documentElement.setAttribute('data-theme', localStorage.getItem('mb-theme') || 'light');
  document.documentElement.setAttribute('data-tema', localStorage.getItem('mb-tema') || 'tosca');
} catch {
  /* abaikan */
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
