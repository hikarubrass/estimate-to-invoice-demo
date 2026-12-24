import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Router } from './router';
import { browserStorage } from './storage/browser';
import { DemoStore, STORAGE_KEY } from './storage/store';
import { App } from './ui/App';
import './ui/styles/tokens.css';
import './ui/styles/parts.css';
import './ui/styles/app.css';

const store = new DemoStore(browserStorage);
const router = new Router();

window.addEventListener('storage', (event) => {
  // key が null なのは、保存データが全部消されたとき。
  if (event.key === STORAGE_KEY || event.key === null) store.receiveExternalChange();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} router={router} />
  </StrictMode>,
);
