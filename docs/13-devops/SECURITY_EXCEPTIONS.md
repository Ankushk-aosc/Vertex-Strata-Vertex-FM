# Security scan exceptions

CI fails a pull request on any new HIGH or CRITICAL finding (FIX-04, [DEVSECOPS.md](DEVSECOPS.md)):

| Scan | Where | Gate |
|---|---|---|
| Dependency audit | `ci.yml` → `pnpm audit --prod --audit-level=high` | HIGH/CRITICAL advisories in production dependencies |
| Static analysis | `ci.yml` → Semgrep 1.99.0, packs `p/typescript`, `p/nodejs`, `p/secrets` | any finding (`--error`) |
| Image scan | `platform.yml` → Trivy 0.58.1 on the `vertex-api` image | HIGH/CRITICAL with a fixed version available |

The findings below were present when the gates were added (2026-11-30). They are excepted so that the gates catch
anything new. Each one expires on **2026-12-31**: Trivy fails again after that date, and the pnpm exception must be
removed by hand (pnpm has no expiry). The fix for all of them is a dependency upgrade, tracked as its own work item.
None was found to be reachable in the current code; that is a judgement from reading the code, not a proof.

| Advisory | Package (version) | Path | Why it is not exploitable today | Fix |
|---|---|---|---|---|
| GHSA-m7jm-9gc2-mpf2 / CVE-2026-25896 (critical), GHSA-jmr7-xgp7-cmfj / CVE-2026-26278, GHSA-8gc5-j5rx-235r / CVE-2026-33036 | fast-xml-parser 4.4.1 | `@aws-sdk/client-s3` → `@aws-sdk/core` | Parses XML responses from the S3 endpoint the API itself calls (our own bucket); no user-supplied XML is parsed | Upgrade the AWS SDK v3 packages (pulls fast-xml-parser ≥ 4.5.5) |
| GHSA-5j98-mcp5-4vw2 / CVE-2025-64756 | glob 11.0.3 | `node-pg-migrate` | Command injection in the glob **CLI** (`-c/--cmd`); the CLI is never run | Upgrade node-pg-migrate (glob ≥ 11.1.0) |
| GHSA-wmrf-hv6w-mr66 / CVE-2026-32763, GHSA-8cpq-38p9-67gx / CVE-2026-33468, GHSA-pv5w-4p9q-p3v2 / CVE-2026-44635 | kysely 0.27.6 | direct | JSON-path key injection and MySQL escaping: the code builds no Kysely JSON-path references and uses Postgres only | Upgrade to kysely ≥ 0.28.17 (minor-version API changes: run the full DB suite) |
| GHSA-mrhx-c7xc-m3w5 | zod 3.x | direct | Memory exhaustion on oversized constrained collections; request bodies are capped (`BODY_LIMIT_BYTES`) and arrays in schemas have `max` limits | zod ≥ 4.6.6: a major upgrade across every schema |

Removed rather than excepted: the npm CLI bundled in `node:22-alpine` (pacote, sigstore, brace-expansion,
ip-address, picomatch findings) is deleted from the runtime image, which runs `node` only.

Fixed rather than excepted (2026-12-01, FIX-10): GHSA-ghv9-86vm-4v8m (critical), cross-spawn 7.0.6 via
`node-pg-migrate` → `glob` → `foreground-child`, published after the gates were added. A `pnpm.overrides` entry
moves it to cross-spawn 7.1.2; remove the override once node-pg-migrate is upgraded.

Fixed rather than excepted: Semgrep `gcm-no-tag-length` in `apps/api/src/core/field-crypto.ts`. GCM tags are now
pinned to 16 bytes; a test shows a truncated 4-byte tag used to decrypt successfully.

Suppressed as a false positive: Semgrep `raw-html-format` on the mock payment page (`apps/mocks/src/server.ts`): every
interpolated value goes through `esc()`, and the page exists only in the local/demo mock provider.
