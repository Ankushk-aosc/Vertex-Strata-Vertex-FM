import { buildServer } from './server';

const port = Number(process.env.MOCKS_PORT ?? 4010);
const app = buildServer();

app.listen({ port, host: '0.0.0.0' }).catch((err: unknown) => {
  app.log.error(err);
  process.exit(1);
});
