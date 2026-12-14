import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '../design-system/btc-swiftflow/tokens.css';
import './index.css';
import './systems/finance/index.css';
import './systems/procurement/index.css';
import './shared-ui.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
