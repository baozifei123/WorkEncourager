import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { MainPanel } from './views/MainPanel';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MainPanel />
  </React.StrictMode>,
);
