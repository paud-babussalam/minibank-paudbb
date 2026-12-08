import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import './styles/print.css';
import { App } from './App';

try {
  document.documentElement.setAttribute('data-theme', localStorage.getItem('mb-theme') || 'light');
} catch {
  /* abaikan */
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
