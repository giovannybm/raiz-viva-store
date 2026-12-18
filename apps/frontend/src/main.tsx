import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router';
import { Toaster } from 'sonner';
import './index.css';
import { App } from './App';
import { store } from './store';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
        <Toaster
          position="bottom-right"
          richColors
          toastOptions={{ classNames: { toast: '!rounded-2xl !font-sans', actionButton: '!rounded-full !bg-primary !text-primary-foreground' } }}
        />
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
