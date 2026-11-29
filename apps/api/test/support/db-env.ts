/**
 * Environment for every DB test file (vitest.db.config.ts setupFiles), before any app is built.
 *
 * The API limits requests per client address, and since SF-11 the counters live in Redis, shared by every app
 * instance. Every simulated user in these tests is the same in-process address (127.0.0.1), across all files, so the
 * default (200 per 10 s) would count the whole suite's traffic as one client and return 429 on a fast machine (CI).
 * The limiter itself is tested with explicit limits and distinct addresses (src/core/security-hardening.test.ts,
 * test/db/rate-limit-shared.test.ts); an explicit RATE_LIMIT_MAX still wins.
 */
process.env.RATE_LIMIT_MAX ??= '100000';
