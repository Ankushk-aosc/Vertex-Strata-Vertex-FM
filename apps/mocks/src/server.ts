import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';

/** Mock providers named in docs/10-integrations (ports & adapters, ADR-012). */
export const MOCK_PROVIDERS = ['bank', 'payments', 'collections', 'resident-app', 'sms', 'llm'] as const;

/**
 * Builds the mocks server. In VX-001 every provider answers 501 so callers fail loudly;
 * VX-062 replaces each stub with scripted behaviour and contract tests.
 */
export function buildServer(): FastifyInstance {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' } });

  app.get('/health', async () => ({ status: 'ok', service: 'vertex-mocks', providers: MOCK_PROVIDERS }));

  for (const provider of MOCK_PROVIDERS) {
    app.all(`/${provider}`, async (_req, reply) => notImplemented(reply, provider));
    app.all(`/${provider}/*`, async (_req, reply) => notImplemented(reply, provider));
  }

  return app;
}

function notImplemented(reply: FastifyReply, provider: string) {
  return reply.code(501).send({
    type: 'about:blank',
    title: 'Mock not implemented yet',
    status: 501,
    detail: `The ${provider} mock is a VX-001 placeholder; behaviour arrives in VX-062.`,
  });
}
