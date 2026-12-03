import { createServer, type Server } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EmailBudget } from './email-budget.js';
import { EmailSendError } from './resend-notifier.js';
import { type MailTransport, SmtpNotifier } from './smtp-notifier.js';

function fakeBudget() {
  const calls: string[] = [];
  const budget = {
    reserve: async (essential: boolean) => void calls.push(`reserve:${essential}`),
    release: async (essential: boolean) => void calls.push(`release:${essential}`),
  } as unknown as EmailBudget;
  return { budget, calls };
}

const message = {
  channel: 'email' as const,
  to: 'person@example.test',
  template: 'otp.verify_contact' as const,
  locale: 'en' as const,
  params: { code: '123456' },
  idempotencyKey: 'outbox-1-user-1-email',
};

describe('SmtpNotifier (inactive, provider-independent email, ADR-0047)', () => {
  it('sends the rendered template with a stable Message-ID and uses the shared budget', async () => {
    const sent: Parameters<MailTransport['sendMail']>[0][] = [];
    const { budget, calls } = fakeBudget();
    const notifier = new SmtpNotifier(
      'smtps://unused',
      'JAYS <no-reply@mail.example.test>',
      budget,
      {
        sendMail: async (mail) => void sent.push(mail),
      },
    );
    expect(notifier.supports('email')).toBe(true);
    expect(notifier.supports('sms')).toBe(false);
    await notifier.send(message);
    expect(calls).toEqual(['reserve:true']);
    expect(sent[0]).toMatchObject({
      from: 'JAYS <no-reply@mail.example.test>',
      to: 'person@example.test',
      messageId: '<outbox-1-user-1-email@mail.example.test>',
    });
    expect(sent[0]?.text).toContain('123456');
  });

  it('gives the slot back and hides the address when the server refuses', async () => {
    const { budget, calls } = fakeBudget();
    const notifier = new SmtpNotifier('smtps://unused', 'a@example.test', budget, {
      sendMail: async () => {
        throw Object.assign(new Error('550 mailbox unavailable person@example.test'), {
          responseCode: 550,
        });
      },
    });
    const error = await notifier.send(message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailSendError);
    expect((error as Error).message).not.toContain('person@example.test');
    expect(calls).toEqual(['reserve:true', 'release:true']);
  });

  describe('with the real nodemailer transport', () => {
    let server: Server;
    let port = 0;
    beforeAll(async () => {
      // A plain-text SMTP server that does not offer STARTTLS.
      server = createServer((socket) => {
        socket.write('220 test.example ESMTP\r\n');
        socket.on('data', (chunk) => {
          const line = chunk.toString();
          if (/^(EHLO|HELO)/i.test(line)) socket.write('250-test.example\r\n250 AUTH PLAIN\r\n');
          else if (/^STARTTLS/i.test(line)) socket.write('502 not supported\r\n');
          else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        });
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      port = (server.address() as { port: number }).port;
    });
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    it('refuses to send credentials or mail over an unencrypted connection', async () => {
      const { budget, calls } = fakeBudget();
      const notifier = new SmtpNotifier(
        `smtp://user:secret@127.0.0.1:${port}`,
        'a@example.test',
        budget,
      );
      await expect(notifier.send(message)).rejects.toBeInstanceOf(EmailSendError);
      expect(calls).toEqual(['reserve:true', 'release:true']);
    });
  });
});
