import { Injectable, type PipeTransform } from '@nestjs/common';
import { z, type ZodIssue, type ZodType, type ZodTypeDef } from 'zod';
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
  /** Public so the contract gate (core/contract-check.ts) can compare the validated fields with OPENAPI.yaml. */
  constructor(readonly schema: ZodType<T, ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw Errors.validation(toFieldErrors(result.error.issues));
    return result.data;
  }
}

/** Top-level fields of an object schema (through refine/transform/optional/default wrappers), for the contract gate. */
export interface ObjectFields {
  properties: string[];
  required: string[];
}

export function objectFields(schema: ZodType): ObjectFields | undefined {
  let s: ZodType = schema;
  // Unwrap ZodEffects (refine/transform/preprocess), ZodOptional/ZodNullable/ZodDefault/ZodReadonly and ZodPipeline.
  for (let i = 0; i < 10; i++) {
    const def = s._def as { typeName?: string; schema?: ZodType; innerType?: ZodType; in?: ZodType };
    const next = def.schema ?? def.innerType ?? def.in;
    if (def.typeName === 'ZodObject' || !next) break;
    s = next;
  }
  if (!(s instanceof z.ZodObject)) return undefined;
  const shape = s.shape as Record<string, ZodType>;
  return {
    properties: Object.keys(shape).sort(),
    required: Object.keys(shape).filter((k) => !shape[k]!.isOptional()).sort(),
  };
}
