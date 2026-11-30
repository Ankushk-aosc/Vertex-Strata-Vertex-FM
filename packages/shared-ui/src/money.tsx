/**
 * MoneyText / MoneyInput (docs/08-ux/COMPONENTS.md): cents ↔ display, tenant currency, negatives in parentheses
 * for ledgers. All money is integer cents (ADR-003); the input never produces floats.
 */
import { type InputHTMLAttributes, useEffect, useState } from 'react';

export interface Money {
  amountCents: number;
  currency: string;
}

/** currency is required (ISO 4217): money is never shown in an assumed currency (BACKEND_AUDIT C6). */
export function formatMoney(cents: number, currency: string, opts: { parentheses?: boolean; locale?: string } = {}): string {
  const f = new Intl.NumberFormat(opts.locale ?? 'en-AU', { style: 'currency', currency, minimumFractionDigits: 2 });
  const text = f.format(Math.abs(cents) / 100);
  if (cents < 0) return opts.parentheses ? `(${text})` : `-${text}`;
  return text;
}

/** "1,234.5" → 123450; returns null when the text is not a money amount with at most 2 decimals. */
export function parseMoney(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  if (!/^-?\d{1,13}(\.\d{0,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return t.startsWith('-') ? -cents : cents;
}

export function MoneyText({ cents, currency, ledger = false, className }: { cents: number; currency: string; ledger?: boolean; className?: string }) {
  return (
    <span className={`tabular-nums ${cents < 0 && ledger ? 'text-red-700' : ''} ${className ?? ''}`} data-cents={cents}>
      {formatMoney(cents, currency, { parentheses: ledger })}
    </span>
  );
}

export interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  valueCents: number | null;
  onChangeCents: (cents: number | null) => void;
  currency: string;
  allowNegative?: boolean;
}

export function MoneyInput({ valueCents, onChangeCents, currency, allowNegative = false, ...rest }: MoneyInputProps) {
  const [text, setText] = useState(valueCents == null ? '' : (valueCents / 100).toFixed(2));
  useEffect(() => {
    if (valueCents !== parseMoney(text)) setText(valueCents == null ? '' : (valueCents / 100).toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueCents]);
  const invalid = text !== '' && (parseMoney(text) === null || (!allowNegative && (parseMoney(text) ?? 0) < 0));
  return (
    <span className="inline-flex items-center rounded border border-slate-300 px-2 focus-within:ring-2">
      <span aria-hidden="true" className="text-slate-500">
        {currency === 'AUD' ? '$' : currency}
      </span>
      <input
        {...rest}
        inputMode="decimal"
        className="w-32 px-1 py-1 text-right tabular-nums outline-none"
        value={text}
        aria-invalid={invalid || rest['aria-invalid'] === true || undefined}
        onChange={(e) => {
          setText(e.target.value);
          const c = parseMoney(e.target.value);
          onChangeCents(c !== null && (allowNegative || c >= 0) ? c : null);
        }}
        onBlur={(e) => {
          const c = parseMoney(text);
          if (c !== null) setText((c / 100).toFixed(2));
          rest.onBlur?.(e);
        }}
      />
    </span>
  );
}
