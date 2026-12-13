import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { mockHttp } from './services/http';
import { setupMockApi } from './services/mockServer';
import { MOCK_API_ENABLED } from './services/runtimeMode';
import { store } from './store';

import './styles/styles.css'; // original stylesheet, unchanged
import './styles/extras.css'; // only for the new UI states (errors, modal, spinner, pagination)

// Keep the in-browser API available for local-only development.
// Set VITE_USE_MOCK_API=false to use the Cloudflare Worker routes.
if (MOCK_API_ENABLED) {
  setupMockApi(mockHttp);
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <ToastProvider>
          <ThemeProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </ThemeProvider>
        </ToastProvider>
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
