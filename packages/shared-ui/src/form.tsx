/**
 * Form wrapper (docs/08-ux/FORMS.md): React Hook Form + Zod, inline validation on blur, server errors mapped by
 * `errors[].path` (JSON Pointer, ERROR_MODEL.md), submit disabled while pending. Errors whose path names no field
 * are shown at form level.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { type ReactNode, useId, useState } from 'react';
import { type DefaultValues, type FieldValues, type Path, type UseFormReturn, useForm } from 'react-hook-form';
import type { ZodType } from 'zod';
import type { ProblemLike } from './states';

/** "/address/postcode" → "address.postcode"; "~1" and "~0" are JSON Pointer escapes for "/" and "~". */
export const pointerToField = (pointer: string) =>
  pointer
    .replace(/^\/(body\/)?/, '')
    .split('/')
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'))
    .join('.');

/** Splits a Problem's errors into field errors (for known fields) and form-level messages. */
export function problemToFieldErrors(problem: ProblemLike, fields: readonly string[]): { fields: Record<string, string>; form: string[] } {
  const out: Record<string, string> = {};
  const form: string[] = [];
  for (const e of problem.errors ?? []) {
    const name = pointerToField(e.path);
    if (fields.includes(name)) out[name] ??= e.message;
    else form.push(`${name || 'Request'}: ${e.message}`);
  }
  if (!problem.errors?.length && (problem.detail || problem.title)) form.push(problem.detail ?? problem.title!);
  return { fields: out, form };
}

/** What onSubmit returns: nothing on success, or the API Problem to show. */
export type SubmitResult = void | ProblemLike | undefined;

export interface ServerFormProps<T extends FieldValues> {
  schema: ZodType<T>;
  defaultValues: DefaultValues<T>;
  fields: readonly Path<T>[];
  onSubmit: (values: T) => Promise<SubmitResult>;
  submitLabel?: string;
  children: (form: UseFormReturn<T>) => ReactNode;
}

export function ServerForm<T extends FieldValues>({ schema, defaultValues, fields, onSubmit, submitLabel = 'Save', children }: ServerFormProps<T>) {
  const form = useForm<T>({ resolver: zodResolver(schema), defaultValues, mode: 'onBlur' });
  const [formErrors, setFormErrors] = useState<string[]>([]);
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(async (values) => {
        setFormErrors([]);
        const problem = await onSubmit(values);
        if (!problem) return;
        const mapped = problemToFieldErrors(problem, fields as readonly string[]);
        // Set every server error first, then focus only the first field: focusing each in turn would blur the
        // previous one, and on-blur validation would clear the server error it just received.
        const names = Object.keys(mapped.fields) as Path<T>[];
        for (const name of names) form.setError(name, { type: 'server', message: mapped.fields[name]! });
        if (names[0]) form.setFocus(names[0]);
        setFormErrors(mapped.form);
      })}
    >
      {formErrors.length > 0 && (
        <div role="alert" className="mb-3 rounded border border-red-300 bg-red-50 p-2 text-sm text-red-900">
          {formErrors.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
      {children(form)}
      <button type="submit" disabled={form.formState.isSubmitting} className="mt-3 rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50">
        {submitLabel}
      </button>
    </form>
  );
}

/** A labelled input wired to the form, with its error message linked for screen readers. */
export function TextField<T extends FieldValues>({ form, name, label, type = 'text', required }: { form: UseFormReturn<T>; name: Path<T>; label: string; type?: string; required?: boolean }) {
  const id = useId();
  // getFieldState resolves nested paths ("address.postcode"); passing formState subscribes this field to errors.
  const error = form.getFieldState(name, form.formState).error?.message;
  return (
    <div className="mb-3">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        id={id}
        type={type}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-required={required || undefined}
        className="mt-1 block w-full rounded border border-slate-300 px-2 py-1"
        {...form.register(name, type === 'number' ? { valueAsNumber: true } : undefined)}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
