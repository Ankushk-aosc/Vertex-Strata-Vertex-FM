import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createOidcAuth, oidcConfigFromEnv } from './auth/auth';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing');

const auth = createOidcAuth(oidcConfigFromEnv(import.meta.env, window.location.origin));

createRoot(root).render(
  <StrictMode>
    <App auth={auth} />
  </StrictMode>,
);
