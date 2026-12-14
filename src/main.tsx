import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { repos } from './db/singleton';
import './index.css';
import { initPwaAutoReload } from './pwa/registerPwaUpdates';
import { AppMotionProvider } from './ui/motion/AppMotionProvider';

initPwaAutoReload();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

const root = createRoot(rootElement);

void repos
  .ensureInitialized()
  .catch(() => undefined)
  .finally(() => {
    root.render(
      <StrictMode>
        <AppMotionProvider>
          <App />
        </AppMotionProvider>
      </StrictMode>,
    );
  });
