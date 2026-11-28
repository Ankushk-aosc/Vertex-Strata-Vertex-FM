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

Enforcement (P0-05, default used, not signed off): the API, not only the login page, enforces this.
- Staff roles (platform_admin, tenant_admin, strata_manager, strata_accountant, fm_manager, fm_coordinator, technician, auditor) need MFA evidence in the access token (`amr` from the Keycloak AMR mapper, or an MFA `acr`) on every route except `GET /me` and `POST /me/logout`, else 403 `MFA_REQUIRED`. Portal roles, and contractor (INFERRED), do not.
- SSO tokens (`identity_provider` claim) skip the staff baseline: the corporate IdP owns MFA (INFERRED).
- Step-up routes (`PUT /suppliers/{id}/bank-details`, `POST /strata/payment-batches`, `POST /strata/payment-batches/{id}/approve`, `POST /strata/schemes/{id}/periods/{month}/close`, SSO settings in `PATCH /platform/tenants/{id}`) need MFA with `auth_time` within 15 minutes, or for SSO a sign-in at the IdP within 15 minutes (INFERRED), else 403 `STEP_UP_MFA_REQUIRED`.
- `MFA_ENFORCEMENT=required|off` (default required; production refuses off; off only switches off the staff baseline).
- Keycloak (infra/keycloak/vertex-realm.json): browser flow "vertex browser" (password, then OTP for users who have one) with AMR references `pwd` / `otp`, and `amr` + `identity_provider` token mappers on vertex-strata and vertex-fm. The apps send a staff user without MFA to /mfa, which offers enrolment (`kc_action=CONFIGURE_TOTP`) or a fresh sign-in (`prompt=login`).

## Tables
`users` (id, email unique, name, phone, status, kc_subject), `memberships` (user, tenant, status), `role_assignments`, `api_clients` (tenant, kc_client_id, scopes, status pending/active/revoked), `sessions_audit`.

**Registering an integration (API client).** A tenant admin registers the integration's Keycloak client id (`POST /identity/api-clients`). The registration starts **pending** and grants nothing; the response carries a one-time verification code (only its SHA-256 is kept, valid 7 days). The integration then calls `POST /identity/api-clients/verify` with **its own client-credentials token** (whose verified `azp` must be that client id, which proves it holds the client's secret) and the code (which proves this tenant meant to register it). Only then is the client active and its tokens resolve to the tenant. A Keycloak client id can be active in one tenant only, and a tenant holds at most one live registration per id, so nobody can claim or squat another organisation's integration (BACKEND_AUDIT S7). Revoking a client stops its tokens resolving immediately.
