import { Injectable, type PipeTransform } from '@nestjs/common';
import type { ZodIssue, ZodType, ZodTypeDef } from 'zod';
import { Errors, type FieldError } from './errors';

/** Converts Zod issues to Problem field errors with JSON Pointer paths. */
export function toFieldErrors(issues: ZodIssue[], prefix = ''): FieldError[] {
  return issues.map((issue) => {
    const missing = issue.code === 'invalid_type' && issue.received === 'undefined';
    return {
      path: `${prefix}/${issue.path.map((p) => String(p).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`,
      code: missing ? 'REQUIRED' : issue.code.toUpperCase(),
      message: missing ? 'is required' : issue.message,
    };
  });
}

/** Validates a body or param with Zod: `@Body(new ZodPipe(schema))`. Failure is 422 VALIDATION_FAILED. */
@Injectable()
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T, ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw Errors.validation(toFieldErrors(result.error.issues));
    return result.data;
  }
}
