import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { MainPanel } from './views/MainPanel';
import { PetWindow } from './views/PetWindow';

const params = new URLSearchParams(window.location.search);
const view = params.get('view') === 'pet' ? 'pet' : 'main';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{view === 'pet' ? <PetWindow /> : <MainPanel />}</React.StrictMode>,
);
