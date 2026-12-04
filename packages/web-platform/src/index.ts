/**
 * @vertex/web-platform — the shared web platform used by both product apps (apps/vertex-strata, apps/vertex-fm):
 * runtime config, OIDC sign-in against the shared realm, the typed client for the shared API, tenant switching,
 * the licence-aware staff shell, and the shared menu sections. Presentational components live in @vertex/shared-ui.
 */
export * from './api';
export * from './auth';
export * from './config';
export * from './menu';
export * from './ProductApp';
export { type ProductDefinition, type ProductRouteParents, type RouterContext, type SignInScreenProps, appPage, areaPage, placeholderArea, requireSession, useApi, useMutation, useParams, useQuery, useQueryClient, useRouter } from './router';
export * from './shell';
export { ApprovalsPage, SuppliersPage, useMyPermissions, useTenantCurrency } from './common-screens';
export { bootProductApp } from './boot';
/** Router primitives a product's own shell needs (ProductDefinition.shell), so apps do not depend on the router directly. */
export { Link, Outlet, useRouterState } from '@tanstack/react-router';
