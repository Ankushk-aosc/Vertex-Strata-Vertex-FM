import { Injectable, type PipeTransform } from '@nestjs/common';
import { z, type ZodIssue, type ZodType, type ZodTypeDef } from 'zod';
import { Errors, type FieldError } from './errors';

/** Converts Zod issues to Problem field errors with JSON Pointer paths. */
export function toFieldErrors(issues: ZodIssue[], prefix = ''): FieldError[] {
  return issues.flatMap((issue) => {
    // VALIDATION.md: an unknown property is UNKNOWN_FIELD at that property's own path, one error each (QA-D17).
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({ path: pointer(prefix, [...issue.path, key]), code: 'UNKNOWN_FIELD', message: 'is not a known field' }));
    }
    const missing = issue.code === 'invalid_type' && issue.received === 'undefined';
    return {
      path: pointer(prefix, issue.path),
      code: missing ? 'REQUIRED' : issue.code.toUpperCase(),
      message: missing ? 'is required' : issue.message,
    };
  });
}

/** JSON Pointer of a Zod path under `prefix`. */
function pointer(prefix: string, path: Array<string | number>): string {
  return `${prefix}/${path.map((p) => String(p).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;
}

/** Validates a body or param with Zod: `@Body(new ZodPipe(schema))`. Failure is 422 VALIDATION_FAILED. */
@Injectable()
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  /** Public so the contract gate (core/contract-check.ts) can compare the validated fields with OPENAPI.yaml. */
  constructor(readonly schema: ZodType<T, ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw Errors.validation(toFieldErrors(result.error.issues));
    // PostgreSQL text cannot hold U+0000; refused here with the field named, instead of a 500 from the database (QA).
    const nul = nulBytePaths(result.data);
    if (nul.length) throw Errors.validation(nul.map((path) => ({ path, code: 'INVALID_CHARACTER', message: 'must not contain a NUL (U+0000) character' })));
    return result.data;
  }
}

/** JSON Pointer paths of every string (at any depth) that contains U+0000. */
export function nulBytePaths(value: unknown, path = ''): string[] {
  if (typeof value === 'string') return value.includes('\u0000') ? [path || '/'] : [];
  if (Array.isArray(value)) return value.flatMap((v, i) => nulBytePaths(v, `${path}/${i}`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => nulBytePaths(v, `${path}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`));
  return [];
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
