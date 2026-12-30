/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useProjectStore } from './store';
import { loadServerConfig } from './utils/validateApiKey';
import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/500.css';
import './index.css';

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  // Waited for, so the app doesn't ask for a key that the server has
  loadServerConfig().then(() => {
    useProjectStore.getState().refreshGeminiKey();
    root.render(
      <React.StrictMode>
          <ErrorBoundary>
              <App />
          </ErrorBoundary>
      </React.StrictMode>
    );
  });
}
