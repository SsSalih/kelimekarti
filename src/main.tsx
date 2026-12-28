import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { VocabProvider } from './context/VocabContext';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { watchForErrors } from './lib/errorLog';
import './index.css';

watchForErrors();

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary>
        <VocabProvider>
          <App />
        </VocabProvider>
      </ErrorBoundary>
    </StrictMode>
  );
}

if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline registration failure should not block the app.
    });
  });
}
