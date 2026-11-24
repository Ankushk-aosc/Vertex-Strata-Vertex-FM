/**
 * Minimal clamd client (INSTREAM over TCP). The compose service `clamav` listens on CLAMAV_HOST (host:port).
 * Protocol: "zINSTREAM\0", then chunks of <uint32 big-endian length><bytes>, then a zero-length chunk; clamd answers
 * "stream: OK" or "stream: <signature> FOUND".
 */
import { connect } from 'node:net';

export type ScanVerdict = { clean: true } | { clean: false; signature: string };

export interface VirusScanner {
  scan(data: Buffer): Promise<ScanVerdict>;
}

export class ClamdScanner implements VirusScanner {
  constructor(
    private readonly hostPort: string,
    private readonly timeoutMs = 30_000,
  ) {}

  scan(data: Buffer): Promise<ScanVerdict> {
    const [host, port] = this.hostPort.split(':');
    return new Promise((resolve, reject) => {
      const socket = connect({ host: host ?? 'localhost', port: Number(port ?? 3310) });
      const chunks: Buffer[] = [];
      socket.setTimeout(this.timeoutMs, () => socket.destroy(new Error('clamd timed out')));
      socket.on('error', reject);
      const finish = () => {
        const reply = Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim();
        if (/: OK$/.test(reply)) return resolve({ clean: true });
        const found = /: (.+) FOUND$/.exec(reply);
        if (found) return resolve({ clean: false, signature: found[1]! });
        reject(new Error(`unexpected clamd reply: ${reply}`));
      };
      let done = false;
      socket.on('data', (c) => {
        chunks.push(c);
        // The z-prefixed command makes clamd terminate its reply with NUL.
        if (!done && c.includes(0)) {
          done = true;
          socket.end();
          finish();
        }
      });
      socket.on('end', () => {
        if (!done) {
          done = true;
          finish();
        }
      });
      socket.on('connect', () => {
        socket.write('zINSTREAM\0');
        for (let o = 0; o < data.length; o += 64 * 1024) {
          const part = data.subarray(o, o + 64 * 1024);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          socket.write(len);
          socket.write(part);
        }
        // A zero-length chunk ends the stream; keep the socket open for the reply (a half-close makes clamd drop it).
        socket.write(Buffer.alloc(4));
      });
    });
  }
}

/** The standard anti-virus test file (EICAR), used by SEC-10. Not malware. */
export const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
