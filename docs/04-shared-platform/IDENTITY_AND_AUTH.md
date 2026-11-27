# Identity & Authentication

Evidence: SSO for Microsoft Azure AD exists (EV-006). Implementation UNKNOWN → PROPOSED.

## Components
- **Keycloak** (POC IdP/broker) — realm `vertex`; clients `vertex-strata` and `vertex-fm` (public, PKCE; one per product app, each with redirect URIs only for its own domain; same realm, so single sign-on across strata.<domain> and fm.<domain>), `vertex-api` (bearer-only), integration clients (confidential, client credentials).
- Identity brokering: per tenant, an OIDC IdP config to Microsoft Entra ID; home-realm discovery by email domain.
- API validates JWT (RS256, JWKS cache 10 min): `iss`, `aud=vertex-api`, `exp`, `sub`; custom claims `tid` (active tenant), `mid` (membership id). Roles are **not** trusted from token for authorization — loaded server-side from `role_assignments` (cached 60 s) so revocations take effect quickly.

## Flows
| Flow | Users | Detail |
|---|---|---|
| Auth code + PKCE | all web/PWA | Access token 10 min, refresh 8 h (staff) / 30 days (portal, rotating) |
| Magic link invite | owners, occupiers, fm_clients, contractors | One-time token (24 h), then set password |
| TOTP MFA | staff required; portal optional | Keycloak OTP policy |
| Client credentials | integrations | Scopes e.g. `fm.requests:write`, `strata.read` |
| Payment link token | owners (unauthenticated pay) | Signed JWT 30 days, scope: pay specific charges only |

## Policies
Password ≥ 12 chars, breached-password check (k-anonymity API optional), lockout 5/15 min, session idle 30 min staff. Logout revokes refresh token. Step-up MFA for: bank details change, payment batch submit, period close, SSO config.

## Tables
`users` (id, email unique, name, phone, status, kc_subject), `memberships` (user, tenant, status), `role_assignments`, `api_clients` (tenant, kc_client_id, scopes, status pending/active/revoked), `sessions_audit`.

**Registering an integration (API client).** A tenant admin registers the integration's Keycloak client id (`POST /identity/api-clients`). The registration starts **pending** and grants nothing; the response carries a one-time verification code (only its SHA-256 is kept, valid 7 days). The integration then calls `POST /identity/api-clients/verify` with **its own client-credentials token** (whose verified `azp` must be that client id, which proves it holds the client's secret) and the code (which proves this tenant meant to register it). Only then is the client active and its tokens resolve to the tenant. A Keycloak client id can be active in one tenant only, and a tenant holds at most one live registration per id, so nobody can claim or squat another organisation's integration (BACKEND_AUDIT S7). Revoking a client stops its tokens resolving immediately.
