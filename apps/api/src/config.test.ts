import { describe, expect, it } from 'vitest';
import { allowedOrigins, isMockOrLocalUrl, loadConfig } from './config';

const PROVIDERS = {
  PAYMENTS_PROVIDER_URL: 'https://payments.example.com',
  BANK_PROVIDER_URL: 'https://bank.example.com',
  COLLECTIONS_PROVIDER_URL: 'https://collections.example.com',
  SMS_PROVIDER_URL: 'https://sms.example.com',
  RESIDENT_APP_WEBHOOK_URL: 'https://resident.example.com/webhooks',
};

describe('loadConfig', () => {
  it('uses local compose defaults outside production', () => {
    const cfg = loadConfig({ NODE_ENV: 'development' });
    expect(cfg.PORT).toBe(3000);
    expect(cfg.DATABASE_URL).toMatch(/^postgres:\/\/app_user:[^@]+@localhost:5432\/vertex$/);
    expect(cfg.FEATURE_FLAGS).toEqual([]);
  });

  it('lets environment values override defaults', () => {
    const cfg = loadConfig({ NODE_ENV: 'test', PORT: '4321', FEATURE_FLAGS: 'ai.assistant, fm.offline' });
    expect(cfg.PORT).toBe(4321);
    expect(cfg.FEATURE_FLAGS).toEqual(['ai.assistant', 'fm.offline']);
  });

  it('refuses to start in production when required values are missing', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/refusing to start/);
  });

  it('rejects malformed values', () => {
    expect(() => loadConfig({ NODE_ENV: 'development', PORT: 'not-a-port' })).toThrow(/PORT/);
    expect(() => loadConfig({ NODE_ENV: 'development', DATABASE_URL: 'nope' })).toThrow(/DATABASE_URL/);
  });

  it('allows only the configured product app origins (CORS), normalised, with optional extras', () => {
    const cfg = loadConfig({ NODE_ENV: 'development', STRATA_APP_URL: 'https://strata.example.com/', FM_APP_URL: 'https://fm.example.com', CORS_EXTRA_ORIGINS: 'https://preview.example.com, ' });
    expect(allowedOrigins(cfg)).toEqual(['https://strata.example.com', 'https://fm.example.com', 'https://preview.example.com']);
    expect(allowedOrigins(loadConfig({ NODE_ENV: 'development' }))).toEqual(['http://localhost:5173', 'http://localhost:5174']);
  });

  it.each(['*', 'https://strata.example.com/app', 'strata.example.com', 'https://*.example.com'])('rejects %s as an app origin', (value) => {
    expect(() => loadConfig({ NODE_ENV: 'development', STRATA_APP_URL: value })).toThrow(/STRATA_APP_URL/);
    expect(() => loadConfig({ NODE_ENV: 'development', CORS_EXTRA_ORIGINS: value })).toThrow(/CORS_EXTRA_ORIGINS/);
  });

  it('SF-11: TRUST_PROXY defaults to trusting no proxy and never accepts "trust everyone"', () => {
    expect(loadConfig({ NODE_ENV: 'development' }).TRUST_PROXY).toBe(false);
    expect(loadConfig({ NODE_ENV: 'development', TRUST_PROXY: 'none' }).TRUST_PROXY).toBe(false);
    expect(loadConfig({ NODE_ENV: 'development', TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(loadConfig({ NODE_ENV: 'development', TRUST_PROXY: '10.0.0.0/8, 192.0.2.7,loopback' }).TRUST_PROXY).toEqual(['10.0.0.0/8', '192.0.2.7', 'loopback']);
    expect(loadConfig({ NODE_ENV: 'development', TRUST_PROXY: 'fd00::/8' }).TRUST_PROXY).toEqual(['fd00::/8']);
    for (const bad of ['true', 'all', '*', '0', '11', '0.0.0.0/0', '::/0', '10.0.0.0/33', 'proxy.example.com', '10.0.0.1/8/1']) {
      expect(() => loadConfig({ NODE_ENV: 'development', TRUST_PROXY: bad }), bad).toThrow(/TRUST_PROXY/);
    }
  });

  it('requires https app origins in production', () => {
    const prod = {
      NODE_ENV: 'production', PORT: '3000', LOG_LEVEL: 'info', DATABASE_URL: 'postgres://u:p@db:5432/v', REDIS_URL: 'redis://r:6379', S3_ENDPOINT: 'https://s3.example.com',
      S3_REGION: 'ap-southeast-2', S3_BUCKET_QUARANTINE: 'q', S3_BUCKET_DOCS: 'd', OIDC_ISSUER: 'https://auth.example.com/realms/vertex', OIDC_AUDIENCE: 'vertex-api',
      SMTP_URL: 'smtps://relay:secret@smtp.example.com:465', CLAMAV_HOST: 'clamav:3310', CURSOR_SECRET: 'x'.repeat(40), LOCAL_MASTER_KEY: 'y'.repeat(40), PAYMENTS_WEBHOOK_SECRET: 'z'.repeat(20), COLLECTIONS_WEBHOOK_SECRET: 'w'.repeat(20), PAYLINK_SIGNING_KEY: 'k'.repeat(40), RESIDENT_APP_WEBHOOK_SECRET: 'r'.repeat(40),
      STRATA_APP_URL: 'https://strata.example.com', FM_APP_URL: 'https://fm.example.com',
      ...PROVIDERS,
    };
    expect(loadConfig(prod).FM_APP_URL).toBe('https://fm.example.com');
    expect(() => loadConfig({ ...prod, FM_APP_URL: 'http://fm.example.com' })).toThrow(/FM_APP_URL: must use https/);
    expect(() => loadConfig({ ...prod, STRATA_APP_URL: undefined })).toThrow(/STRATA_APP_URL/);
    expect(() => loadConfig({ ...prod, PAYLINK_SIGNING_KEY: undefined })).toThrow(/PAYLINK_SIGNING_KEY/); // no dev default in production
    expect(() => loadConfig({ ...prod, RESIDENT_APP_WEBHOOK_SECRET: undefined })).toThrow(/RESIDENT_APP_WEBHOOK_SECRET/);
    expect(loadConfig(prod).AI_FALLBACK_URL).toBeUndefined(); // no mock-LLM fallback unless configured in production
  });

  describe('BACKEND_AUDIT S4: production refuses mock providers, dev secrets and plain SMTP', () => {
    const prod = {
      NODE_ENV: 'production', PORT: '3000', LOG_LEVEL: 'info', DATABASE_URL: 'postgres://u:p@db:5432/v', REDIS_URL: 'redis://r:6379', S3_ENDPOINT: 'https://s3.example.com',
      S3_REGION: 'ap-southeast-2', S3_BUCKET_QUARANTINE: 'q', S3_BUCKET_DOCS: 'd', OIDC_ISSUER: 'https://auth.example.com/realms/vertex', OIDC_AUDIENCE: 'vertex-api',
      SMTP_URL: 'smtps://relay:secret@smtp.example.com:465', CLAMAV_HOST: 'clamav:3310', CURSOR_SECRET: 'x'.repeat(40), LOCAL_MASTER_KEY: 'y'.repeat(40), PAYMENTS_WEBHOOK_SECRET: 'z'.repeat(20), COLLECTIONS_WEBHOOK_SECRET: 'w'.repeat(20), PAYLINK_SIGNING_KEY: 'k'.repeat(40), RESIDENT_APP_WEBHOOK_SECRET: 'r'.repeat(40),
      STRATA_APP_URL: 'https://strata.example.com', FM_APP_URL: 'https://fm.example.com',
      ...PROVIDERS,
    };

    it('SF-13: production refuses an identity provider (OIDC_ISSUER, OIDC_JWKS_URL) that is not https', () => {
      expect(loadConfig(prod).OIDC_ISSUER).toBe('https://auth.example.com/realms/vertex');
      expect(() => loadConfig({ ...prod, OIDC_ISSUER: 'http://auth.example.com/realms/vertex' })).toThrow(/OIDC_ISSUER: must use https in production/);
      expect(() => loadConfig({ ...prod, OIDC_JWKS_URL: 'http://auth.example.com/realms/vertex/protocol/openid-connect/certs' })).toThrow(/OIDC_JWKS_URL: must use https in production/);
      expect(loadConfig({ ...prod, OIDC_JWKS_URL: 'https://auth.example.com/realms/vertex/protocol/openid-connect/certs' }).OIDC_JWKS_URL).toMatch(/^https:/);
      // Outside production a local http Keycloak is fine.
      expect(loadConfig({ NODE_ENV: 'development', OIDC_ISSUER: 'http://localhost:8080/realms/vertex' }).OIDC_ISSUER).toMatch(/^http:/);
    });

    it('P0-05: staff MFA is required by default and production refuses MFA_ENFORCEMENT=off', () => {
      expect(loadConfig(prod).MFA_ENFORCEMENT).toBe('required');
      expect(() => loadConfig({ ...prod, MFA_ENFORCEMENT: 'off' })).toThrow(/MFA_ENFORCEMENT: must be "required" in production/);
      expect(loadConfig({ NODE_ENV: 'test', MFA_ENFORCEMENT: 'off' }).MFA_ENFORCEMENT).toBe('off'); // local development only
    });

    it('starts with real https providers and smtps, and keeps ALLOW_MOCK_PROVIDERS off by default', () => {
      const cfg = loadConfig(prod);
      expect(cfg.ALLOW_MOCK_PROVIDERS).toBe(false);
      expect(cfg.PAYMENTS_PROVIDER_URL).toBe('https://payments.example.com');
    });

    it('refuses a provider URL left unset (its default is the local mock), naming every one', () => {
      const msg = (() => {
        try {
          loadConfig({ ...prod, PAYMENTS_PROVIDER_URL: undefined, SMS_PROVIDER_URL: undefined });
        } catch (e) {
          return (e as Error).message;
        }
        return '';
      })();
      expect(msg).toMatch(/PAYMENTS_PROVIDER_URL: must be set in production/);
      expect(msg).toMatch(/SMS_PROVIDER_URL: must be set in production/);
    });

    it.each([
      ['PAYMENTS_PROVIDER_URL', 'http://localhost:4010/payments'],
      ['BANK_PROVIDER_URL', 'http://mocks:4010/bank'],
      ['COLLECTIONS_PROVIDER_URL', 'https://127.0.0.1/collections'],
      ['RESIDENT_APP_WEBHOOK_URL', 'http://[::1]:4010/resident-app/webhooks'],
      ['AI_FALLBACK_URL', 'http://mocks:4010/llm'],
    ])('refuses %s pointing at a local or mock service (%s)', (key, value) => {
      expect(() => loadConfig({ ...prod, [key]: value })).toThrow(new RegExp(`${key}: points at a local or mock service`));
    });

    it('refuses a non-https provider URL', () => {
      expect(() => loadConfig({ ...prod, SMS_PROVIDER_URL: 'http://sms.example.com' })).toThrow(/SMS_PROVIDER_URL: must use https/);
    });

    it('refuses plain smtp:// in production', () => {
      expect(() => loadConfig({ ...prod, SMTP_URL: 'smtp://smtp.example.com:25' })).toThrow(/SMTP_URL: must use smtps/);
    });

    it.each(['PAYLINK_SIGNING_KEY', 'RESIDENT_APP_WEBHOOK_SECRET', 'CURSOR_SECRET'])('refuses the local dev value of %s', (key) => {
      expect(() => loadConfig({ ...prod, [key]: `dev-only-${'x'.repeat(40)}` })).toThrow(new RegExp(`${key}: the local dev value is not allowed`));
    });

    it('ALLOW_MOCK_PROVIDERS=true lets a demo deployment use the mocks and a plain relay, but never dev secrets or http origins', () => {
      const demo = { ...prod, ALLOW_MOCK_PROVIDERS: 'true', PAYMENTS_PROVIDER_URL: 'http://mocks:4010/payments', SMTP_URL: 'smtp://mailpit:1025' };
      expect(loadConfig(demo).ALLOW_MOCK_PROVIDERS).toBe(true);
      expect(() => loadConfig({ ...demo, PAYLINK_SIGNING_KEY: `dev-only-${'x'.repeat(40)}` })).toThrow(/PAYLINK_SIGNING_KEY/);
      expect(() => loadConfig({ ...demo, FM_APP_URL: 'http://fm.example.com' })).toThrow(/FM_APP_URL: must use https/);
      expect(() => loadConfig({ ...demo, PAYMENTS_PROVIDER_URL: undefined })).toThrow(/PAYMENTS_PROVIDER_URL: must be set/);
    });

    it('refuses to start with NODE_ENV unset against a real (https) identity provider, but not locally', () => {
      expect(() => loadConfig({ OIDC_ISSUER: 'https://auth.example.com/realms/vertex' })).toThrow(/NODE_ENV: must be set/);
      expect(loadConfig({ OIDC_ISSUER: 'http://localhost:8080/realms/vertex' }).NODE_ENV).toBe('development');
    });

    it.each([
      ['http://localhost:4010/x', true],
      ['http://app.localhost', true],
      ['http://127.0.0.2:1', true],
      ['http://[::1]/', true],
      ['http://mocks:4010', true],
      ['not a url', true],
      ['https://payments.example.com', false],
      ['https://localhosting.example.com', false],
    ])('isMockOrLocalUrl(%s) is %s', (value, expected) => {
      expect(isMockOrLocalUrl(value)).toBe(expected);
    });
  });
});