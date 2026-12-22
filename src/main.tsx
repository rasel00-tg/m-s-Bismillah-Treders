import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {initPWAInstallListeners} from './hooks/usePWAInstall';
import './index.css';

initPWAInstallListeners();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures in unsupported or restricted contexts.
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);

