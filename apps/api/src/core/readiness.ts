import { connect } from 'node:net';
import { connect as connectTls } from 'node:tls';
import { sql } from 'kysely';
import type { Db } from './request-context';

/**
 * Readiness (/readyz): the API is ready when it can reach Postgres and Redis.
 * Liveness (/healthz, /health) never touches dependencies, so a database outage
 * takes the instance out of rotation without restarting it.
 */

export type CheckResult = 'ok' | 'error';
const TIMEOUT_MS = 2000;

export async function checkPostgres(db: Db): Promise<CheckResult> {
  try {
    await withTimeout(sql`SELECT 1`.execute(db), TIMEOUT_MS);
    return 'ok';
  } catch {
    return 'error';
  }
}

/** Redis PING over a raw socket; no client library is needed until queues arrive (VX-006). */
export function checkRedis(redisUrl: string): Promise<CheckResult> {
  const url = new URL(redisUrl);
  return new Promise((resolve) => {
    const address = { host: url.hostname, port: Number(url.port || 6379) };
    const tls = url.protocol === 'rediss:';
    const socket = tls ? connectTls({ ...address, servername: url.hostname }) : connect(address);
    let done = false;
    const finish = (result: CheckResult) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(TIMEOUT_MS, () => finish('error'));
    socket.on('error', () => finish('error'));
    socket.on(tls ? 'secureConnect' : 'connect', () => {
      const password = decodeURIComponent(url.password);
      if (password) {
        const user = decodeURIComponent(url.username) || 'default';
        socket.write(`*3\r\n$4\r\nAUTH\r\n$${user.length}\r\n${user}\r\n$${password.length}\r\n${password}\r\n`);
      }
      socket.write('*1\r\n$4\r\nPING\r\n');
    });
    socket.on('data', (chunk) => {
      const text = chunk.toString();
      if (text.includes('+PONG')) finish('ok');
      else if (text.startsWith('-')) finish('error');
    });
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
