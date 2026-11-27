import { type AddressInfo, createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { smtpSend } from './channels';
import { DEFAULT_TEMPLATES, render } from './notifications.service';

/** A scripted SMTP server: records the client's commands and message, answers like Mailpit. */
function fakeSmtp(opts: { rejectRcpt?: boolean; rejectAuth?: boolean } = {}) {
  const lines: string[] = [];
  let data = '';
  const server = createServer((socket) => {
    let inData = false;
    let buf = '';
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let idx: number;
      while ((idx = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 2.0.0 Ok: queued as ABC123\r\n');
          } else data += `${line}\n`;
          continue;
        }
        lines.push(line);
        if (line.startsWith('EHLO')) socket.write('250-fake\r\n250 SIZE 1000000\r\n');
        else if (line.startsWith('AUTH PLAIN')) socket.write(opts.rejectAuth ? '535 5.7.8 authentication failed\r\n' : '235 2.7.0 authenticated\r\n');
        else if (line.startsWith('RCPT') && opts.rejectRcpt) socket.write('550 no such user\r\n');
        else if (line === 'DATA') {
          inData = true;
          socket.write('354 go ahead\r\n');
        } else if (line === 'QUIT') socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  return new Promise<{ url: string; lines: string[]; data: () => string; close: () => void }>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`, lines, data: () => data, close: () => server.close() })),
  );
}

let close: (() => void) | undefined;
afterEach(() => close?.());

describe('smtpSend (minimal SMTP client for Mailpit)', () => {
  it('speaks EHLO / MAIL / RCPT / DATA / QUIT, dot-stuffs the body and returns the queue reply', async () => {
    const s = await fakeSmtp();
    close = s.close;
    const id = await smtpSend(s.url, 'Vertex <no-reply@vertex.local>', { to: 'olive@example.test', subject: 'Levy\r\nBcc: x', text: 'line 1\n.hidden\nline 3' });
    expect(id).toBe('250 2.0.0 Ok: queued as ABC123');
    expect(s.lines).toEqual(['EHLO vertex.local', 'MAIL FROM:<no-reply@vertex.local>', 'RCPT TO:<olive@example.test>', 'DATA', 'QUIT']);
    expect(s.data()).toContain('Subject: Levy Bcc: x\n'); // header injection flattened
    expect(s.data()).toContain('\n..hidden\n');
  });

  it('rejects on a 5xx reply', async () => {
    const s = await fakeSmtp({ rejectRcpt: true });
    close = s.close;
    await expect(smtpSend(s.url, 'no-reply@vertex.local', { to: 'nobody@example.test', subject: 's', text: 't' })).rejects.toThrow(/550/);
  });
  it('BACKEND_AUDIT S4: sends AUTH PLAIN after EHLO when the URL has credentials, and still returns the queue reply', async () => {
    const s = await fakeSmtp();
    close = s.close;
    const url = s.url.replace('smtp://', 'smtp://relay%40vertex:s3cr%3At@');
    const id = await smtpSend(url, 'no-reply@vertex.local', { to: 'olive@example.test', subject: 's', text: 't' });
    expect(id).toBe('250 2.0.0 Ok: queued as ABC123');
    expect(s.lines[0]).toBe('EHLO vertex.local');
    expect(s.lines[1]).toBe(`AUTH PLAIN ${Buffer.from('\0relay@vertex\0s3cr:t').toString('base64')}`);
    expect(s.lines.slice(2)).toEqual(['MAIL FROM:<no-reply@vertex.local>', 'RCPT TO:<olive@example.test>', 'DATA', 'QUIT']);
  });

  it('BACKEND_AUDIT S4: stops on a failed login, before any mail is sent', async () => {
    const s = await fakeSmtp({ rejectAuth: true });
    close = s.close;
    await expect(smtpSend(s.url.replace('smtp://', 'smtp://relay:wrong@'), 'no-reply@vertex.local', { to: 'olive@example.test', subject: 's', text: 't' })).rejects.toThrow(/535/);
    expect(s.lines.some((l) => l.startsWith('MAIL FROM'))).toBe(false);
  });

  it('BACKEND_AUDIT S4: smtps:// opens a TLS connection (a plain server does not complete the handshake)', async () => {
    const s = await fakeSmtp();
    close = s.close;
    await expect(smtpSend(s.url.replace('smtp://', 'smtps://'), 'no-reply@vertex.local', { to: 'olive@example.test', subject: 's', text: 't' }, 2_000)).rejects.toThrow();
    expect(s.lines).toEqual([]);
  });
});

describe('templates', () => {
  it('renders placeholders as plain text and leaves unknown ones empty', () => {
    expect(render(DEFAULT_TEMPLATES['fm.workorder.assigned']!.body, { number: 'WO-000001', priority: 'P2', description: 'Leak\nnow' })).toBe('You have been assigned work order WO-000001 (P2): Leak now');
    expect(render('{{a.b}}-{{missing}}', { a: { b: 1 } })).toBe('1-');
  });
});
