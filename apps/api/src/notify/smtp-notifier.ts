import { Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import type { Notifier, OutboundMessage } from '../auth/notifier.js';
import { maskContact } from '../auth/crypto.js';
import type { EmailBudget } from './email-budget.js';
import { ESSENTIAL_TEMPLATES, renderEmail } from './email-templates.js';
import { EmailSendError } from './resend-notifier.js';

/** The part of a nodemailer transport this adapter uses, so tests can replace it. */
export interface MailTransport {
  sendMail(mail: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    messageId?: string;
    headers?: Record<string, string>;
  }): Promise<unknown>;
}

/**
 * Provider-independent email over standard SMTP (ADR-0047), using the open-source `nodemailer`.
 * INACTIVE: no email provider is approved (ADR-0041, founder decision A5), so NOTIFY_PROVIDER
 * stays `none` and sign-up and recovery codes are issued by an administrator. This adapter exists
 * so that, once the founder approves a mailbox that offers SMTP (for example one included in a
 * plan they already pay for), email can start with configuration alone: no code change and no
 * provider SDK. It shares the daily and monthly budget and the templates with the Resend adapter.
 *
 * SMTP_URL carries the credentials (`smtps://user:password@host:465`), lives only in the API
 * project's environment and is never logged.
 */
export class SmtpNotifier implements Notifier {
  private readonly log = new Logger('SmtpNotifier');
  private readonly transport: MailTransport;

  constructor(
    smtpUrl: string,
    private readonly from: string,
    private readonly budget: EmailBudget,
    transport?: MailTransport,
  ) {
    this.transport =
      transport ??
      nodemailer.createTransport({
        url: smtpUrl,
        // Refuse to send credentials or mail over an unencrypted connection.
        requireTLS: true,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
  }

  supports(channel: OutboundMessage['channel']): boolean {
    return channel === 'email';
  }

  async send(message: OutboundMessage): Promise<void> {
    if (message.channel !== 'email') throw new EmailSendError(null);
    const essential = ESSENTIAL_TEMPLATES.has(message.template);
    await this.budget.reserve(essential);
    const email = renderEmail(message);
    try {
      await this.transport.sendMail({
        from: this.from,
        to: message.to,
        subject: email.subject,
        html: email.html,
        text: email.text,
        // A stable Message-ID lets receiving servers drop a retried duplicate.
        ...(message.idempotencyKey
          ? { messageId: `<${message.idempotencyKey}@${domainOf(this.from)}>` }
          : {}),
        headers: { 'X-Template': message.template },
      });
      return;
    } catch (error) {
      await this.budget.release(essential);
      const code = (error as { responseCode?: number }).responseCode ?? null;
      this.log.warn(
        { status: code, to: maskContact(message.to), template: message.template },
        'email not accepted',
      );
      throw new EmailSendError(code);
    }
  }
}

function domainOf(from: string): string {
  const match = /@([A-Za-z0-9.-]+)>?\s*$/.exec(from);
  return match?.[1] ?? 'localhost';
}
