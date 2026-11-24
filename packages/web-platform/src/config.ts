/**
 * Runtime configuration for a product web app.
 *
 * Each product app (apps/vertex-strata, apps/vertex-fm) is one static build that can be deployed to any domain:
 * the values below are read at page load from `window.__VERTEX_CONFIG__`, which the container writes to
 * /config.js from its environment (STRATA_APP_URL, FM_APP_URL, API_BASE_URL, AUTH_BASE_URL, OIDC_CLIENT_ID;
 * see infra/web/40-vertex-config.sh). Nothing about a domain is compiled into the bundle.
 * In local dev the app's public/config.js provides the same object.
 */
export type Product = 'strata' | 'fm';

export const PRODUCTS: readonly Product[] = ['strata', 'fm'];

export const PRODUCT_NAMES: Record<Product, string> = { strata: 'Vertex Strata', fm: 'Vertex FM' };

export interface RuntimeConfig {
  /** Absolute base URL of the shared API, e.g. https://api.example.com/api/v1. */
  apiBaseUrl: string;
  /** OIDC issuer (Keycloak realm URL), e.g. https://auth.example.com/realms/vertex. */
  oidcAuthority: string;
  /** This app's own public OIDC client (one per product app). */
  oidcClientId: string;
  /** Public origin of each product app, used for links between the two products. */
  appUrls: Record<Product, string>;
}

/** Shape of window.__VERTEX_CONFIG__ (all strings, as written by the container entrypoint). */
export interface RawRuntimeConfig {
  apiBaseUrl?: string;
  authBaseUrl?: string;
  oidcRealm?: string;
  oidcClientId?: string;
  strataAppUrl?: string;
  fmAppUrl?: string;
}

declare global {
  interface Window {
    __VERTEX_CONFIG__?: RawRuntimeConfig;
  }
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

function absoluteUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Runtime config is missing ${name}`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Runtime config ${name} must be an absolute URL, got "${value}"`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Runtime config ${name} must be http(s)`);
  return trimSlash(url.href);
}

/** Validates the raw config. Throws a readable error so a misconfigured deployment fails loudly at load. */
export function parseRuntimeConfig(raw: RawRuntimeConfig | undefined): RuntimeConfig {
  if (!raw) throw new Error('Runtime config (window.__VERTEX_CONFIG__) was not loaded: is /config.js served?');
  const authBase = absoluteUrl('authBaseUrl', raw.authBaseUrl);
  if (!raw.oidcClientId) throw new Error('Runtime config is missing oidcClientId');
  return {
    apiBaseUrl: absoluteUrl('apiBaseUrl', raw.apiBaseUrl),
    oidcAuthority: `${authBase}/realms/${raw.oidcRealm || 'vertex'}`,
    oidcClientId: raw.oidcClientId,
    appUrls: { strata: absoluteUrl('strataAppUrl', raw.strataAppUrl), fm: absoluteUrl('fmAppUrl', raw.fmAppUrl) },
  };
}
