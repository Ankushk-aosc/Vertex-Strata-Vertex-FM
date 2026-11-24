/** Entry-point helper: reads the runtime config, creates the OIDC client for this app, and renders it. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createOidcAuth } from './auth';
import { parseRuntimeConfig } from './config';
import { ProductApp } from './ProductApp';
import type { ProductDefinition } from './router';

export function bootProductApp(definition: ProductDefinition, rootElement = document.getElementById('root')) {
  if (!rootElement) throw new Error('#root element missing');
  let config;
  try {
    config = parseRuntimeConfig(window.__VERTEX_CONFIG__);
  } catch (e) {
    // A misconfigured deployment fails visibly instead of calling the wrong host.
    rootElement.textContent = e instanceof Error ? e.message : String(e);
    throw e;
  }
  const auth = createOidcAuth({ authority: config.oidcAuthority, clientId: config.oidcClientId, origin: window.location.origin });
  createRoot(rootElement).render(
    <StrictMode>
      <ProductApp definition={definition} config={config} auth={auth} />
    </StrictMode>,
  );
}
