import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { trackKeyboardFocus } from './lib/keyboardFocus';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root is missing from index.html');

trackKeyboardFocus();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
