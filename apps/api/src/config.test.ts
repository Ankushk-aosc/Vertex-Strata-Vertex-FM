import { describe, expect, it } from 'vitest';
import { allowedOrigins, loadConfig } from './config';

describe('loadConfig', () => {
  it('uses the approved AI request limits and accepts positive integer overrides', () => {
    expect(loadConfig({ NODE_ENV: 'test' })).toMatchObject({
      AI_RATE_LIMIT_USER_REQUESTS: 10, AI_RATE_LIMIT_TENANT_REQUESTS: 60,
      AI_RATE_LIMIT_WINDOW_SECONDS: 60, AI_DEFAULT_MONTHLY_BUDGET_USD: 50,
    });
    expect(loadConfig({
      NODE_ENV: 'test', AI_RATE_LIMIT_USER_REQUESTS: '2',
      AI_RATE_LIMIT_TENANT_REQUESTS: '7', AI_RATE_LIMIT_WINDOW_SECONDS: '5',
    })).toMatchObject({
      AI_RATE_LIMIT_USER_REQUESTS: 2, AI_RATE_LIMIT_TENANT_REQUESTS: 7, AI_RATE_LIMIT_WINDOW_SECONDS: 5,
    });
    expect(() => loadConfig({ NODE_ENV: 'test', AI_RATE_LIMIT_WINDOW_SECONDS: '0' })).toThrow(/AI_RATE_LIMIT_WINDOW_SECONDS/);
  });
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
    expect(cfg.AI_EXTERNAL_PROVIDERS_ENABLED).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', AI_EXTERNAL_PROVIDERS_ENABLED: 'true' }).AI_EXTERNAL_PROVIDERS_ENABLED).toBe(true);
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

  it('requires https app origins in production', () => {
    const prod = {
      NODE_ENV: 'production', PORT: '3000', LOG_LEVEL: 'info', DATABASE_URL: 'postgres://u:p@db:5432/v', REDIS_URL: 'redis://r:6379', S3_ENDPOINT: 'https://s3.example.com',
      S3_REGION: 'ap-southeast-2', S3_BUCKET_QUARANTINE: 'q', S3_BUCKET_DOCS: 'd', OIDC_ISSUER: 'https://auth.example.com/realms/vertex', OIDC_AUDIENCE: 'vertex-api',
      SMTP_URL: 'smtp://mail:25', CLAMAV_HOST: 'clamav:3310', CURSOR_SECRET: 'x'.repeat(40), LOCAL_MASTER_KEY: 'y'.repeat(40), PAYMENTS_WEBHOOK_SECRET: 'z'.repeat(20), COLLECTIONS_WEBHOOK_SECRET: 'w'.repeat(20), PAYLINK_SIGNING_KEY: 'k'.repeat(40), RESIDENT_APP_WEBHOOK_SECRET: 'r'.repeat(40),
      STRATA_APP_URL: 'https://strata.example.com', FM_APP_URL: 'https://fm.example.com',
    };
    expect(loadConfig(prod).FM_APP_URL).toBe('https://fm.example.com');
    expect(() => loadConfig({ ...prod, FM_APP_URL: 'http://fm.example.com' })).toThrow(/FM_APP_URL: must use https/);
    expect(() => loadConfig({ ...prod, STRATA_APP_URL: undefined })).toThrow(/STRATA_APP_URL/);
    expect(() => loadConfig({ ...prod, PAYLINK_SIGNING_KEY: undefined })).toThrow(/PAYLINK_SIGNING_KEY/); // no dev default in production
    expect(() => loadConfig({ ...prod, RESIDENT_APP_WEBHOOK_SECRET: undefined })).toThrow(/RESIDENT_APP_WEBHOOK_SECRET/);
    expect(loadConfig(prod).AI_FALLBACK_URL).toBeUndefined(); // no mock-LLM fallback unless configured in production
  });
});
