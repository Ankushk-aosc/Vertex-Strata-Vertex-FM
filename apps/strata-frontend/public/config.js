// Local development runtime config for Vertex Strata. In a deployed container this file is generated at start-up
// from the environment (infra/web/40-vertex-config.sh); see deploy/app.env.example. No secrets belong here.
window.__VERTEX_CONFIG__ = {
  apiBaseUrl: 'http://localhost:3000/api/v1',
  authBaseUrl: 'http://localhost:8080',
  oidcRealm: 'vertex',
  oidcClientId: 'vertex-strata',
  strataAppUrl: 'http://localhost:5173',
  fmAppUrl: 'http://localhost:5174',
};
