/**
 * Delivery channels for the notification dispatcher (VX-009; docs/04-shared-platform/COMMON_SERVICES.md "Notifications").
 *  - email: SMTP to SMTP_URL (Mailpit locally: smtp://localhost:1025). A minimal SMTP client (no AUTH/STARTTLS) is used
 *    for the POC; a production relay needs TLS and auth (technical debt, tracked in HANDOFF.md).
 *  - sms: the mock SMS provider at SMS_PROVIDER_URL (apps/mocks POST /sms). MOCK provider, not a real carrier.
 *  - in_app: the notification row itself (shown by GET /notifications and the SSE stream).
 * Tests replace these methods with spies; nothing else in the API sends messages.
 */
import { connect } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface SmsMessage {
  to: string;
  body: string;
}

export interface SendResult {
  providerId: string;
}

/** Sends one message over plain SMTP; resolves with the server's queue id line. */
export function smtpSend(url: string, from: string, msg: EmailMessage, timeoutMs = 10_000): Promise<string> {
  const u = new URL(url);
  const fromAddr = /<([^>]+)>/.exec(from)?.[1] ?? from;
  const headers = [`From: ${from}`, `To: ${msg.to}`, `Subject: ${msg.subject.replace(/[\r\n]+/g, ' ')}`, `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit'];
  const body = msg.text.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
  const script = [`EHLO vertex.local`, `MAIL FROM:<${fromAddr}>`, `RCPT TO:<${msg.to}>`, 'DATA', `${headers.join('\r\n')}\r\n\r\n${body}\r\n.`, 'QUIT'];
  return new Promise((resolve, reject) => {
    const socket = connect({ host: u.hostname, port: Number(u.port || 25) });
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error('SMTP timeout')));
    let buf = '';
    let step = -1;
    let queued = '';
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      // A reply is complete when its last line has "NNN " (not "NNN-").
      const lines = buf.split('\r\n');
      const last = lines[lines.length - 2];
      if (!last || !/^\d{3} /.test(last)) return;
      buf = '';
      const code = Number(last.slice(0, 3));
      if (code >= 400) return socket.destroy(new Error(`SMTP ${last}`));
      if (step === 4) queued = last;
      step += 1;
      if (step < script.length) socket.write(`${script[step]}\r\n`);
      else socket.end();
    });
    socket.on('error', reject);
    socket.on('close', () => (step >= script.length ? resolve(queued || 'sent') : reject(new Error('SMTP connection closed early'))));
  });
}

@Injectable()
export class ChannelSenders {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async email(msg: EmailMessage): Promise<SendResult> {
    const id = await smtpSend(this.config.SMTP_URL, this.config.MAIL_FROM, msg);
    return { providerId: id.slice(4, 120) };
  }

  async sms(msg: SmsMessage): Promise<SendResult> {
    const res = await fetch(this.config.SMS_PROVIDER_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(msg), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`SMS provider returned ${res.status}`);
    const b = (await res.json()) as { id?: string };
    return { providerId: b.id ?? 'sms' };
  }
}
