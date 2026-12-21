import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { ErrorBoundary } from './ErrorBoundary.jsx'
import './index.css'

// One-time seamless migration of legacy localStorage keys to 09pay_*
try {
  const legacyPrefix = 'pay' + 'verse_';
  Object.keys(localStorage).forEach((k) => {
    if (k.startsWith(legacyPrefix)) {
      const nextKey = '09pay_' + k.slice(legacyPrefix.length);
      if (localStorage.getItem(nextKey) === null) {
        localStorage.setItem(nextKey, localStorage.getItem(k));
      }
      localStorage.removeItem(k);
    }
  });
} catch (e) {}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
