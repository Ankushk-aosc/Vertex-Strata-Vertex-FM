/** Maps Postgres constraint violations to Problem errors. Constraint names are Postgres' defaults from the baseline. */
import { AppError } from './errors';

interface PgError {
  code?: string;
  constraint?: string;
}

/** Runs `fn`; a unique violation on a constraint whose name contains `match` becomes 409 `code`. */
export async function mapUnique<T>(fn: () => Promise<T>, rules: Array<{ match: string; code: string; detail: string }>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const err = e as PgError;
    if (err.code === '23505') {
      const rule = rules.find((r) => err.constraint?.includes(r.match));
      if (rule) throw new AppError(409, rule.code, { detail: rule.detail });
    }
    throw e;
  }
}
