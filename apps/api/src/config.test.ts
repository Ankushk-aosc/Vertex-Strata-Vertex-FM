import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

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
    expect(() => loadConfig({ NODE_ENV: 'development', STRATA_CRN_PROFILE: 'Invalid profile!' })).toThrow(/STRATA_CRN_PROFILE/);
  });
});
